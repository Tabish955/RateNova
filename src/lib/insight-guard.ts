/**
 * Guards in front of the insight endpoint: what a daily point must look like, and
 * how often one caller may ask.
 *
 * These live beside the rest of the pure logic so they can be tested without
 * booting a server. The endpoint applies them before it does any work, so a
 * rejected request costs one header and nothing else.
 */

/** Longest window the panel ever draws, with room to spare. */
export const MAX_POINTS = 120

/**
 * One request can cost two model calls, so a caller gets a short burst
 * allowance and a daily ceiling. The counters live in the running instance's
 * memory: Vercel may run several instances and recycle them, so this is a cheap
 * first line rather than a guarantee. The hard stop is the spending cap on the
 * model key.
 */
const BURST_WINDOW_MS = 60 * 1000
const BURST_LIMIT = 8
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000
const DAY_LIMIT = 150
const BUCKET_LIMIT = 2000

/**
 * A spending policy for one endpoint: a short burst allowance plus a daily
 * ceiling, counted per address.
 *
 * The insight endpoint's numbers stay the defaults, because a token costs money;
 * the read-only endpoints pass their own, because a call costs one mirror round
 * trip and their answer is shareable anyway. Every policy is deliberately small
 * enough to read: a crawler that ignores it is the only caller that notices.
 */
export type LimitPolicy = { burst: number; burstMs: number; day: number; dayMs: number }

export const INSIGHT_POLICY: LimitPolicy = {
  burst: BURST_LIMIT,
  burstMs: BURST_WINDOW_MS,
  day: DAY_LIMIT,
  dayMs: DAY_WINDOW_MS,
}

const buckets = new Map<string, number[]>()

/**
 * A point date has to be a real calendar day. Anything else would reach the model
 * as free text inside the brief, so the shape is fixed here rather than cleaned.
 */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const stamp = new Date(Date.UTC(year, month - 1, day))
  return stamp.getUTCFullYear() === year && stamp.getUTCMonth() === month - 1 && stamp.getUTCDate() === day
}

/**
 * The caller's address. Vercel's proxy sets `x-real-ip`; the left-most
 * X-Forwarded-For entry is client-supplied and is never trusted, so the last hop
 * is used when the direct header is missing.
 */
export function clientKey(
  headers: Record<string, string | string[] | undefined>,
  fallback = 'unknown',
): string {
  const first = (value: string | string[] | undefined): string =>
    Array.isArray(value) ? value[0] ?? '' : value ?? ''

  const direct = first(headers['x-real-ip']).trim()
  if (direct) return direct

  const chain = first(headers['x-forwarded-for'])
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  return chain.length > 0 ? chain[chain.length - 1] : fallback
}

/** Sliding window: a short burst allowance plus a daily ceiling per address. */
export function allow(
  key: string,
  policy: LimitPolicy = INSIGHT_POLICY,
  now = Date.now(),
): { ok: true } | { ok: false; retryAfter: number } {
  const hits = (buckets.get(key) ?? []).filter((at) => now - at < policy.dayMs)
  const inBurst = hits.filter((at) => now - at < policy.burstMs)

  if (inBurst.length >= policy.burst) {
    const oldest = inBurst[0] ?? now
    return { ok: false, retryAfter: Math.max(1, Math.ceil((policy.burstMs - (now - oldest)) / 1000)) }
  }
  if (hits.length >= policy.day) {
    const oldest = hits[0] ?? now
    return { ok: false, retryAfter: Math.max(1, Math.ceil((policy.dayMs - (now - oldest)) / 1000)) }
  }

  hits.push(now)
  buckets.set(key, hits)
  if (buckets.size > BUCKET_LIMIT) {
    const oldestKey = buckets.keys().next().value
    if (oldestKey !== undefined) buckets.delete(oldestKey)
  }
  return { ok: true }
}

/** The insight endpoint's own allowance, unchanged in name for its callers. */
export function takeToken(key: string, now = Date.now()) {
  return allow(key, INSIGHT_POLICY, now)
}

/** Drops every counter. Used by the test run. */
export function resetLimits(): void {
  buckets.clear()
}
