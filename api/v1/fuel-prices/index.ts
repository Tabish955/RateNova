// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices
 *
 * Every published national fuel price, already resolved against the evidence behind
 * it. Filters are additive: country, fuel, status, availability and a text query
 * that matches a country name or its ISO code.
 *
 *   ?country=PK  ?fuel=diesel  ?status=disputed  ?availability=verified  ?q=pak  ?limit=50
 *
 * Answering from the store is the first thing this does; the upstream providers are
 * only asked when one of them is due, and only for a few seconds (see `_shared`).
 */

import { LIST_GRACE_MS, openJson, guard, readQuery, firstValue, readStore, withFreshData } from './_shared.js'
import { listPrices } from '../../../src/lib/fuel/query.js'
import { isFuelKey } from '../../../src/lib/fuel/fuels.js'
import { countryName } from '../../../src/lib/fuel/countries.js'

const STATUSES = ['official', 'corroborated', 'single', 'disputed', 'stale', 'unavailable']

export default async function handler(req, res) {
  openJson(res, 'list')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  const query = readQuery(req)
  const country = firstValue(query.country).toUpperCase()
  const fuel = firstValue(query.fuel).toLowerCase()
  const status = firstValue(query.status).toLowerCase()
  const availability = firstValue(query.availability).toLowerCase()
  const search = firstValue(query.q)
  const limit = Number(firstValue(query.limit) || 500)

  if (country && !/^[A-Z]{2}$/.test(country)) {
    res.status(400).json({ ok: false, error: 'country must be an ISO 3166-1 alpha-2 code, like PK.' })
    return
  }
  if (fuel && !isFuelKey(fuel)) {
    res.status(400).json({ ok: false, error: `Unknown fuel type "${fuel}". See /api/v1/fuel-prices/types.` })
    return
  }
  if (status && !STATUSES.includes(status)) {
    res.status(400).json({ ok: false, error: `status must be one of ${STATUSES.join(', ')}.` })
    return
  }

  const began = Date.now()
  const store = readStore()
  const freshness = await withFreshData(store, { country, grace: LIST_GRACE_MS })
  const { records, total } = await listPrices(store, {
    country,
    fuel,
    status,
    query: search,
    availability: availability === 'verified' ? 'verified' : 'all',
    limit,
  })

  res.status(200).json({
    ok: true,
    data: records.map((record) => ({
      country: record.country,
      countryName: record.countryName || countryName(record.country),
      fuel: record.fuel,
      fuelName: record.fuelName,
      grade: record.grade,
      price: record.price,
      currency: record.currency,
      unit: record.unit,
      pricePerLitre: record.pricePerLitre,
      priceUsd: record.priceUsd,
      definition: record.definition,
      status: record.status,
      confidence: record.confidence,
      effectiveDate: record.effectiveDate,
      observedAt: record.observedAt,
      verifiedAt: record.verifiedAt,
      source: { id: record.source.id, name: record.source.name, home: record.source.home, licence: record.source.licence },
      sourceUrl: record.sourceUrl,
      evidence: record.evidence,
      spread: record.spread,
      disputed: record.disputed,
    })),
    meta: {
      total,
      returned: records.length,
      filters: { country: country || null, fuel: fuel || null, status: status || null, q: search || null },
      generatedAt: new Date().toISOString(),
      store: store.describe(),
      persistent: store.persistent,
      tookMs: Date.now() - began,
      freshness,
    },
  })
}
