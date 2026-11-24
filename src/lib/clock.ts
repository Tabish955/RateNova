/**
 * What the page believes the time is.
 *
 * `Date.now()` is the visitor's device, which can be minutes or days out. The
 * difference matters here more than on most sites: the daily files are named
 * for a calendar day, and a clock a day ahead asks for a file that does not
 * exist yet, while a clock a day behind asks for yesterday's and cannot tell
 * that a newer one has been published.
 *
 * One request to this site's own `/api/clock` fixes it. The offset is kept in
 * memory for the life of the tab; if that request fails, the device clock is
 * used and the page says nothing about how fresh the rate is, rather than
 * guessing.
 */

export type ClockSource = 'server' | 'device'

const SYNC_TIMEOUT_MS = 1500

let offsetMs = 0
let source: ClockSource = 'device'
let pending: Promise<ClockSource> | null = null

/** Milliseconds sampled from the device clock, corrected by the server offset. */
export function serverNow(): number {
  return Date.now() + offsetMs
}

export function clockSource(): ClockSource {
  return source
}

/**
 * Records the server's reading. `receivedAt` is when the reply arrived, so the
 * half round trip is not counted as clock error.
 */
export function setServerTime(iso: string, receivedAt = Date.now()): boolean {
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed) || Math.abs(parsed - receivedAt) > 1000 * 60 * 60 * 24 * 365 * 50) {
    return false
  }
  offsetMs = parsed - receivedAt
  source = 'server'
  return true
}

/** ISO calendar day in UTC: the day the published files are named for. */
export function utcToday(now = serverNow()): string {
  return new Date(now).toISOString().slice(0, 10)
}

/**
 * ISO calendar day where the visitor actually is. The device timezone is the
 * right one to use even when its clock is wrong, so the correction is applied
 * to the instant and the format is left to the browser.
 */
export function localToday(now = serverNow()): string {
  const date = new Date(now)
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date)
    const part = (type: string) => parts.find((piece) => piece.type === type)?.value ?? ''
    const year = part('year')
    const month = part('month')
    const day = part('day')
    if (year && month && day) return `${year}-${month}-${day}`
  } catch {
    // Fall back to UTC below.
  }
  return date.toISOString().slice(0, 10)
}

/** Asks `/api/clock` once per tab; concurrent callers share the request. */
export function syncClock(fetchImpl: typeof fetch = fetch): Promise<ClockSource> {
  if (source === 'server') return Promise.resolve(source)
  if (pending) return pending
  if (typeof fetchImpl !== 'function') return Promise.resolve(source)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS)

  pending = fetchImpl('/api/clock', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) return source
      const data = (await response.json()) as { now?: unknown }
      if (typeof data.now === 'string') setServerTime(data.now)
      return source
    })
    .catch(() => source)
    .finally(() => {
      clearTimeout(timer)
      pending = null
    })

  return pending
}

/**
 * Resolves when the clock is as good as it is going to get: synced, refused, or
 * timed out. Never rejects and never waits longer than the sync timeout.
 */
export function ensureClock(): Promise<ClockSource> {
  if (source === 'server') return Promise.resolve(source)
  return syncClock()
}

/** Test hook: forget the correction. */
export function resetClock(): void {
  offsetMs = 0
  source = 'device'
  pending = null
}
