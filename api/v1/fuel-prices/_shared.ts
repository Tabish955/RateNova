// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * The plumbing every fuel endpoint shares, and the import graph the deployer needs.
 *
 * The block of imports below is not used by this file. Vercel decides what to upload
 * for a function by parsing the entrypoint as JavaScript and following its imports;
 * it cannot parse TypeScript, so a `.ts` module it reaches is uploaded but never
 * searched for its own dependencies. Listing the whole module graph here — in a file
 * that *is* parseable — is what makes the graph walkable.
 *
 * `tests/deploy-bundle.test.ts` traces each endpoint, builds only the files the
 * tracer found, and loads the handler from that bundle. Adding a module and
 * forgetting it here fails there, not in production.
 */

import '../../../src/lib/rate-source.js'
import '../../../src/lib/fuel/fuels.js'
import '../../../src/lib/fuel/units.js'
import '../../../src/lib/fuel/countries.js'
import '../../../src/lib/fuel/flag-files.js'
import '../../../src/lib/fuel/verify.js'
import '../../../src/lib/fuel/query.js'
import '../../../src/lib/fuel/xlsx.js'
import '../../../src/lib/fuel/registry.js'
import '../../../src/lib/fuel/sync.js'
import '../../../src/lib/fuel/providers/index.js'
import '../../../src/lib/fuel/providers/openvan.js'
import '../../../src/lib/fuel/providers/oilprices-pk.js'
import '../../../src/lib/fuel/providers/autoones-pk.js'
import '../../../src/lib/fuel/providers/ec-oil-bulletin.js'
import '../../../src/lib/fuel/providers/eia-us.js'
import '../../../src/lib/fuel/providers/france-prix-carburants.js'
import '../../../src/lib/fuel/providers/my-data-gov.js'
import '../../../src/lib/fuel/providers/nz-comcom.js'
import '../../../src/lib/fuel/store/index.js'
import '../../../src/lib/fuel/store/memory.js'
import '../../../src/lib/fuel/store/supabase.js'

import { beginJson, firstValue, readQuery } from '../../../src/lib/rate-http.js'
import { resolveStore } from '../../../src/lib/fuel/store/index.js'
import { enabledProviders } from '../../../src/lib/fuel/providers/index.js'
import { providerState, runSync } from '../../../src/lib/fuel/sync.js'

/**
 * How long a request may wait on a sweep, per kind of route.
 *
 * A list is a page someone opened; a national price changes weekly, and the scheduler
 * keeps the store current whether anyone is looking or not, so the list has no business
 * waiting on the network. It waits 600ms, which is enough for the fast Pakistan feeds to
 * finish inside the response and short enough to be invisible.
 *
 * A country page is a person reading one number and refreshing it, so it may wait
 * longer: 2.5s catches the international feed as well.
 *
 * A store with nothing in it waits 4s regardless, because an empty first visit is worse
 * than a slow one, and there is nothing else to show.
 *
 * The sweep itself is never cancelled. It keeps running after the response, the lock it
 * holds expires on its own if the platform freezes the instance mid-flight, and the next
 * requester or the cron picks up whatever it did not finish.
 */
export const LIST_GRACE_MS = 250
// Raised from 2,500 ms after a government spreadsheet was found taking longer than the
// old ceiling: the sweep was frozen mid-fetch and wrote nothing, which looked identical to
// a source that had never been asked. This is a ceiling, not a delay. Providers answer in
// well under a second, so the usual wait is unchanged.
const DETAIL_GRACE_MS = 5_500
const EMPTY_GRACE_MS = 4_000

/**
 * How long a copy of an answer may sit on the CDN.
 *
 * Fuel prices change a few times a month, and a national price list is the same
 * document for everybody. Without this, every visitor is a function invocation and a
 * read of the store; with it, ten thousand people arriving together cost the origin
 * one read per minute and the live long poll still tells open pages the moment a
 * price actually moves. The windows are short enough that a new notification appears
 * while the visitor who asked is still on the page, and long enough to matter.
 */
const CACHE = {
  /** The list, the country index and one country: the same minute as the sweep. */
  list: 'public, max-age=0, s-maxage=300, stale-while-revalidate=900',
  /** Recorded prices only change when a price does, so they can sit longer. */
  history: 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
  /** The catalogue of fuel types changes when the code does, not when a price does. */
  catalogue: 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800',
}

export function openJson(res, cache) {
  beginJson(res)
  // Public read-only JSON: other people's pages may quote it, and nothing here is
  // personal, so the browser is allowed to read it from anywhere.
  res.setHeader('Access-Control-Allow-Origin', '*')
  // `status` long-polls and `sync` writes, so both stay uncacheable by omission.
  res.setHeader('Cache-Control', cache ? CACHE[cache] : 'no-store, max-age=0')
}

