import { fetchHistory, fetchLatestRates, type HistoryPoint } from './api'
import { ensureClock, serverNow, utcToday } from './clock'

const PREFIX = 'rn.'

type Stored<T> = { value: T; savedAt: number }

export function readLocal<T>(key: string): Stored<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Stored<T>
    if (!parsed || typeof parsed.savedAt !== 'number' || !('value' in parsed)) return null
    return parsed
  } catch {
    return null
  }
}

export function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ value, savedAt: Date.now() }))
  } catch {
    // A full or blocked storage must never break a conversion.
  }
}

export function removeLocal(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // ignore
  }
}

/** Keep the store small: only the most recently touched entries survive. */
function pruneGroup(group: string, keep: number): void {
  try {
    const entries: { key: string; savedAt: number }[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key || !key.startsWith(`${PREFIX}${group}.`)) continue
      const stored = readLocal<unknown>(key.slice(PREFIX.length))
      if (stored) entries.push({ key: key.slice(PREFIX.length), savedAt: stored.savedAt })
    }
    if (entries.length <= keep) return
    entries
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(keep)
      .forEach((entry) => removeLocal(entry.key))
  } catch {
    // ignore
  }
}

/** Drops the in-memory copies. Used by the test run and by a hard reload. */
export function resetCaches(): void {
  ratesMemory.clear()
  ratesInFlight.clear()
}

export type RatesSnapshot = {
  base: string
  date: string
  rates: Record<string, number>
  /** Which mirror supplied this file: the page shows it next to the check stamp. */
  source?: string
  /** Device clock, used for cache expiry only. */
  fetchedAt: number
  /** When this browser last asked for the file, on the corrected clock. */
  checkedAt?: number
}

const RATES_TTL = 3 * 60 * 60 * 1000
/** While the newest copy is already a day behind, look again sooner than that. */
const RATES_TTL_BEHIND = 15 * 60 * 1000

/** How long this snapshot may be reused. A copy from before today's file was published ages out quickly. */
function ratesTtl(snapshot: { date: string }): number {
  return snapshot.date === utcToday() ? RATES_TTL : RATES_TTL_BEHIND
}
const ratesMemory = new Map<string, RatesSnapshot>()

/**
 * Adopt a file that arrived outside the normal load — today, the live watch,
 * which hands over the whole table the moment a new day is published. It is
 * written exactly where a fetched one would be, so the next component to ask for
 * the same base gets it from memory instead of the network.
 */
export function applyRates(file: {
  base: string
  date: string
  rates: Record<string, number>
  source?: string
}): RatesSnapshot {
  const code = file.base.toLowerCase()
  const snapshot: RatesSnapshot = {
    base: code,
    date: file.date,
    rates: file.rates,
    source: file.source,
    fetchedAt: Date.now(),
    checkedAt: serverNow(),
  }
  ratesMemory.set(code, snapshot)
  writeLocal(`rates.${code}`, snapshot)
  pruneGroup('rates', 8)
  return snapshot
}
const ratesInFlight = new Map<string, Promise<{ snapshot: RatesSnapshot; stale: boolean }>>()

export type LoadedRates = { snapshot: RatesSnapshot; stale: boolean }

export async function loadRates(
  base: string,
  options: { force?: boolean; signal?: AbortSignal } = {},
): Promise<LoadedRates> {
  const code = base.toLowerCase()
  const key = `rates.${code}`
  const { force = false, signal } = options

  // Which day to ask for depends on the real date, so the clock is settled
  // first. It resolves immediately once synced, and never holds the page up for
  // longer than its own timeout.
  await ensureClock()

  if (!force) {
    // The memory map starts empty on every page load and every tab focus, so the
    // first request of a visit always goes to the network. A stored copy is a
    // fallback for a failed request, never the answer to a fresh visit.
    const inMemory = ratesMemory.get(code)
    if (inMemory && Date.now() - inMemory.fetchedAt < ratesTtl(inMemory)) {
      return { snapshot: inMemory, stale: false }
    }
    const pending = ratesInFlight.get(code)
    if (pending) return pending
  }

  const request = (async (): Promise<LoadedRates> => {
    try {
      const file = await fetchLatestRates(code, signal, { fresh: force })
      const snapshot: RatesSnapshot = {
        base: file.base,
        date: file.date,
        rates: file.rates,
        source: file.source,
        fetchedAt: Date.now(),
        checkedAt: serverNow(),
      }
      ratesMemory.set(code, snapshot)
      writeLocal(key, snapshot)
      pruneGroup('rates', 8)
      return { snapshot, stale: false }
    } catch (error) {
      // A failed request gets whatever was seen last, dated as it was; the
      // snapshot keeps its own date, so the page can say how old it is.
      const fallback = ratesMemory.get(code) ?? readLocal<RatesSnapshot>(key)?.value ?? null
      if (fallback) return { snapshot: fallback, stale: true }
      throw error
    } finally {
      ratesInFlight.delete(code)
    }
  })()

  ratesInFlight.set(code, request)
  return request
}

export const RANGES = {
  '7D': { days: 7, step: 1, label: '7 days' },
  '30D': { days: 30, step: 1, label: '30 days' },
  '90D': { days: 90, step: 2, label: '90 days' },
  '1Y': { days: 365, step: 4, label: '1 year' },
} as const

export type RangeKey = keyof typeof RANGES

export type HistorySnapshot = {
  points: HistoryPoint[]
  step: number
  savedAt: number
}

const HISTORY_TTL = 6 * 60 * 60 * 1000

export async function loadHistory(options: {
  base: string
  target: string
  range: RangeKey
  force?: boolean
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}): Promise<{ snapshot: HistorySnapshot; cached: boolean }> {
  const { base, target, range, force = false, signal, onProgress } = options
  const key = `hist.${base}.${target}.${range}`

  if (!force) {
    const stored = readLocal<HistorySnapshot>(key)
    if (stored && Date.now() - stored.savedAt < HISTORY_TTL) {
      return { snapshot: stored.value, cached: true }
    }
  }

  const config = RANGES[range]
  const points = await fetchHistory({
    base,
    target,
    days: config.days,
    step: config.step,
    signal,
    onProgress,
  })
  const snapshot: HistorySnapshot = { points, step: config.step, savedAt: Date.now() }
  writeLocal(key, snapshot)
  pruneGroup('hist', 12)
  return { snapshot, cached: false }
}

export type Prefs = {
  from: string
  to: string
  watchlist: string[]
}

const DEFAULT_PREFS: Prefs = {
  from: 'USD',
  to: 'PKR',
  watchlist: ['EUR', 'GBP', 'AED', 'INR', 'SAR'],
}

export function readPrefs(): Prefs {
  const stored = readLocal<Partial<Prefs>>('prefs')
  if (!stored) return { ...DEFAULT_PREFS }
  const value = stored.value
  return {
    from: typeof value.from === 'string' ? value.from : DEFAULT_PREFS.from,
    to: typeof value.to === 'string' ? value.to : DEFAULT_PREFS.to,
    watchlist: Array.isArray(value.watchlist)
      ? value.watchlist.filter((code): code is string => typeof code === 'string').slice(0, 12)
      : [...DEFAULT_PREFS.watchlist],
  }
}

export function writePrefs(prefs: Prefs): void {
  writeLocal('prefs', prefs)
}
