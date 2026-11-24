import { serverNow, utcToday } from './clock'
import { dateDaysAgo, isoDate } from './format'
import {
  MIRRORS,
  collectNewest,
  parseRatesFile,
  readRatesTable,
  type GetJson,
  type MirrorReport,
  type RatesFile,
} from './rate-source'

export type { RatesFile, MirrorReport } from './rate-source'

export type HistoryPoint = { date: string; rate: number }

const TIMEOUT_MS = 12_000

function withTimeout(signal?: AbortSignal): AbortSignal {
  const signals: AbortSignal[] = []
  if (signal) signals.push(signal)
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    signals.push(AbortSignal.timeout(TIMEOUT_MS))
  }
  if (signals.length === 0) return new AbortController().signal
  if (signals.length === 1) return signals[0]
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals)
  return signals[0]
}

const getJson: GetJson = async (url, signal) => {
  const response = await fetch(url, {
    signal: withTimeout(signal),
    headers: { Accept: 'application/json' },
    cache: 'no-cache',
  })
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`)
  return response.json()
}

export function parseCurrencies(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') throw new Error('Currency list was not readable')
  const out: Record<string, string> = {}
  for (const [code, name] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof name === 'string' && name.trim()) out[code.toLowerCase()] = name.trim()
  }
  if (Object.keys(out).length === 0) throw new Error('Currency list was empty')
  return out
}

export async function fetchCurrencies(signal?: AbortSignal): Promise<Record<string, string>> {
  let lastError: unknown
  for (const host of MIRRORS) {
    try {
      return parseCurrencies(await getJson(host.latest('currencies.json'), signal))
    } catch (error) {
      lastError = error
      if (signal?.aborted) break
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Currency list was unavailable')
}

/** A rate file plus where it came from, so the page can show its own receipt. */
export type LatestRates = RatesFile & {
  source?: string
  mirrors?: MirrorReport[]
}

/**
 * Our own endpoint's answer.
 *
 * The server runs the same multi-mirror comparison as the browser, on a different
 * network, and dates its reply. Asking it is the shortest path to a fresh file
 * that does not depend on how the visitor's network reaches a public CDN.
 */
async function fetchFromOwnServer(
  code: string,
  signal: AbortSignal | undefined,
  fresh: boolean,
): Promise<LatestRates> {
  const params = new URLSearchParams({ base: code })
  if (fresh) params.set('fresh', '1')

  const raw = await getJson(`/api/rates?${params.toString()}`, signal)
  if (!raw || typeof raw !== 'object') throw new Error('The rate endpoint did not answer')

  const record = raw as Record<string, unknown>
  const rates = readRatesTable(record.rates)
  if (!rates) throw new Error('The rate endpoint returned no rates')

  return {
    date: typeof record.date === 'string' ? record.date : '',
    base: code,
    rates,
    source: typeof record.source === 'string' ? record.source : undefined,
    mirrors: Array.isArray(record.mirrors) ? (record.mirrors as MirrorReport[]) : undefined,
  }
}

/**
 * The newest published file, asked of our own endpoint and of every mirror at
 * once, then compared by the date written inside each reply.
 *
 * Both paths run in parallel so this costs no extra waiting. Two independent
 * answers make a single stale cache — on the visitor's line, at a CDN edge, or in
 * a function instance — unable to hold the page back: the later date wins, and a
 * tie goes to our endpoint because it carries the record of how it was checked.
 */
export async function fetchLatestRates(
  base: string,
  signal?: AbortSignal,
  options: { fresh?: boolean } = {},
): Promise<LatestRates> {
  const code = base.toLowerCase()
  const today = utcToday()
  const fresh = options.fresh === true

  const [own, direct] = await Promise.allSettled([
    fetchFromOwnServer(code, signal, fresh),
    collectNewest({ base: code, today, fresh, signal, getJson }),
  ])

  const fromServer = own.status === 'fulfilled' ? own.value : null
  const fromMirrors: LatestRates | null =
    direct.status === 'fulfilled' && direct.value.file
      ? {
          ...direct.value.file,
          source: direct.value.source ?? undefined,
          mirrors: direct.value.reports,
        }
      : null

  if (fromServer && fromMirrors) {
    return (fromMirrors.date || '') > (fromServer.date || '') ? fromMirrors : fromServer
  }
  if (fromServer) return fromServer
  if (fromMirrors) return fromMirrors

  const directError = direct.status === 'rejected' ? direct.reason : direct.value.error
  const ownError = own.status === 'rejected' ? own.reason : null
  const reason = directError ?? ownError
  throw reason instanceof Error ? reason : new Error('Rates were unavailable')
}

/** A published file for a past day. Returns null when that day was never published. */
export async function fetchRatesOnDate(
  base: string,
  date: string,
  signal?: AbortSignal,
): Promise<RatesFile | null> {
  const code = base.toLowerCase()
  const path = `currencies/${code}.json`
  for (const host of MIRRORS) {
    try {
      return parseRatesFile(await getJson(host.dated(date, path), signal), code)
    } catch (error) {
      if (signal?.aborted) throw error
    }
  }
  return null
}

async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(runners)
  return results
}

export type HistoryOptions = {
  base: string
  target: string
  days: number
  step: number
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
}

/**
 * Daily files carry every pair, so a series is assembled from one file per date.
 * Requests run six at a time, and days the project never published are skipped.
 */
export async function fetchHistory(options: HistoryOptions): Promise<HistoryPoint[]> {
  const { base, target, days, step, signal, onProgress } = options
  const offsets: number[] = []
  for (let offset = days; offset > 0; offset -= step) offsets.push(offset)
  offsets.push(0)

  // Dates come from the corrected clock: a device a day behind would otherwise
  // ask for a series that stops before today.
  const now = new Date(serverNow())
  const dates = offsets.map((offset) => isoDate(dateDaysAgo(offset, now)))
  const upperTarget = target.toLowerCase()
  let done = 0
  onProgress?.(0, dates.length)

  const rows = await mapWithLimit(dates, 6, async (date) => {
    const file = await fetchRatesOnDate(base, date, signal)
    done += 1
    onProgress?.(done, dates.length)
    const rate = file?.rates[upperTarget]
    return rate ? { date, rate } : null
  })

  const points = rows
    .filter((row): row is HistoryPoint => row !== null)
    .sort((a, b) => a.date.localeCompare(b.date))

  if (points.length < 2) throw new Error('Not enough daily history for this pair yet')
  return points
}
