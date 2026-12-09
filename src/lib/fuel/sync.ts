/**
 * The synchronisation engine: who to ask, when, and what to do when they fail.
 *
 * Three mechanisms feed it, and they share this one function rather than each
 * having its own loop:
 *
 *   *visitor-triggered*  a request arrives, the store is read immediately, and a
 *                        sweep is started only if a provider is actually due;
 *   *scheduled*          a cron request hits `/api/v1/fuel-prices/sync`, which is
 *                        the same call with `force` allowed;
 *   *event-ish*          the provider's own publication cadence is encoded in its
 *                        refresh interval, so "as soon as they publish" reduces to
 *                        "ask them every quarter of an hour", which for a daily
 *                        notification is as close as an unauthenticated feed allows.
 *
 * Two things this deliberately does not do. It does not run work after the response
 * is sent — a Vercel function can be frozen the moment it returns, so a background
 * task started there is a task that sometimes never finishes. And it does not let
 * one provider's failure touch another: each is tried inside its own catch.
 *
 * The lock is the store's, not this module's, because the sweep may be started by a
 * different instance than the one that started the last one.
 */

import type { ProviderRun, SourceObservation } from './types.js'
import type { Provider, ProviderContext } from './providers/types.js'
import type { FuelStore, UsdConverter } from './store/types.js'
import { enabledProviders, providersForCountry } from './providers/index.js'
import { collectNewest } from '../rate-source.js'
import { serverGetBytes, serverGetJson, serverGetText } from '../rate-http.js'
import type { GetBytes, GetJson, GetText } from './providers/types.js'

const LOCK_KEY = 'fuel-sync'
const LOCK_TTL_MS = 90_000
const FETCH_TIMEOUT_MS = 9_000
/**
 * How long one provider may hold up a sweep.
 *
 * Providers run together, so before this a single endpoint that accepted a connection and
 * then said nothing held the whole sweep open until the platform killed the function —
 * taking the providers that had already finished down with it, because none of them had
 * written its ledger row yet. A provider that cannot answer in twelve seconds is a
 * provider with an outage, and an outage is something to record, not something to wait on.
 */
const PROVIDER_TIMEOUT_MS = 12_000
/**
 * How long a provider may take before the ledger admits it is still going.
 *
 * A function stops spending money when it answers, so work after the response is not
 * guaranteed to finish. When a provider outlived the response the ledger used to show
 * nothing at all, which reads exactly like a provider that was never asked. This writes
 * the attempt down while it is still in flight, so the next investigation sees "started,
 * no result recorded" instead of silence.
 */
const SLOW_MARK_MS = 1_500
/** A government CSV: New Zealand's is 2.8 MB, and a slow mirror should still finish. */
const TEXT_TIMEOUT_MS = 12_000
const USD_TTL_MS = 30 * 60 * 1000
/** Failure backoff: 2, 4, 8 … minutes, capped at an hour. */
const BACKOFF_BASE_MS = 2 * 60 * 1000
const BACKOFF_MAX_MS = 60 * 60 * 1000

type ProviderState = {
  lastAttemptAt: number | null
  lastOkAt: number | null
  lastRun: ProviderRun | null
  failures: number
  backoffUntil: number | null
}

/** Per-instance bookkeeping. The durable part is the rows and the lock. */
const state = new Map<string, ProviderState>()
let inFlight: Promise<SyncOutcome> | null = null

export type SyncOutcome = {
  ran: boolean
  reason?: string
  runs: ProviderRun[]
  changed: number
  refreshed: number
  unchanged: number
}

function stateFor(id: string): ProviderState {
  const found = state.get(id)
  if (found) return found
  const fresh: ProviderState = { lastAttemptAt: null, lastOkAt: null, lastRun: null, failures: 0, backoffUntil: null }
  state.set(id, fresh)
  return fresh
}