/** True when a provider should be asked now, without asking the sync engine. */
function anythingDue() {
  const now = Date.now()
  for (const provider of enabledProviders()) {
    const live = providerState(provider.meta.id)
    if (live.backoffUntil && Date.parse(live.backoffUntil) > now) continue
    if (!live.lastRun) return true
    if (now - Date.parse(live.lastRun.finishedAt) >= provider.meta.refreshMs) return true
  }
  return false
}

/**
 * Stale-while-revalidate, with a ceiling.
 *
 * The caller gets its answer from the store; a sweep is started only when something
 * is actually due, and it is awaited for at most a few seconds so a slow provider
 * cannot turn a page view into a timeout. Whatever the sweep has not finished stays
 * unfinished — the next visitor or the cron picks it up, which is the only honest
 * way to do this without a queue.
 */
export async function withFreshData(store, { country, force = false, grace = DETAIL_GRACE_MS } = {}) {
  const empty = !force && !country ? !(await hasRows(store)) : false
  const needed = force || empty || anythingDue()
  if (!needed) return { swept: false, reason: 'inside every provider interval' }

  const wait = Math.max(grace, empty || force ? EMPTY_GRACE_MS : 0)

  try {
    const sweep = runSync({ store, country, force })
    const outcome = await Promise.race([
      sweep,
      new Promise((resolve) => setTimeout(() => resolve({ ran: false, reason: 'still running' }), wait)),
    ])
    // The response is sent; if the sweep is still going, let it go without making the
    // runtime report an unhandled rejection on the way out.
    sweep.catch(() => {})
    return { swept: Boolean(outcome?.ran), reason: outcome?.reason ?? null, outcome }
  } catch (error) {
    // A failed sweep still has to serve the last verified price.
    return { swept: false, reason: error instanceof Error ? error.message : 'the sweep threw' }
  }
}

/**
 * Whether the store has anything in it, asked as cheaply as it can be answered.
 *
 * This used to read every current row just to count them, which on a list request meant a
 * full table read before the platform had decided whether to sweep. The version counter is
 * bumped by the first write, so one small query answers the same question.
 */
async function hasRows(store) {
  try {
    if ((await store.version()) > 0) return true
    const meta = await store.meta()
    return Boolean(meta?.lastSyncAt)
  } catch {
    return false
  }
}

/** Reads the country code from a dynamic route or from the query. */
export function pathCode(req) {
  const query = readQuery(req)
  const fromQuery = firstValue(query.code).toUpperCase()
  if (/^[A-Z]{2}$/.test(fromQuery)) return fromQuery
  const raw = req.url ?? ''
  const match = raw.match(/\/(?:country|history)\/([A-Za-z]{2})(?:[/?#]|$)/)
  return match ? match[1].toUpperCase() : ''
}

export function readStore() {
  return resolveStore()
}

export { beginJson, firstValue, readQuery }

/**
 * A per-instance ceiling on public reads.
 *
 * Serverless instances are many and short-lived, so this is not a global quota: it
 * stops one client hammering one instance, and the cache in front of the data does
 * the rest. It is deliberately cheap — a map of counters cleared when it grows — and
 * it never fails a request because the limiter itself misbehaved.
 */
const BUCKETS = new Map()
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 12

/** Clear the in-memory counters between isolated tests. */
export function resetFuelApiGuard() {
  BUCKETS.clear()
}

export function guard(req, res) {
  try {
    if (!req || req.method === 'OPTIONS') return true
    const trusted = String(req.headers?.['x-real-ip'] || '').trim()
    const forwarded = String(req.headers?.['x-forwarded-for'] || '')
    // If Vercel's direct client header is absent, use the last proxy hop rather
    // than the caller-controlled left-most entry.
    const ip = trusted || forwarded.split(',').at(-1)?.trim() || req.socket?.remoteAddress || 'unknown'
    const now = Date.now()
    if (BUCKETS.size > 5_000) BUCKETS.clear()
    const bucket = BUCKETS.get(ip)
    if (!bucket || bucket.resetAt <= now) {
      BUCKETS.set(ip, { count: 1, resetAt: now + WINDOW_MS })
      return true
    }
    bucket.count += 1
    if (bucket.count > MAX_PER_WINDOW) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)))
      res.status(429).json({ ok: false, error: 'Too many requests. The data is cached; try again in a minute.' })
      return false
    }
    return true
  } catch {
    return true
  }
}
