// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/history/PK?fuel=diesel&limit=60
 *
 * The price history, newest first, one entry per time the price actually changed.
 * A price re-read every fifteen minutes and never changing writes nothing here,
 * which is what keeps a chart honest and the table small.
 */

import { openJson, guard, pathCode, readQuery, firstValue, readStore } from '../_shared.js'
import { historyFor } from '../../../../src/lib/fuel/query.js'
import { isFuelKey, fuelName } from '../../../../src/lib/fuel/fuels.js'
import { countryName } from '../../../../src/lib/fuel/countries.js'

export default async function handler(req, res) {
  openJson(res, 'history')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  const code = pathCode(req)
  if (!/^[A-Z]{2}$/.test(code)) {
    res.status(400).json({ ok: false, error: 'Use an ISO 3166-1 alpha-2 code, like /history/PK.' })
    return
  }

  const query = readQuery(req)
  const fuel = firstValue(query.fuel).toLowerCase()
  if (fuel && !isFuelKey(fuel)) {
    res.status(400).json({ ok: false, error: `Unknown fuel type "${fuel}".` })
    return
  }

  const limit = Number(firstValue(query.limit) || 60)
  const rows = await historyFor(readStore(), code, fuel || undefined, Number.isFinite(limit) ? limit : 60)

  if (!rows.length) {
    res.status(404).json({
      ok: false,
      error: `No history stored for ${code}${fuel ? ` ${fuel}` : ''} yet.`,
      meta: { country: code, fuel: fuel || null, generatedAt: new Date().toISOString() },
    })
    return
  }

  res.status(200).json({
    ok: true,
    data: {
      country: code,
      countryName: countryName(code),
      fuel: fuel || null,
      fuelName: fuel ? fuelName(fuel) : null,
      points: rows,
    },
    meta: { total: rows.length, generatedAt: new Date().toISOString() },
  })
}