/** Test hook: forget every in-memory interval and backoff. */
export function resetSyncState(): void {
  state.clear()
  inFlight = null
  usdCache = null
}

let usdCache: {
  at: number
  date: string | null
  fetchedAt: string | null
  rates: Record<string, number>
} | null = null

/**
 * USD figures come from the same daily file the currency converter uses, so the two
 * features can never quote different dollars on the same day. A missing rate is
 * reported as missing: a fuel price with no trustworthy exchange rate shows its
 * local figure and no USD one.
 */
export async function usdConverter(getJson: GetJson, now: number): Promise<UsdConverter> {
  if (!usdCache || now - usdCache.at > USD_TTL_MS) {
    try {
      const today = new Date(now).toISOString().slice(0, 10)
      const collected = await collectNewest({ base: 'usd', today, getJson })
      if (collected.file) {
        usdCache = {
          at: now,
          date: collected.file.date,
          fetchedAt: new Date(now).toISOString(),
          rates: collected.file.rates as Record<string, number>,
        }
      }
    } catch {
      // Keep whatever we had; a failed rate read must not fail a fuel sync.
    }
  }
  const cache = usdCache
  return (currency: string) => {
    const code = currency.trim().toUpperCase()
    if (code === 'USD') return { rate: 1, date: cache?.date ?? null, fetchedAt: cache?.fetchedAt ?? null }
    const rate = cache?.rates?.[code.toLowerCase()]
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
      return { rate: null, date: cache?.date ?? null, fetchedAt: cache?.fetchedAt ?? null }
    }
    return { rate, date: cache?.date ?? null, fetchedAt: cache?.fetchedAt ?? null }
  }
}

/** True when the provider's own published interval has elapsed. */
export function isDue(id: string, refreshMs: number, now: number): boolean {
  const current = state.get(id)
  if (!current) return true
  if (current.backoffUntil && current.backoffUntil > now) return false
  const last = current.lastOkAt ?? current.lastAttemptAt
  if (last === null) return true
  // A provider that failed is due again sooner than its interval, but only after
  // its backoff has passed — the check above already enforced that.
  return now - last >= refreshMs
}

/** The exchange file behind the USD column, for `/status`. */
export function exchangeSnapshot(): { date: string | null; fetchedAt: string | null } | null {
  if (!usdCache) return null
  return { date: usdCache.date, fetchedAt: usdCache.fetchedAt }
}

export function providerState(id: string): {
  lastRun: ProviderRun | null
  nextRunAt: string | null
  backoffUntil: string | null
} {
  const current = state.get(id)
  if (!current) return { lastRun: null, nextRunAt: null, backoffUntil: null }
  const next = current.backoffUntil ?? (current.lastOkAt ?? current.lastAttemptAt)
  return {
    lastRun: current.lastRun,
    nextRunAt: next ? new Date(next).toISOString() : null,
    backoffUntil: current.backoffUntil ? new Date(current.backoffUntil).toISOString() : null,
  }
}

function record(state: ProviderState, run: ProviderRun, now: number): void {
  state.lastRun = run
  state.lastAttemptAt = Date.parse(run.startedAt)
  if (run.ok) {
    state.lastOkAt = Date.parse(run.finishedAt)
    state.failures = 0
    state.backoffUntil = null
  } else {
    state.failures += 1
    const wait = Math.min(BACKOFF_BASE_MS * 2 ** (state.failures - 1), BACKOFF_MAX_MS)
    state.backoffUntil = now + wait
  }
}

export type SyncOptions = {
  store: FuelStore
  now?: number
  /** Ignore the intervals and ask everyone (the cron and the internal endpoint). */
  force?: boolean
  /** Restrict to these provider ids. */
  only?: string[]
  /** Restrict to one country, for the fast path when a visitor opens it. */
  country?: string
  /** Ask these providers instead of the registry. Used by the tests; the app never sets it. */
  providers?: Provider[]
  getJson?: GetJson
  getText?: GetText
  getBytes?: GetBytes
}

