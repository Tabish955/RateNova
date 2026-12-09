// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * POST /api/v1/fuel-prices/sync — the scheduler's way in.
 *
 * Protected by `FUEL_SYNC_TOKEN`, accepted only as an Authorization Bearer header
 * on POST. With no token configured the endpoint refuses to run at all (503) rather
 * than falling open: an unprotected endpoint that spends other people's rate limits
 * is worse than an unconfigured one. Credentials are never accepted in URLs, where
 * they can escape into request logs, browser history, or referrer data.
 *
 * Called by whichever clock is deployed: the Cloudflare Worker in `ops/fuel-cron` every
 * fifteen minutes, or the GitHub Action in `.github/workflows/fuel-sync.yml` every two
 * hours. One of them is enough. Both are free; neither needs a card.
 *
 *   curl -X POST -H "Authorization: Bearer $FUEL_SYNC_TOKEN" \
 *        https://ratenova.vercel.app/api/v1/fuel-prices/sync
 *
 * Optional: `?country=PK` for one country, `?only=openvan` for one provider.
 */

import { createHash, timingSafeEqual } from 'node:crypto'
import { openJson, readQuery, firstValue, readStore } from './_shared.js'
import { runSync } from '../../../src/lib/fuel/sync.js'
import { enabledProviders } from '../../../src/lib/fuel/providers/index.js'
import { statusView } from '../../../src/lib/fuel/query.js'

const header = (req, name) => {
  const value = req?.headers?.[name]
  return Array.isArray(value) ? value[0] : value || ''
}

function digest(value) {
  return createHash('sha256').update(String(value), 'utf8').digest()
}

function authorised(req) {
  const expected = String(process.env.FUEL_SYNC_TOKEN || '').trim()
  if (!expected) {
    return { ok: false, status: 503, error: 'FUEL_SYNC_TOKEN is not configured on this deployment, so the sync endpoint is closed.' }
  }
  const match = /^Bearer\s+(\S+)$/i.exec(String(header(req, 'authorization')).trim())
  const supplied = match?.[1]
  if (!supplied) return { ok: false, status: 401, error: 'Missing bearer token.' }
  const suppliedDigest = digest(supplied)
  const expectedDigest = digest(expected)
  return timingSafeEqual(suppliedDigest, expectedDigest)
    ? { ok: true }
    : { ok: false, status: 401, error: 'That token is not the one this deployment expects.' }
}

export default async function handler(req, res) {
  openJson(res)
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Use POST.' })
    return
  }

  const auth = authorised(req)
  if (!auth.ok) {
    res.status(auth.status).json({ ok: false, error: auth.error })
    return
  }

  const query = readQuery(req)
  const country = firstValue(query.country).toUpperCase()
  const only = firstValue(query.only)
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)

  if (country && !/^[A-Z]{2}$/.test(country)) {
    res.status(400).json({ ok: false, error: 'country must be an ISO 3166-1 alpha-2 code.' })
    return
  }
  if (only.length) {
    const known = new Set(enabledProviders().map((provider) => provider.meta.id))
    const unknown = only.filter((id) => !known.has(id))
    if (unknown.length) {
      res.status(400).json({ ok: false, error: `Unknown or disabled provider: ${unknown.join(', ')}.` })
      return
    }
  }

  const store = readStore()
  const began = Date.now()
  const outcome = await runSync({
    store,
    force: firstValue(query.force) !== '0',
    country: country || undefined,
    only: only.length ? only : undefined,
  })

  res.status(200).json({
    ok: true,
    data: {
      ran: outcome.ran,
      reason: outcome.reason ?? null,
      providers: outcome.runs,
      inserted: outcome.changed,
      unchanged: outcome.unchanged,
      ms: Date.now() - began,
      status: await statusView(store).catch(() => null),
    },
    meta: { generatedAt: new Date().toISOString(), store: store.describe() },
  })
}
