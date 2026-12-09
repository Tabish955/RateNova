/**
 * The durable store: Supabase's free Postgres, through its REST API.
 *
 * PostgREST is used rather than a database driver on purpose. It needs no npm
 * dependency, no native build and no connection pool inside a function that may be
 * frozen between requests, and the free tier of Supabase covers this workload many
 * times over (500 MB, and a fuel row is a few hundred bytes; even a decade of daily
 * changes in 170 countries is a few megabytes).
 *
 * The tables are created once, by hand, from `sql/fuel-prices.sql` — the one setup
 * step that cannot be automated safely from a deployment. Everything after that is
 * ordinary REST: select the current rows, compare them with what the provider just
 * said, insert only what actually changed.
 *
 * If the environment is missing, `configured()` returns false and the caller falls
 * back to the in-memory store, which says so on the page.
 */

import type { FuelPriceRecord, ProviderRun, SourceObservation } from '../types.js'
import type { ApplyResult, FuelStore, HistoryRow, ReleaseLock, UsdConverter } from './types.js'

const ROWS = 'fuel_prices'
const SOURCES = 'fuel_sources'
const RUNS = 'fuel_source_runs'
const LOCKS = 'fuel_sync_locks'
const META = 'fuel_meta'
const PAGE = 1000

type Config = { url: string; key: string }

function readConfig(env: Record<string, string | undefined>): Config | null {
  const url = (env.FUEL_SUPABASE_URL || '').trim().replace(/\/$/, '')
  const key = (env.FUEL_SUPABASE_KEY || '').trim()
  if (!url || !key) return null
  return { url, key }
}

type Row = Record<string, unknown>

/**
 * The columns a read needs, named rather than `select=*`.
 *
 * `select=*` returned every column of every current row — the evidence blob, the audit
 * stamps, the ids — and on 685 rows that is a few hundred kilobytes to transfer and parse
 * before a single price can render. This is exactly what `toRecord` reads, so the answer
 * is the same and the request is smaller.
 */
const READ_COLUMNS = [
  'country',
  'country_name',
  'fuel',
  'grade',
  'price',
  'currency',
  'unit',
  'price_per_litre',
  'definition',
  'source',
  'source_url',
  'observed_at',
  'effective_date',
  'retrieved_at',
  'official',
  'price_usd',
  'usd_rate',
  'usd_rate_date',
  'usd_rate_at',
  'verified_at',
  'status',
  'confidence',
].join(',')

function toRecord(row: Row): FuelPriceRecord {
  return {
    country: String(row.country),
    countryName: String(row.country_name ?? row.country),
    fuel: String(row.fuel) as FuelPriceRecord['fuel'],
    grade: String(row.grade ?? ''),
    price: Number(row.price),
    currency: String(row.currency),
    unit: String(row.unit),
    pricePerLitre: row.price_per_litre == null ? null : Number(row.price_per_litre),
    definition: String(row.definition) as FuelPriceRecord['definition'],
    source: String(row.source),
    sourceUrl: String(row.source_url ?? ''),
    observedAt: (row.observed_at as string | null) ?? null,
    effectiveDate: (row.effective_date as string | null) ?? null,
    retrievedAt: String(row.retrieved_at ?? new Date().toISOString()),
    official: Boolean(row.official),
    priceUsd: row.price_usd == null ? null : Number(row.price_usd),
    usdRate: row.usd_rate == null ? null : Number(row.usd_rate),
    usdRateDate: (row.usd_rate_date as string | null) ?? null,
    usdRateAt: (row.usd_rate_at as string | null) ?? null,
    verifiedAt: String(row.verified_at ?? row.retrieved_at ?? new Date().toISOString()),
    status: String(row.status ?? 'single') as FuelPriceRecord['status'],
    confidence: Number(row.confidence ?? 0),
  }
}

function toRow(record: FuelPriceRecord, current = true): Row {
  return {
    country: record.country,
    country_name: record.countryName,
    fuel: record.fuel,
    grade: record.grade,
    price: record.price,
    currency: record.currency,
    unit: record.unit,
    price_per_litre: record.pricePerLitre,
    definition: record.definition,
    source: record.source,
    source_url: record.sourceUrl,
    observed_at: record.observedAt,
    effective_date: record.effectiveDate,
    retrieved_at: record.retrievedAt,
    official: record.official,
    price_usd: record.priceUsd,
    usd_rate: record.usdRate,
    usd_rate_date: record.usdRateDate,
    usd_rate_at: record.usdRateAt,
    verified_at: record.verifiedAt,
    status: record.status,
    confidence: record.confidence,
    is_current: current,
  }
}

export function supabaseConfigured(env: Record<string, string | undefined> = readEnv()): boolean {
  return readConfig(env) !== null
}

function readEnv(): Record<string, string | undefined> {
  const scope = globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }
  return scope.process?.env ?? {}
}

