// @ts-nocheck — this file is deliberately plain JavaScript: see the note below.
/**
 * The rate endpoint: the page's own answer to "what is the newest published rate".
 *
 * Until now the browser asked three public CDNs directly and compared the replies
 * itself. That comparison was right, but it left two things outside our control:
 * the visitor's path to each CDN, and the fact that a page which looks stale is
 * indistinguishable from a page that is right. This function moves the same
 * comparison onto our own origin, so there is one answer, one timestamp, and one
 * URL that shows its working.
 *
 * Open it in a browser tab to check the site:
 *
 *   /api/rates?base=USD&target=PKR
 *
 * The reply leads with a plain sentence — the pair, the figure, the day the file
 * belongs to and when we looked — then the table, then one line per mirror saying
 * what that mirror returned. Nothing here is cached, nothing is stored, and the
 * only input read is the query string.
 *
 * If every mirror is unreachable the function says so with a 502 and still lists
 * the attempts, because a failed check is evidence too.
 *
 * ── Why this file carries no type annotations ────────────────────────────────
 * Vercel decides which files to upload with a function by parsing the entrypoint
 * as plain JavaScript, then following its imports. It does not strip types first:
 * a single annotation, `import type` line or `as` cast makes the entrypoint
 * unparseable, the tracer finds no imports, and the deployed function ships
 * without the modules it needs — every request then dies with
 * FUNCTION_INVOCATION_FAILED, while the same code works perfectly in `npm run dev`
 * and in the tests, which resolve modules with Vite instead.
 *
 * So the rule for everything under `api/` is: plain JavaScript syntax only, and
 * relative imports spelled with the `.js` extension (that is the name the file has
 * once Vercel has compiled it). The logic itself lives in `src/lib`, in full
 * TypeScript, and is imported from here.
 *
 * `npm test` re-runs the deployer's own tracer and loads the resulting bundle, so
 * a type annotation creeping back into this file fails the build rather than the
 * live site.
 */

import { MIRRORS, collectNewest } from '../src/lib/rate-source.js'
import { beginJson, commitStamp, firstValue, readQuery, serverGetJson } from '../src/lib/rate-http.js'
import { allow, clientKey } from '../src/lib/insight-guard.js'

const CODE = /^[a-z0-9]{2,12}$/i

/**
 * What one caller may ask for. The figure changes once a day and the collection
 * is shared inside the instance, so this is not a traffic valve: it is the
 * ceiling that stops a script from using the mirrors as its own free proxy.
 * A person reading the page, even with several tabs open, stays far below it.
 */
const READ_POLICY = { burst: 30, burstMs: 60_000, day: 1_000, dayMs: 24 * 60 * 60 * 1000 }
const FRESH_POLICY = { burst: 5, burstMs: 60_000, day: 100, dayMs: 24 * 60 * 60 * 1000 }
/** Distinct pairs held in memory at once; a scanner cannot grow this without bound. */
const COLLECTION_KEYS = 500

/** Vercel's default function limit is 10 s; leave the reply time inside it. */
const TIMEOUT_MS = 8_000

const getJson = serverGetJson(TIMEOUT_MS)
const COMMIT = commitStamp()

/** The one sentence that opens the reply, in the order a person reads it. */
function describe(options) {
  const { base, target, date, source, checkedAt, today, rate } = options
  // Codes are held in lower case; they are read in capitals.
  const pair = target ? `${base.toUpperCase()} → ${target.toUpperCase()}` : base.toUpperCase()
  if (!date) return `No mirror answered for ${pair} when we looked at ${checkedAt}.`
  const figure = rate ? ` = ${rate}` : ''
  const lag = date < today ? ` The newest file is dated ${date}, so today's is not published yet (today is ${today}).` : ''
  return `Newest published ${pair}${figure}, from the file dated ${date} (${source}), checked ${checkedAt}.${lag}`
}

