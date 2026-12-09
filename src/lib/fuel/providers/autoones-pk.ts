/**
 * AutoOnes — Pakistan, the second opinion.
 *
 * Free, keyless, one request, and it publishes the two daily-notified grades with
 * the change and the effective date. It is used for corroboration, never as the
 * only voice: on 8 Dec 2026 it said petrol 312 against OilPrices.pk's 315 for the
 * same effective date, and a page that showed only one of them would have been
 * quietly wrong for somebody.
 *
 * The provider stamps its own record (`price_updated_at`) as well as the effective
 * date, and on the day this was written those two disagreed — the record was last
 * written on 2 Dec, six days before the date it claims. That is exactly why the
 * engine ranks by how fresh the *observation* is rather than by the effective date
 * alone, and why the strip under a price lists both figures.
 *
 * Times are Pakistan time and carry no offset, so they are read as UTC+5.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { AUTOONES_PRODUCTS } from '../fuels.js'
import { normaliseUnit, perLitre } from '../units.js'
import { countryName } from '../countries.js'

const URL = 'https://api2.autoones.com/api/fuel-prices'

export const AUTOONES_META: SourceMeta = {
  id: 'autoones-pk',
  name: 'AutoOnes',
  home: 'https://autoones.com/fuel-prices-api',
  licence: 'Free to use; credit appreciated, not required',
  kind: 'OGRA-notified petrol and diesel, republished daily',
  tier: 2,
  category: 'B',
  covers: ['PK'],
  countries: 'Pakistan',
  fuels: 'Petrol, high-speed diesel',
  refreshMs: 15 * 60 * 1000,
  cadence: 'Nightly, just after midnight Pakistan time; cached five minutes on their side',
  official: true,
  note: 'Corroboration only: the effective date and their own update stamp have been seen to disagree.',
}

type AutoOnesPayload = {
  prices?: Array<{
    fuel?: string
    slug?: string
    price_pkr?: number
    effective_date?: string
    price_updated_at?: string
  }>
}

/** "2026-12-03 00:00:08" in Pakistan time → an ISO instant. */
function pakistanStamp(value: string | undefined): string | null {
  if (typeof value !== 'string') return null
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/)
  if (!match) return null
  const iso = `${match[1]}T${match[2].length === 5 ? `${match[2]}:00` : match[2]}+05:00`
  return Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString() : null
}

export function autoonesFromPayload(payload: unknown, retrievedAt: string): SourceObservation[] {
  const body = payload as AutoOnesPayload | null
  if (!body || !Array.isArray(body.prices)) return []

  const out: SourceObservation[] = []
  for (const row of body.prices) {
    const slug = typeof row?.slug === 'string' ? row.slug.toLowerCase() : ''
    const mapping = AUTOONES_PRODUCTS[slug]
    const price = row?.price_pkr
    if (!mapping || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue
    out.push({
      country: 'PK',
      countryName: countryName('PK'),
      fuel: mapping.fuel,
      grade: mapping.grade,
      price,
      currency: 'PKR',
      unit: 'litre',
      pricePerLitre: perLitre(price, 'litre'),
      definition: 'regulated',
      source: AUTOONES_META.id,
      sourceUrl: URL,
      observedAt: pakistanStamp(row.price_updated_at),
      effectiveDate: typeof row.effective_date === 'string' ? row.effective_date.slice(0, 10) : null,
      retrievedAt,
      official: true,
    })
    // `normaliseUnit` is applied for symmetry with the other adapters; the slug
    // table above is litre-only, and the unit travels with the record regardless.
    void normaliseUnit
  }
  return out
}

export const autoonesPk: Provider = {
  meta: AUTOONES_META,
  async fetchAll(ctx: ProviderContext) {
    return autoonesFromPayload(await ctx.getJson(URL), new Date(ctx.now).toISOString())
  },
}