export function createSupabaseStore(env: Record<string, string | undefined> = readEnv()): FuelStore | null {
  const config = readConfig(env)
  if (!config) return null
  const base = config.url
  const serviceKey = config.key

  const headers: Record<string, string> = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  }

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8_000) : undefined
    const response = await fetch(`${base}/rest/v1/${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      signal: timeout,
      cache: 'no-store',
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`Supabase ${response.status}: ${detail.slice(0, 180)}`)
    }
    if (response.status === 204) return undefined as T
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  async function metaValue(key: string): Promise<string | null> {
    const rows = await request<Array<{ value: string }>>(
      `${META}?select=value&key=eq.${encodeURIComponent(key)}&limit=1`,
    )
    return rows?.[0]?.value ?? null
  }

  async function writeMeta(key: string, value: string): Promise<void> {
    await request<void>(`${META}`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify([{ key, value, updated_at: new Date().toISOString() }]),
    })
  }

  async function version(): Promise<number> {
    const raw = await metaValue('version')
    return raw ? Number(raw) || 0 : 0
  }

  return {
    kind: 'postgres',
    persistent: true,

    version,

    async current(country) {
      const filter = country ? `&country=eq.${encodeURIComponent(country.toUpperCase())}` : ''
      const rows = await request<Row[]>(
        `${ROWS}?select=${READ_COLUMNS}&is_current=is.true${filter}&order=country.asc,fuel.asc&limit=${PAGE}`,
      )
      return (rows ?? []).map(toRecord)
    },

    async apply(source: string, observations: SourceObservation[], convert: UsdConverter): Promise<ApplyResult> {
      if (!observations.length) return { inserted: 0, refreshed: 0, unchanged: 0 }

      // Only this provider's current rows are needed to decide what changed.
      const existingRows = await request<Row[]>(
        `${ROWS}?select=*&is_current=is.true&source=eq.${encodeURIComponent(source)}&limit=${PAGE}`,
      )
      const existing = new Map<string, Row>()
      for (const row of existingRows ?? []) {
        existing.set(`${row.country}|${row.fuel}`, row)
      }

      const inserts: Row[] = []
      const supersede: string[] = []
      const touched: Row[] = []
      const result: ApplyResult = { inserted: 0, refreshed: 0, unchanged: 0 }

      for (const observation of observations) {
        const exchange = convert(observation.currency)
        const record: FuelPriceRecord = {
          ...observation,
          priceUsd: exchange.rate ? Number((observation.price / exchange.rate).toFixed(4)) : null,
          usdRate: exchange.rate,
          usdRateDate: exchange.date,
          usdRateAt: exchange.fetchedAt,
          verifiedAt: observation.retrievedAt,
          status: 'single',
          confidence: 0,
        }
        const key = `${observation.country}|${observation.fuel}`
        const row = existing.get(key)

        if (!row) {
          inserts.push(toRow(record))
          result.inserted += 1
          continue
        }

        const same =
          Number(row.price) === record.price &&
          String(row.unit) === record.unit &&
          String(row.currency) === record.currency &&
          ((row.effective_date as string | null) ?? '') === (record.effectiveDate ?? '')

        if (same) {
          // `retrieved_at` is not patched: it records when this value was first seen,
          // which is what the staleness test reads. `verified_at` is the moving one.
          touched.push({
            id: row.id,
            verified_at: record.verifiedAt,
            observed_at: record.observedAt ?? row.observed_at,
            price_usd: record.priceUsd,
            usd_rate: record.usdRate,
            usd_rate_date: record.usdRateDate,
            usd_rate_at: record.usdRateAt,
          })
          result.unchanged += 1
        } else {
          supersede.push(String(row.id))
          inserts.push(toRow(record))
          result.inserted += 1
        }
      }

      if (supersede.length) {
        await request<void>(`${ROWS}?id=in.(${supersede.join(',')})`, {
          method: 'PATCH',
          body: JSON.stringify({ is_current: false, superseded_at: new Date().toISOString() }),
        })
      }
      for (const patch of touched) {
        const { id, ...fields } = patch
        await request<void>(`${ROWS}?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(fields) })
      }
      if (inserts.length) {
        await request<void>(ROWS, { method: 'POST', body: JSON.stringify(inserts) })
      }
      if (result.inserted) {
        const next = (await version().catch(() => 0)) + 1
        await writeMeta('version', String(next))
      }
      return result
    },

    async history(country: string, fuel?: string, limit = 40): Promise<HistoryRow[]> {
      const fuelFilter = fuel ? `&fuel=eq.${encodeURIComponent(fuel)}` : ''
      const rows = await request<Row[]>(
        `${ROWS}?select=*&country=eq.${encodeURIComponent(country.toUpperCase())}${fuelFilter}` +
          `&order=effective_date.desc.nullslast,retrieved_at.desc&limit=${limit}`,
      )
      return (rows ?? []).map((row) => ({
        country: String(row.country),
        fuel: String(row.fuel),
        source: String(row.source),
        price: Number(row.price),
        currency: String(row.currency),
        unit: String(row.unit),
        priceUsd: row.price_usd == null ? null : Number(row.price_usd),
        effectiveDate: (row.effective_date as string | null) ?? null,
        observedAt: (row.observed_at as string | null) ?? null,
        retrievedAt: String(row.retrieved_at ?? ''),
        status: String(row.status ?? 'single'),
      }))
    },

    async seedHistory(source: string, observations: SourceObservation[]) {
      if (!observations.length) return { inserted: 0 }

      // What is already stored for these countries, so a second run writes nothing and
      // a seeded row can never collide with the current one for the same day.
      const countries = [...new Set(observations.map((row) => row.country))]
      const stored = await request<Row[]>(
        `${ROWS}?select=fuel,effective_date&country=in.(${countries.join(',')})&limit=${PAGE}`,
      )
      const taken = new Set((stored ?? []).map((row) => `${row.fuel}|${(row.effective_date as string | null) ?? ''}`))

      const now = new Date().toISOString()
      const inserts: Row[] = []
      for (const observation of observations) {
        const key = `${observation.fuel}|${observation.effectiveDate ?? ''}`
        if (taken.has(key)) continue
        taken.add(key)
        inserts.push({
          ...toRow(
            {
              ...observation,
              source,
              priceUsd: null,
              usdRate: null,
              usdRateDate: null,
              usdRateAt: null,
              verifiedAt: observation.retrievedAt,
              status: observation.official ? 'official' : 'single',
              confidence: 0,
            },
            false,
          ),
          superseded_at: now,
        })
      }
      if (!inserts.length) return { inserted: 0 }

      await request<void>(ROWS, { method: 'POST', body: JSON.stringify(inserts) })
      const next = (await version().catch(() => 0)) + 1
      await writeMeta('version', String(next))
      return { inserted: inserts.length }
    },

    async logRun(run: ProviderRun) {
      await request<void>(RUNS, {
        method: 'POST',
        body: JSON.stringify([
          {
            source: run.source,
            started_at: run.startedAt,
            finished_at: run.finishedAt,
            ok: run.ok,
            records: run.records,
            countries: run.countries,
            ms: run.ms,
            error: run.error ?? null,
          },
        ]),
      }).catch(() => undefined) // A log that cannot be written must not fail a sync.
    },

    async runs(source, limit = 20) {
      const filter = source ? `&source=eq.${encodeURIComponent(source)}` : ''
      const rows = await request<Row[]>(
        `${RUNS}?select=*${filter}&order=started_at.desc&limit=${limit}`,
      )
      return (rows ?? []).map((row) => ({
        source: String(row.source),
        startedAt: String(row.started_at),
        finishedAt: String(row.finished_at),
        ok: Boolean(row.ok),
        records: Number(row.records ?? 0),
        countries: Number(row.countries ?? 0),
        ms: Number(row.ms ?? 0),
        error: (row.error as string | null) ?? undefined,
      }))
    },

    async lock(key: string, holder: string, ttlMs: number): Promise<ReleaseLock | null> {
      const now = Date.now()
      const expiresAt = new Date(now + ttlMs).toISOString()
      // A plain insert: the primary key on `key` turns a second caller into a
      // conflict, which is the whole mutual exclusion. `return=representation`
      // tells us whether we were the one that got in.
      const inserted = await request<Row[]>(LOCKS, {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: JSON.stringify([{ key, holder, acquired_at: new Date(now).toISOString(), expires_at: expiresAt }]),
      })
      if (inserted?.length) {
        return async () => {
          await request<void>(`${LOCKS}?key=eq.${encodeURIComponent(key)}&holder=eq.${encodeURIComponent(holder)}`, {
            method: 'DELETE',
          }).catch(() => undefined)
        }
      }
      // The row exists. Take it over only if it has expired; the filter is part of
      // the update, so two takers cannot both succeed.
      const taken = await request<Row[]>(
        `${LOCKS}?key=eq.${encodeURIComponent(key)}&expires_at=lt.${new Date(now).toISOString()}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ holder, acquired_at: new Date(now).toISOString(), expires_at: expiresAt }),
        },
      )
      if (!taken?.length) return null
      return async () => {
        await request<void>(`${LOCKS}?key=eq.${encodeURIComponent(key)}&holder=eq.${encodeURIComponent(holder)}`, {
          method: 'DELETE',
        }).catch(() => undefined)
      }
    },

    async meta() {
      return { lastSyncAt: await metaValue('last_sync') }
    },

    /**
     * The source registry table.
     *
     * Missing table or missing read permission both mean the same thing to a caller —
     * nothing to add to the code's own list — so a failure here is swallowed rather than
     * allowed to break a price page.
     */
    async sources() {
      try {
        return await request<unknown[]>(`${SOURCES}?select=*&order=name.asc`)
      } catch {
        return []
      }
    },

    async setLastSync(at: string) {
      await writeMeta('last_sync', at)
    },

    describe() {
      return `Supabase Postgres (${base.replace(/^https?:\/\//, '').split('.')[0]})`
    },
  }
}
