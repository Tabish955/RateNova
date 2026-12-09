// @ts-nocheck — this file is deliberately plain JavaScript: see the note below.
/**
 * One pair, one figure, five fields: the compact twin of `/api/rates`.
 *
 * This exists so a number can be compared without reading a table. It answers
 * the shape another site's diagnostic endpoint can be held to — the date the file
 * carries, the rate itself, the host that supplied it, when we looked, and the
 * exact URL that produced it — so two services can be put side by side, field by
 * field, from a phone or a terminal.
 *
 *   /api/rate?from=USD&to=PKR
 *
 * It runs the same comparison as the page: every mirror asked at once, the reply
 * with the latest date wins, ties to the preferred mirror. Nothing is cached, and
 * `upstreamUrl` can be opened in a tab to see the published file itself.
 *
 * Plain JavaScript syntax only, with `.js` on every relative import: Vercel uploads
 * the modules a function needs by parsing this entrypoint as JavaScript, so a type
 * annotation here would leave the deployed function without `src/lib`. The reasons
 * are set out at the top of `api/rates.ts`.
 */

import { collectNewest } from '../src/lib/rate-source.js'
import { beginJson, commitStamp, firstValue, readQuery, serverGetJson } from '../src/lib/rate-http.js'
import { allow, clientKey } from '../src/lib/insight-guard.js'

const CODE = /^[a-z0-9]{2,12}$/i
/** The same ceiling as `/api/rates`: enough for a person, too little to be a proxy. */
const READ_POLICY = { burst: 30, burstMs: 60_000, day: 1_000, dayMs: 24 * 60 * 60 * 1000 }
const FRESH_POLICY = { burst: 5, burstMs: 60_000, day: 100, dayMs: 24 * 60 * 60 * 1000 }
const TIMEOUT_MS = 8_000

const getJson = serverGetJson(TIMEOUT_MS)

/** The same sharing rule as `/api/rates`, in miniature: one collection per minute. */
const COLLECT_MS = 60_000
const COLLECTIONS = new Map()

async function collectShared({ base, today, fresh, getJson }) {
  if (fresh) return { collected: await collectNewest({ base, today, fresh, getJson }), at: Date.now() }

  const now = Date.now()
  const hit = COLLECTIONS.get(base)
  if (hit && now - hit.at < COLLECT_MS) return { collected: await hit.promise, at: hit.at }

  const promise = collectNewest({ base, today, fresh, getJson })
  COLLECTIONS.set(base, { at: now, promise })
  if (COLLECTIONS.size > 500) {
    const oldest = COLLECTIONS.keys().next().value
    if (oldest !== undefined) COLLECTIONS.delete(oldest)
  }
  promise.catch(() => COLLECTIONS.delete(base))
  return { collected: await promise, at: now }
}

/** Test hook: forget the shared collection between cases. */
export function resetCollections() {
  COLLECTIONS.clear()
}

export default async function handler(req, res) {
  beginJson(res)

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Use GET.' })
    return
  }

  const query = readQuery(req)
  const fresh = firstValue(query.fresh) === '1'
  const caller = clientKey(req.headers ?? {})
  const quota = allow(`currency-rate:${caller}`, READ_POLICY)
  if (!quota.ok) {
    res.setHeader('Retry-After', String(quota.retryAfter))
    res.status(429).json({ ok: false, error: 'Rate limit exceeded. Please retry after the indicated delay.' })
    return
  }
  if (fresh) {
    const freshQuota = allow(`currency-rate-fresh:${caller}`, FRESH_POLICY)
    if (!freshQuota.ok) {
      res.setHeader('Retry-After', String(freshQuota.retryAfter))
      res.status(429).json({ ok: false, error: 'Fresh upstream checks are limited to 5 per minute and 100 per day. Please retry after the indicated delay.' })
      return
    }
  }

  const from = (firstValue(query.from) || firstValue(query.base) || 'usd').toLowerCase()
  const to = (firstValue(query.to) || firstValue(query.target)).toLowerCase()

  if (!CODE.test(from) || !CODE.test(to)) {
    res.status(400).json({ error: 'from and to must be currency codes, like USD and PKR.' })
    return
  }

  const today = new Date().toISOString().slice(0, 10)
  const shared = await collectShared({ base: from, today, fresh, getJson })
  const collected = shared.collected
  const checkedAt = new Date(shared.at).toISOString()

  if (!collected.file) {
    res.status(502).json({
      date: null,
      rate: null,
      source: null,
      fetchedAt: checkedAt,
      upstreamUrl: null,
      from,
      to,
      error: collected.error instanceof Error ? collected.error.message : 'No mirror answered.',
      mirrors: collected.reports,
    })
    return
  }

  const rate = collected.file.rates[to]
  res.setHeader('Cache-Control', fresh ? 'no-store, max-age=0' : 'public, max-age=0, s-maxage=120, stale-while-revalidate=3600')
  res.status(200).json({
    date: collected.file.date,
    rate: typeof rate === 'number' ? rate : null,
    source: collected.source,
    fetchedAt: checkedAt,
    upstreamUrl: collected.url,
    from,
    to,
    /** Today as the server sees it, so a lagging file can be told from a broken one. */
    today,
    behind: collected.file.date < today,
    commit: commitStamp(),
  })
}
