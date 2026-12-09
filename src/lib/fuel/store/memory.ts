/**
 * The store used when no database is configured, and by the tests.
 *
 * It behaves like the durable one — same rows, same supersede-on-change rule, same
 * expiring lock — but it lives in the memory of one serverless instance. That is
 * enough for local development and for demonstrating the feature end to end, and it
 * is not enough for a public site: the page says so in as many words, and `/status`
 * reports `persistent: false`. Nothing here pretends to be durable.
 */

import type { FuelPriceRecord, ProviderRun, SourceObservation } from '../types.js'
import type { ApplyResult, FuelStore, HistoryRow, ReleaseLock, UsdConverter } from './types.js'

const HISTORY_CAP = 400
const RUN_CAP = 200

type StoredRow = FuelPriceRecord & { current: boolean; supersededAt: string | null }

export function createMemoryStore(seed?: { rows?: StoredRow[]; version?: number }): FuelStore & {
  _rows(): StoredRow[]
  _runs(): ProviderRun[]
} {
  const rows: StoredRow[] = seed?.rows ? [...seed.rows] : []
  const runs: ProviderRun[] = []
  const locks = new Map<string, { holder: string; expiresAt: number }>()
  let version = seed?.version ?? 0
  let lastSyncAt: string | null = null

  const keyOf = (row: { country: string; fuel: string; source: string }) => `${row.country}|${row.fuel}|${row.source}`

  return {
    kind: 'memory',
    persistent: false,

    async version() {
      return version
    },

    async current(country) {
      const wanted = country?.toUpperCase()
      return rows
        .filter((row) => row.current && (!wanted || row.country === wanted))
        .map(({ current: _current, supersededAt: _supersededAt, ...row }) => row)
    },

    async apply(source: string, observations: SourceObservation[], convert: UsdConverter): Promise<ApplyResult> {
      const result: ApplyResult = { inserted: 0, refreshed: 0, unchanged: 0 }
      for (const observation of observations) {
        const key = keyOf({ ...observation, source })
        const existing = rows.find((row) => row.current && keyOf(row) === key)
        const exchange = convert(observation.currency)

        const next: StoredRow = {
          ...observation,
          source,
          priceUsd: exchange.rate ? Number((observation.price / exchange.rate).toFixed(4)) : null,
          usdRate: exchange.rate,
          usdRateDate: exchange.date,
          usdRateAt: exchange.fetchedAt,
          verifiedAt: observation.retrievedAt,
          status: 'single',
          confidence: 0,
          current: true,
          supersededAt: null,
        }

        if (!existing) {
          rows.push(next)
          result.inserted += 1
          version += 1
          continue
        }

        const samePrice = existing.price === next.price
        const sameUnit = existing.unit === next.unit
        const sameCurrency = existing.currency === next.currency
        const sameEffective = (existing.effectiveDate ?? '') === (next.effectiveDate ?? '')

        if (samePrice && sameUnit && sameCurrency && sameEffective) {
          // The provider still says the same thing: refresh the evidence stamps
          // instead of writing a second history row. `retrievedAt` is left alone on
          // purpose — it means "when this value was first seen", and the staleness
          // test needs that to stay put while `verifiedAt` moves.
          existing.verifiedAt = next.verifiedAt
          existing.observedAt = next.observedAt ?? existing.observedAt
          existing.priceUsd = next.priceUsd
          existing.usdRate = next.usdRate
          existing.usdRateDate = next.usdRateDate
          existing.usdRateAt = next.usdRateAt
          result.unchanged += 1
          continue
        }

        // A real change: the old row is kept as history, the new one becomes current.
        existing.current = false
        existing.supersededAt = next.retrievedAt
        rows.push(next)
        result.inserted += 1
        version += 1

        // Trim only the oldest superseded rows, never the current one.
        const forKey = rows.filter((row) => keyOf(row) === key && !row.current)
        if (forKey.length > HISTORY_CAP) {
          for (const stale of forKey.slice(0, forKey.length - HISTORY_CAP)) {
            const index = rows.indexOf(stale)
            if (index >= 0) rows.splice(index, 1)
          }
        }
      }
      return result
    },

    async history(country: string, fuel?: string, limit = 40): Promise<HistoryRow[]> {
      const wanted = country.toUpperCase()
      return rows
        .filter((row) => row.country === wanted && (!fuel || row.fuel === fuel))
        .sort((a, b) => (b.effectiveDate ?? b.retrievedAt).localeCompare(a.effectiveDate ?? a.retrievedAt))
        .slice(0, limit)
        .map((row) => ({
          country: row.country,
          fuel: row.fuel,
          source: row.source,
          price: row.price,
          currency: row.currency,
          unit: row.unit,
          priceUsd: row.priceUsd,
          effectiveDate: row.effectiveDate,
          observedAt: row.observedAt,
          retrievedAt: row.retrievedAt,
          status: row.status,
        }))
    },

    async seedHistory(source: string, observations: SourceObservation[]) {
      const taken = new Set(rows.map((row) => `${row.fuel}|${row.effectiveDate ?? ''}`))
      let inserted = 0
      for (const observation of observations) {
        const key = `${observation.fuel}|${observation.effectiveDate ?? ''}`
        if (taken.has(key)) continue
        taken.add(key)
        rows.push({
          ...observation,
          source,
          priceUsd: null,
          usdRate: null,
          usdRateDate: null,
          usdRateAt: null,
          verifiedAt: observation.retrievedAt,
          status: observation.official ? 'official' : 'single',
          confidence: 0,
          current: false,
          supersededAt: observation.retrievedAt,
        })
        inserted += 1
      }
      if (inserted) version += 1
      return { inserted }
    },

    async logRun(run: ProviderRun) {
      runs.push(run)
      if (runs.length > RUN_CAP) runs.splice(0, runs.length - RUN_CAP)
    },

    async runs(source, limit = 20) {
      return runs
        .filter((run) => !source || run.source === source)
        .slice(-limit)
        .reverse()
    },

    async lock(key: string, holder: string, ttlMs: number): Promise<ReleaseLock | null> {
      const now = Date.now()
      const held = locks.get(key)
      if (held && held.expiresAt > now) return null
      locks.set(key, { holder, expiresAt: now + ttlMs })
      return async () => {
        const current = locks.get(key)
        if (current?.holder === holder) locks.delete(key)
      }
    },

    async meta() {
      return { lastSyncAt }
    },

    /** The memory store has no registry of its own; the provider list stands in. */
    async sources() {
      return []
    },

    async setLastSync(at: string) {
      lastSyncAt = at
    },

    describe() {
      return 'in-memory (this instance only)'
    },

    _rows: () => rows,
    _runs: () => runs,
  }
}