/**
 * One sweep, shared by every caller in this instance: two visitors arriving
 * together get the same promise rather than two sweeps.
 */
export function runSync(options: SyncOptions): Promise<SyncOutcome> {
  if (inFlight) return inFlight
  inFlight = execute(options).finally(() => {
    inFlight = null
  })
  return inFlight
}

/**
 * Fill a young store's history from a provider's own archive.
 *
 * A price that changes once a month leaves a 90 day chart empty for weeks, and a store
 * created today has nothing behind it at all. Where a provider publishes its past
 * notifications, that history is real data with real effective dates, so it can be
 * drawn as long as it is written as history: never current, never carrying a USD figure
 * computed with a rate from another year, and skipped where the date is already stored.
 *
 * It runs only when the stored series is thin, so the archive is fetched once and not
 * on every sweep.
 */
const BACKFILL_DAYS = 120
const BACKFILL_MIN_POINTS = 6

async function providersNeedingHistory(
  providers: Provider[],
  store: FuelStore,
  only?: string,
): Promise<Provider[]> {
  const needing: Provider[] = []
  for (const provider of providers) {
    if (!provider.fetchHistory || !provider.historyCountry) continue
    if (only && provider.historyCountry !== only) continue
    try {
      const stored = await store.history(provider.historyCountry, undefined, 400)
      const dates = new Set(stored.map((row) => row.effectiveDate).filter(Boolean))
      if (dates.size < BACKFILL_MIN_POINTS) needing.push(provider)
    } catch {
      // An unreadable store is not a reason to fetch an archive that may not be needed.
    }
  }
  return needing
}

async function backfillHistory(providers: Provider[], store: FuelStore, ctx: ProviderContext): Promise<number> {
  let inserted = 0
  for (const provider of providers) {
    if (!provider.fetchHistory) continue
    try {
      const points = await provider.fetchHistory(ctx, { days: BACKFILL_DAYS })
      inserted += (await store.seedHistory(provider.meta.id, points)).inserted
    } catch {
      // An archive that cannot be read is not a failed sweep: today's prices are
      // already written, and the next sweep can try again.
    }
  }
  return inserted
}

/**
 * Resolve with the provider's observations, or reject when it misses its deadline.
 *
 * The losing promise is left to settle on its own: the sweep is a request handler, and
 * cancelling a fetch mid-flight buys nothing that the deadline has not already bought.
 */