/**
 * One upstream round per minute per instance, and a CDN copy for two.
 *
 * The number this endpoint publishes is written once a day. Fetching it again for
 * every visitor is work nobody asked for: three mirrors each time, a function
 * invocation each time, and a crowd of ten thousand people arriving at once is ten
 * thousand identical questions. So the *collection* is shared: the first request in an
 * instance asks the mirrors and everyone else inside the minute waits on the same
 * promise. `checkedAt` reports when the mirrors were actually read, not when this
 * response was written, so a cached answer never pretends to be fresher than it is.
 *
 * `?fresh=1` bypasses both layers by design: a caller that wants the mirrors asked
 * now asks for it explicitly, and that answer is marked uncacheable.
 */
const COLLECT_MS = 60_000
const COLLECTIONS = new Map()

async function collectShared({ base, today, fresh, getJson }) {
  if (fresh) return { collected: await collectNewest({ base, today, fresh, getJson }), at: Date.now() }

  const now = Date.now()
  const hit = COLLECTIONS.get(base)
  if (hit && now - hit.at < COLLECT_MS) return { collected: await hit.promise, at: hit.at }

  const promise = collectNewest({ base, today, fresh, getJson })
  COLLECTIONS.set(base, { at: now, promise })
  if (COLLECTIONS.size > COLLECTION_KEYS) {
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

/** A shared answer may sit on the CDN for this long, and be revalidated for longer. */
const SHARED_CACHE = 'public, max-age=0, s-maxage=120, stale-while-revalidate=3600'

export default async function handler(req, res) {
  beginJson(res)

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Use GET.' })
    return
  }

  const query = readQuery(req)
  const fresh = firstValue(query.fresh) === '1'
  const caller = clientKey(req.headers ?? {})
  const quota = allow(`currency-rates:${caller}`, READ_POLICY)
  if (!quota.ok) {
    res.setHeader('Retry-After', String(quota.retryAfter))
    res.status(429).json({ ok: false, error: 'Rate limit exceeded. Please retry after the indicated delay.' })
    return
  }
  if (fresh) {
    const freshQuota = allow(`currency-rates-fresh:${caller}`, FRESH_POLICY)
    if (!freshQuota.ok) {
      res.setHeader('Retry-After', String(freshQuota.retryAfter))
      res.status(429).json({ ok: false, error: 'Fresh upstream checks are limited to 5 per minute and 100 per day. Please retry after the indicated delay.' })
      return
    }
  }

  const base = (firstValue(query.base) || 'usd').toLowerCase()
  const target = firstValue(query.target).toLowerCase()

  if (!CODE.test(base) || (target && !CODE.test(target))) {
    res.status(400).json({ error: 'base and target must be currency codes, like USD or PKR.' })
    return
  }

  const now = new Date()
  const today = now.toISOString().slice(0, 10)

  const shared = await collectShared({ base, today, fresh, getJson })
  const collected = shared.collected
  // The moment the mirrors were read, which for a shared answer is earlier than now.
  const checkedAt = new Date(shared.at).toISOString()

  if (!collected.file) {
    res.status(502).json({
      ok: false,
      note: describe({ base, target, date: null, source: null, checkedAt, today, rate: undefined }),
      today,
      checkedAt,
      base,
      target: target || null,
      error: collected.error instanceof Error ? collected.error.message : 'No mirror answered.',
      mirrors: collected.reports,
    })
    return
  }

  const { file, source } = collected
  const rate = target ? file.rates[target] : undefined

  res.setHeader('Cache-Control', fresh ? 'no-store, max-age=0' : SHARED_CACHE)

  // Insertion order is the order a person reads it in, so the sentence comes first.
  res.status(200).json({
    ok: true,
    note: describe({ base, target, date: file.date, source, checkedAt, today, rate }),
    base,
    target: target || null,
    rate: rate ?? null,
    date: file.date,
    today,
    checkedAt,
    /** True when the newest published file is behind today, which is not an error. */
    behind: file.date < today,
    source,
    mirrors: collected.reports,
    rates: file.rates,
    /** Every mirror this function knows how to ask. */
    checked: MIRRORS.map((mirror) => mirror.name),
    /** The deploy this function is running, so a stale page can be told apart. */
    commit: COMMIT,
  })
}
