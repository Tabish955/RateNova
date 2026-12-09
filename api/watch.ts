// @ts-nocheck — this file is deliberately plain JavaScript: see the note below.
/**
 * Watching for the next published day.
 *
 * A page left open should not have to wait for its next scheduled refresh to
 * notice that the day's file has appeared. The cheapest way to know is to ask
 * for a file that does not exist yet: the day after the one on screen. Until the
 * publisher writes it, every mirror answers 404 in tens of milliseconds; the
 * moment it exists, one of them answers with a file whose own `date` is later.
 *
 * Two details make this fast enough to feel instant:
 *
 *  - every probe carries a cache buster, so an edge that cached yesterday's 404
 *    cannot hide the publish behind it;
 *  - the request is held open for up to twenty seconds, probing four times a
 *    second, and answers the instant something appears. The browser keeps one
 *    held request instead of firing a poll a second, so an idle tab costs one
 *    request per twenty seconds rather than one per second.
 *
 * The reply carries the whole table when it changes, so the page can apply it
 * without a second round trip.
 */

import { MIRRORS, collectNewest, parseRatesFile } from '../src/lib/rate-source.js'
import { beginJson, commitStamp, firstValue, readQuery, serverGetJson } from '../src/lib/rate-http.js'
import { nextDay } from '../src/lib/format.js'
import { allow, clientKey } from '../src/lib/insight-guard.js'

const CODE = /^[a-z0-9]{2,12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * One held request costs one function slot and up to eighty upstream probes, so
 * the allowance is tighter than the plain reads. A page holds one request at a
 * time and only while its tab is visible, which is a few per minute at most.
 */
const WATCH_POLICY = { burst: 30, burstMs: 60_000, day: 3_000, dayMs: 24 * 60 * 60 * 1000 }

/** A probe is a tiny 404 or a small JSON file; it should not be given a long leash. */
const PROBE_TIMEOUT_MS = 5_000
const FULL_TIMEOUT_MS = 8_000
const PROBE_EVERY_MS = 250
const MAX_WAIT_MS = 20_000
const MIN_WAIT_MS = 2_000

/** unpkg is left to the full check: unique URLs there are kinder as a rare ask. */
const PROBE_MIRRORS = MIRRORS.filter((mirror) => mirror.name !== 'unpkg')

const probeJson = serverGetJson(PROBE_TIMEOUT_MS)
const fullJson = serverGetJson(FULL_TIMEOUT_MS)

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)))
}

/**
 * Ask every fast mirror for the day after `since`, with a cache buster.
 * Returns the newest reply that actually carries a later date.
 */
async function probe(base, after, signal) {
  const path = `currencies/${base}.json`
  const bust = `?cb=${Date.now()}`

  const replies = await Promise.all(
    PROBE_MIRRORS.map(async (mirror) => {
      try {
        return parseRatesFile(await probeJson(mirror.dated(after, path) + bust, signal), base)
      } catch {
        return null
      }
    }),
  )

  let best = null
  for (const file of replies) {
    if (!file) continue
    if (!best || (file.date || '') > (best.date || '')) best = file
  }
  return best
}

export default async function handler(req, res) {
  beginJson(res)

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Use GET.' })
    return
  }

  const quota = allow(`watch:${clientKey(req.headers ?? {})}`, WATCH_POLICY)
  if (!quota.ok) {
    res.setHeader('Retry-After', String(quota.retryAfter))
    res.status(429).json({ ok: false, error: 'Too many watches open. Try again in a minute.' })
    return
  }

  const query = readQuery(req)
  const base = (firstValue(query.base) || 'usd').toLowerCase()
  const since = firstValue(query.since)
  const rawWait = Number(firstValue(query.wait) || 20) * 1000
  const wait = Number.isFinite(rawWait)
    ? Math.min(MAX_WAIT_MS, Math.max(MIN_WAIT_MS, rawWait))
    : MAX_WAIT_MS

  if (!CODE.test(base) || !DATE.test(since)) {
    res.status(400).json({ error: 'base must be a currency code and since a YYYY-MM-DD date.' })
    return
  }

  const started = Date.now()
  const deadline = started + wait
  const after = nextDay(since)
  let probes = 0
  let checked = false

  const answer = (file, via) => {
    res.status(200).json({
      changed: true,
      base,
      date: file.date,
      rates: file.rates,
      source: via,
      checkedAt: new Date().toISOString(),
      waitedMs: Date.now() - started,
      probes,
    })
  }

  while (Date.now() < deadline) {
    probes += 1
    const found = await probe(base, after)
    if (found && found.date > since) {
      answer(found, 'probe')
      return
    }

    // Once per wait, ask the full question as well: a mirror can publish an alias
    // update before a dated file resolves, and that is still a newer file.
    if (!checked) {
      checked = true
      const result = await collectNewest({ base, today: after, getJson: fullJson })
      if (result.file && result.file.date > since) {
        answer(result.file, 'check')
        return
      }
    }

    const left = deadline - Date.now()
    if (left <= 0) break
    await sleep(Math.min(PROBE_EVERY_MS, left))
  }

  res.status(200).json({
    changed: false,
    base,
    date: since,
    checkedAt: new Date().toISOString(),
    waitedMs: Date.now() - started,
    probes,
    commit: commitStamp(),
  })
}
