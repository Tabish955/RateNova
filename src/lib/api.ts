import { serverNow, utcToday } from './clock'
import { dateDaysAgo, isoDate } from './format'

export type RatesFile = {
  date: string
  base: string
  rates: Record<string, number>
}

export type HistoryPoint = { date: string; rate: number }

/**
 * Two public mirrors of the same published file. The project's own documentation
 * asks clients to fall back from jsDelivr to pages.dev, so every fetch does.
 */
const HOSTS = [
  {
    latest: (path: string) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/${path}`,
    dated: (date: string, path: string) =>
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/${path}`,
    name: 'jsDelivr',
  },
  {
    latest: (path: string) => `https://latest.currency-api.pages.dev/v1/${path}`,
    dated: (date: string, path: string) => `https://${date}.currency-api.pages.dev/v1/${path}`,
    name: 'pages.dev',
  },
]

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

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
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

function parseRatesFile(raw: unknown, code: string): RatesFile {
  if (!raw || typeof raw !== 'object') throw new Error('Rate file was not readable')
  const record = raw as Record<string, unknown>
  const table = record[code]
  if (!table || typeof table !== 'object') throw new Error('Rate table was missing from the file')

  const rates: Record<string, number> = {}
  for (const [code2, value] of Object.entries(table as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      rates[code2.toLowerCase()] = value
    }
  }
  if (Object.keys(rates).length === 0) throw new Error('Rate table was empty')

  return {
    date: typeof record.date === 'string' ? record.date : '',
    base: code,
    rates,
  }
}

export async function fetchCurrencies(signal?: AbortSignal): Promise<Record<string, string>> {
  let lastError: unknown
  for (const host of HOSTS) {
    try {
      return parseCurrencies(await getJson(host.latest('currencies.json'), signal))
    } catch (error) {
      lastError = error
      if (signal?.aborted) break
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Currency list was unavailable')
}

/**
 * The newest published file.
 *
 * The `@latest` alias is resolved by the CDN and then cached, so it can still
 * point at yesterday's version for hours after today's is published. The file
 * for a given day has a fixed URL the moment it exists, so that is asked for
 * first — named for the server's UTC day, not the device's — and the alias is
 * only the fallback for the window before the day's file appears.
 */
export async function fetchLatestRates(base: string, signal?: AbortSignal): Promise<RatesFile> {
  const code = base.toLowerCase()
  const path = `currencies/${code}.json`
  const today = utcToday()
  let lastError: unknown

  for (const host of HOSTS) {
    try {
      return parseRatesFile(await getJson(host.dated(today, path), signal), code)
    } catch (error) {
      lastError = error
      if (signal?.aborted) break
    }
    try {
      return parseRatesFile(await getJson(host.latest(path), signal), code)
    } catch (error) {
      lastError = error
      if (signal?.aborted) break
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Rates were unavailable')
}

/** A published file for a past day. Returns null when that day was never published. */
export async function fetchRatesOnDate(
  base: string,
  date: string,
  signal?: AbortSignal,
): Promise<RatesFile | null> {
  const code = base.toLowerCase()
  const path = `currencies/${code}.json`
  for (const host of HOSTS) {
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
