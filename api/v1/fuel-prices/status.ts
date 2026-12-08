// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/status
 *
 * What the system is doing: which providers are connected, when each was last asked
 * and when it will be asked again, what the stored version is, and how the countries
 * divide across the verification labels.
 *
 * It is also the live-update channel, without a websocket and without a provider
 * subscription: `?since=<version>&wait=8` holds the request open for up to eight
 * seconds and answers the moment the stored version moves. Eight is a ceiling chosen
 * against the platform, not the data: a Vercel function on the hobby plan is cut off at
 * ten seconds, and a hold that outlives the function is a request that never answers. The page then refetches
 * the prices, so a visitor sees a new notification appear without a reload.
 */

import { openJson, guard, readQuery, firstValue, readStore } from './_shared.js'
import { statusView } from '../../../src/lib/fuel/query.js'

const MAX_WAIT_S = 8
const POLL_MS = 400

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export default async function handler(req, res) {
  openJson(res)
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  const store = readStore()
  const query = readQuery(req)
  const since = Number(firstValue(query.since))
  const wait = Math.min(Math.max(Number(firstValue(query.wait)) || 0, 0), MAX_WAIT_S)

  let version = await store.version()
  const began = Date.now()
  while (wait > 0 && Number.isFinite(since) && since >= 0 && version === since && Date.now() - began < wait * 1000) {
    await sleep(POLL_MS)
    version = await store.version()
  }

  const status = await statusView(store)
  res.status(200).json({
    ok: true,
    data: { ...status, version },
    meta: {
      generatedAt: new Date().toISOString(),
      // True when this answer is the one the caller was waiting for.
      changed: Number.isFinite(since) && since >= 0 ? version !== since : null,
      waitedMs: Date.now() - began,
    },
  })
}
