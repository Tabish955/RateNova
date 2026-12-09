// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/types
 *
 * The fuel catalogue and the providers behind it, with the licence each one is
 * published under. A caller should be able to attribute what it quotes without
 * reading this repository.
 */

import { openJson, guard, readQuery, firstValue } from './_shared.js'
import { fuelTypes } from '../../../src/lib/fuel/query.js'
import { PROVIDER_META } from '../../../src/lib/fuel/providers/index.js'
import { coverage, merge } from '../../../src/lib/fuel/registry.js'
import { readStore } from './_shared.js'

export default async function handler(req, res) {
  openJson(res, 'catalogue')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  // `?registry=1` adds the source registry: every source we know about, including the
  // ones we only documented and the ones a key blocks. It is opt-in because it costs a
  // second read and most callers only want the catalogue.
  const withRegistry = ['1', 'true', 'yes'].includes(String(firstValue(readQuery(req).registry)).toLowerCase())
  let registry = null
  if (withRegistry) {
    let rows = []
    try {
      rows = await readStore().sources()
    } catch {
      rows = []
    }
    const merged = merge(rows)
    registry = { sources: merged, coverage: coverage(merged) }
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
        category: meta.category,
        covers: meta.covers,
        official: meta.official,
        definition: meta.definition ?? (meta.official ? 'regulated' : 'market_reported'),
        countries: meta.countries,
        fuels: meta.fuels,
        cadence: meta.cadence,
        note: meta.note ?? null,
      })),
      attribution: PROVIDER_META.map((meta) => `${meta.name} — ${meta.licence} — ${meta.home}`),
      ...(registry ? { registry } : {}),
      categories: {
        A: 'A government or regulator publishes the price or the national dataset itself.',
        B: 'A government publishes the figure; an outside party collects the observations, or transcribes the notice.',
        C: 'An authorised reporting system publishes station-level data; any national figure is calculated and documented.',
        D: 'An independent source, kept to corroborate an official one.',
        E: 'One private aggregator, with nothing independent to check it against.',
      },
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
