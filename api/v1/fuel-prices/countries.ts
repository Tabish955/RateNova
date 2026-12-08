// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/countries
 *
 * One row per country that has at least one published price, with the strongest
 * status it holds and the number of fuels it covers. A country is never listed with
 * no prices: absence is honest, an empty row pretending to be coverage is not.
 */

import { LIST_GRACE_MS, openJson, guard, readQuery, firstValue, readStore, withFreshData } from './_shared.js'
import { countrySummaries } from '../../../src/lib/fuel/query.js'
import { matchesQuery } from '../../../src/lib/fuel/countries.js'

export default async function handler(req, res) {
  openJson(res, 'list')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  const began = Date.now()
  const store = readStore()
  // A list is a page, not a refresh: it answers from the store and lets the sweep run on.
  const freshness = await withFreshData(store, { grace: LIST_GRACE_MS })
  const summaries = await countrySummaries(store)
  const search = firstValue(readQuery(req).q)
  const rows = search ? summaries.filter((row) => matchesQuery(row.code, row.name, search)) : summaries

  res.status(200).json({
    ok: true,
    data: rows,
    meta: {
      total: rows.length,
      generatedAt: new Date().toISOString(),
      store: store.describe(),
      // How long the function itself took, so a slow route can be seen rather than
      // guessed at from a browser's network panel.
      tookMs: Date.now() - began,
      freshness,
    },
  })
}
