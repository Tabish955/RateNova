// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/country/PK
 *
 * Every fuel published for one country, with the change against the previous
 * published price, the history behind it, and the sources that were consulted.
 * A country with nothing published is a 404 with a plain reason, not an empty list
 * dressed up as coverage.
 */

import { openJson, guard, pathCode, readStore, withFreshData } from '../_shared.js'
import { countryView } from '../../../../src/lib/fuel/query.js'
import { exchangeSnapshot } from '../../../../src/lib/fuel/sync.js'

/** Null when no rate file has been read in this instance, rather than a half-empty block. */
function exchangeFor(prices) {
  if (!prices.length) return null
  const snapshot = exchangeSnapshot()
  if (!snapshot?.date) return null
  return { base: 'USD', date: snapshot.date, fetchedAt: snapshot.fetchedAt }
}

export default async function handler(req, res) {
  openJson(res, 'list')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  const code = pathCode(req)
  if (!/^[A-Z]{2}$/.test(code)) {
    res.status(400).json({ ok: false, error: 'Use an ISO 3166-1 alpha-2 code, like /country/PK.' })
    return
  }

  const store = readStore()
  const freshness = await withFreshData(store, { country: code })
  const view = await countryView(store, code)

  if (!view.prices.length) {
    res.status(404).json({
      ok: false,
      error: `No verified national fuel price is published for ${code} yet.`,
      meta: { country: code, generatedAt: new Date().toISOString(), freshness },
    })
    return
  }

  res.status(200).json({
    ok: true,
    data: {
      country: view.country,
      countryName: view.name,
      prices: view.prices.map((entry) => ({
        fuel: entry.fuel,
        fuelName: entry.fuelName,
        grade: entry.grade,
        price: entry.price,
        currency: entry.currency,
        unit: entry.unit,
        pricePerLitre: entry.pricePerLitre,
        priceUsd: entry.priceUsd,
        definition: entry.definition,
        status: entry.status,
        confidence: entry.confidence,
        effectiveDate: entry.effectiveDate,
        observedAt: entry.observedAt,
        verifiedAt: entry.verifiedAt,
        source: {
          id: entry.source.id,
          name: entry.source.name,
          home: entry.source.home,
          licence: entry.source.licence,
          tier: entry.source.tier,
        },
        sourceUrl: entry.sourceUrl,
        previous: entry.previous,
        evidence: entry.evidence,
        disputed: entry.disputed,
        history: entry.history,
      })),
      sources: view.sources.map((meta) => ({
        id: meta.id,
        name: meta.name,
        home: meta.home,
        licence: meta.licence,
        tier: meta.tier,
      })),
      // The rate file behind the dollar column, with its own date. It comes from the
      // sync engine's cache rather than from a price row, because a row carries the
      // rate it was converted with and this block describes the file as a whole.
      exchange: exchangeFor(view.prices),
    },
    meta: {
      generatedAt: new Date().toISOString(),
      store: store.describe(),
      persistent: store.persistent,
      freshness,
    },
  })
}
