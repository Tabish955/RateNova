/**
 * OpenVan.camp — the international aggregator.
 *
 * Chosen because it is the only worldwide source found with all four properties we
 * need at once: no key, an explicit licence that permits republication (CC BY 4.0),
 * national figures rather than station-level ones, and a per-grade unit and currency
 * with every price instead of one guessed for the whole country.
 *
 * It is a tier-3 source and is labelled as one. Its prices are retail prices that
 * mix official bulletins and station medians, so they are stored as
 * `market_reported` and never compared against a government's regulated maximum —
 * those are different quantities even when they are the same fuel on the same day.
 *
 * The payload is large (170+ countries, twelve grades each), so it is fetched
 * whole every six hours as documented, and a single country can be asked for by
 * code when only that country needs refreshing.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { OPENVAN_GRADES, preferGrade } from '../fuels.js'
import { normaliseUnit, perLitre } from '../units.js'
import { countryName } from '../countries.js'

const BASE = 'https://openvan.camp/api/fuel/prices'

export const OPENVAN_META: SourceMeta = {
  id: 'openvan',
  name: 'OpenVan.camp',
  home: 'https://openvan.camp',
  licence: 'CC BY 4.0',
  kind: 'Worldwide retail prices built from official bulletins and station data',
  tier: 3,
  category: 'E',
  covers: 'world',
  countries: '170+ countries',
  fuels: 'Petrol, premium, super, diesel, premium diesel, LPG, CNG, E85, kerosene',
  refreshMs: 6 * 60 * 60 * 1000,
  cadence: 'Refreshed continuously server-side; they ask for no more than one request every 10 minutes and a 6 hour cache',
  official: false,
  note: 'An aggregator: it names its own sources per country, which we keep in the record.',
}

type OpenVanCountry = {
  country_code?: string
  country_name?: string
  currency?: string
  local_currency?: string
  unit?: string
  units?: Record<string, string>
  currencies?: Record<string, string>
  prices?: Record<string, number | null>
  fetched_at?: string
  sources?: string[]
  sources_count?: number
  is_excluded?: boolean
}

function toObservations(payload: unknown, retrievedAt: string): SourceObservation[] {
  const data = (payload as { data?: Record<string, OpenVanCountry> } | null)?.data
  if (!data || typeof data !== 'object') return []

  const out: SourceObservation[] = []
  for (const [code, country] of Object.entries(data)) {
    if (!country || typeof country !== 'object') continue
    const countryCode = (country.country_code || code).toUpperCase()
    if (!/^[A-Z]{2}$/.test(countryCode)) continue

    // One fuel can arrive under two keys (a general one and a specific one). Keep
    // the more specific claim, never both.
    const chosen = new Map<string, { rank: number; value: number; key: string }>()
    for (const [key, value] of Object.entries(country.prices ?? {})) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue
      const mapping = OPENVAN_GRADES[key]
      if (!mapping) continue
      const existing = chosen.get(mapping.fuel)
      const candidate = { rank: mapping.rank, value, key }
      if (!existing || preferGrade(candidate, existing)) chosen.set(mapping.fuel, candidate)
    }

    for (const entry of chosen.values()) {
      const mapping = OPENVAN_GRADES[entry.key]
      const unit = country.units?.[entry.key] ?? country.unit ?? 'liter'
      const currency = country.currencies?.[entry.key] ?? country.local_currency ?? country.currency ?? ''
      if (!currency) continue
      out.push({
        country: countryCode,
        countryName: country.country_name || countryName(countryCode),
        fuel: mapping.fuel,
        grade: entry.key,
        price: entry.value,
        currency: currency.toUpperCase(),
        unit: normaliseUnit(unit),
        pricePerLitre: perLitre(entry.value, unit),
        definition: 'market_reported',
        source: OPENVAN_META.id,
        sourceUrl: `${BASE}?country=${countryCode}`,
        observedAt: country.fetched_at ?? null,
        // The provider publishes no effective date; the observation time is the
        // only honest date it gives us.
        effectiveDate: null,
        retrievedAt,
        official: false,
      })
    }
  }
  return out
}

export const openvan: Provider = {
  meta: OPENVAN_META,
  async fetchAll(ctx: ProviderContext) {
    const retrievedAt = new Date(ctx.now).toISOString()
    const payload = await ctx.getJson(`${BASE}?source=ratenova.vercel.app`)
    return toObservations(payload, retrievedAt)
  },
  async fetchCountry(code: string, ctx: ProviderContext) {
    const upper = code.toUpperCase()
    const payload = await ctx.getJson(`${BASE}?country=${upper}&source=ratenova.vercel.app`)
    return toObservations(payload, new Date(ctx.now).toISOString()).filter((row) => row.country === upper)
  },
}

/** Exported for the fixture tests: the same translation, without the network. */
export const openvanFromPayload = toObservations
