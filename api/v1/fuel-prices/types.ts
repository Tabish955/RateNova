// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/types
 *
 * The fuel catalogue and the providers behind it, with the licence each one is
 * published under. A caller should be able to attribute what it quotes without
 * reading this repository.
 */

import { openJson, guard } from './_shared.js'
import { fuelTypes } from '../../../src/lib/fuel/query.js'
import { PROVIDER_META } from '../../../src/lib/fuel/providers/index.js'

export default async function handler(req, res) {
  openJson(res, 'catalogue')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  res.status(200).json({
    ok: true,
    data: {
      fuels: fuelTypes(),
      providers: PROVIDER_META.map((meta) => ({
        id: meta.id,
        name: meta.name,
        home: meta.home,
        licence: meta.licence,
        kind: meta.kind,
        tier: meta.tier,
        countries: meta.countries,
        fuels: meta.fuels,
        cadence: meta.cadence,
        note: meta.note ?? null,
      })),
      attribution: PROVIDER_META.map((meta) => `${meta.name} — ${meta.licence} — ${meta.home}`),
      definitions: {
        regulated: 'A price set or notified by a government: the same figure nationwide.',
        national_average: 'A national average of what stations charge, computed by a statistical body.',
        market_reported: 'A retail price reported by an aggregator from official bulletins and station data.',
      },
      statuses: {
        official: 'Published by a government or a source transcribing a government notification.',
        corroborated: 'Two independent sources agree within tolerance.',
        single: 'One source only: nothing to compare it with yet.',
        disputed: 'Sources disagree beyond tolerance; both figures are shown.',
        stale: 'The newest evidence is older than three weeks.',
        unavailable: 'Monitored, but nothing usable has been published.',
      },
    },
    meta: { generatedAt: new Date().toISOString() },
  })
}