function withDeadline<T>(work: Promise<T>, id: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${id} did not answer within ${PROVIDER_TIMEOUT_MS / 1000}s`))
    }, PROVIDER_TIMEOUT_MS)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (failure) => {
        clearTimeout(timer)
        reject(failure)
      },
    )
  })
}

async function execute(options: SyncOptions): Promise<SyncOutcome> {
  const now = options.now ?? Date.now()
  const store = options.store
  const getJson = options.getJson ?? serverGetJson(FETCH_TIMEOUT_MS)
  // Government CSVs are large — New Zealand's weekly table is a couple of megabytes — so
  // the text deadline is shorter than the JSON one. Half a table is worse than none.
  const getText = options.getText ?? serverGetText(TEXT_TIMEOUT_MS)
  const getBytes = options.getBytes ?? serverGetBytes(TEXT_TIMEOUT_MS)
  const country = options.country?.toUpperCase()

  const candidates = options.providers ?? (country ? providersForCountry(country) : enabledProviders())
  const due = candidates.filter((provider) => {
    if (options.only && !options.only.includes(provider.meta.id)) return false
    return options.force ? true : isDue(provider.meta.id, provider.meta.refreshMs, now)
  })

  // A young store needs its archive filled even when every provider was read a minute
  // ago, so this is checked before the interval test rather than after it.
  const needingHistory = await providersNeedingHistory(candidates, store, country)

  if (!due.length && !needingHistory.length) {
    return { ran: false, reason: 'every provider is inside its own interval', runs: [], changed: 0, refreshed: 0, unchanged: 0 }
  }

  const holder = `${now}-${Math.random().toString(36).slice(2, 8)}`
  const release = await store.lock(LOCK_KEY, holder, LOCK_TTL_MS)
  if (!release) {
    return { ran: false, reason: 'another sweep holds the lock', runs: [], changed: 0, refreshed: 0, unchanged: 0 }
  }

  const runs: ProviderRun[] = []
  const outcome: SyncOutcome = { ran: true, runs, changed: 0, refreshed: 0, unchanged: 0 }

  try {
    const convert = await usdConverter(getJson, now)

    // Providers are independent, so they run together: a sweep is bounded by its
    // slowest provider rather than by the sum of all of them. That matters because the
    // request that triggers a sweep only has a few seconds before it has to answer.
    const results = await Promise.all(
      due.map(async (provider) => {
        // Stamps come from the sweep's clock, not the wall clock, so the intervals the
        // engine compares against and the ledger it writes agree with each other.
        const startedAt = new Date(now).toISOString()
        const began = Date.now()
        const current = stateFor(provider.meta.id)
        let observations: SourceObservation[] = []
        let error: string | undefined
        let inserted = 0
        let unchanged = 0

        const inFlight = setTimeout(() => {
          void store
            .logRun({
              source: provider.meta.id,
              startedAt,
              finishedAt: startedAt,
              ok: false,
              records: 0,
              countries: 0,
              ms: 0,
              error: 'started; no result recorded before the response was sent',
            })
            .catch(() => undefined)
        }, SLOW_MARK_MS)

        try {
          const context = {
            now,
            today: new Date(now).toISOString().slice(0, 10),
            getJson,
            getText,
            getBytes,
          }
          const work =
            country && provider.fetchCountry
              ? provider.fetchCountry(country, context)
              : provider.fetchAll(context)
          observations = await withDeadline(work, provider.meta.id)
          if (country && !provider.fetchCountry) {
            observations = observations.filter((row) => row.country === country)
          }
        } catch (failure) {
          error = failure instanceof Error ? failure.message : 'the provider could not be reached'
        } finally {
          clearTimeout(inFlight)
        }

        const elapsed = Date.now() - began
        const run: ProviderRun = {
          source: provider.meta.id,
          startedAt,
          // The ledger's clock is the sweep's, with the request's real duration added:
          // a sweep in a test says it took 0 ms, and one in production says the truth.
          finishedAt: new Date(now + elapsed).toISOString(),
          ok: !error && observations.length > 0,
          records: observations.length,
          countries: new Set(observations.map((row) => row.country)).size,
          ms: elapsed,
          error: error ?? (observations.length ? undefined : 'the provider returned no usable prices'),
        }

        if (run.ok) {
          try {
            const applied = await store.apply(provider.meta.id, observations, convert)
            inserted = applied.inserted
            unchanged = applied.unchanged
          } catch (failure) {
            run.ok = false
            run.error = failure instanceof Error ? failure.message : 'the store rejected the write'
          }
        }

        record(current, run, now)
        await store.logRun(run).catch(() => undefined)
        return { run, inserted, unchanged }
      }),
    )

    for (const { run, inserted, unchanged } of results) {
      runs.push(run)
      outcome.changed += inserted
      outcome.refreshed += unchanged
      outcome.unchanged += unchanged
    }

    if (needingHistory.length) {
      await backfillHistory(needingHistory, store, {
        now,
        today: new Date(now).toISOString().slice(0, 10),
        getJson,
        getText,
      })
    }

    // Only a sweep that actually read a provider is a sync; filling an archive is not.
    if (due.length) await store.setLastSync(new Date().toISOString()).catch(() => undefined)
  } finally {
    await release().catch(() => undefined)
  }

  return outcome
}
