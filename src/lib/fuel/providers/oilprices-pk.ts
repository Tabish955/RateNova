/**
 * OilPrices.pk — Pakistan, from the notifications themselves.
 *
 * The regulator publishes a PDF a day and nothing machine-readable, so this
 * independent project parses those PDFs and republishes the four notified products
 * under CC BY 4.0, with the OGRA document id on every history row. The figures are
 * therefore the government's own notified maximum ex-depot prices, not a survey and
 * not an estimate, which is what earns tier 1 and the "Officially verified" label.
 *
 * The transcription is the only weak link, so the row keeps the document id and the
 * page links to the source: anyone who doubts the number can open the notification
 * and read it. AutoOnes, which republishes the same notices with no document id, is
 * deliberately one tier below it and can never displace it.
 *
 * Verified live on 8 Dec 2026: petrol 315, HSD 341, SKO 260, LPG 294.08 per kg for
 * effective date 2026-12-08, which matches the OGRA notification as reported.
 * No key, no registration, no rate limit; the endpoint is cached for ten minutes
 * on their side, so asking more often than that is pointless as well as rude.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { OILPRICES_PRODUCTS } from '../fuels.js'
import { normaliseUnit, perLitre } from '../units.js'
import { countryName } from '../countries.js'

const URL = 'https://oilprices.pk/api/latest'
const HISTORY_URL = 'https://oilprices.pk/api/price-history'

export const OILPRICES_META: SourceMeta = {
  id: 'oilprices-pk',
  name: 'OilPrices.pk',
  home: 'https://oilprices.pk/fuel-price-api-pakistan',
  licence: 'CC BY 4.0',
  kind: "OGRA's notified maximum ex-depot prices, transcribed from the notification PDFs",
  tier: 1,
  category: 'B',
  covers: ['PK'],
  countries: 'Pakistan',
  fuels: 'Motor spirit (petrol), high-speed diesel, kerosene, LPG',
  refreshMs: 15 * 60 * 1000,
  cadence: 'Within minutes of each OGRA notification; OGRA notifies about midnight, near-daily since July 2026',
  official: true,
  note: 'The notified price is a maximum ex-depot price; pumps far from a depot may add freight.',
}

type OilPricesPayload = {
  effectiveDate?: string
  products?: Array<{ product?: string; pricePkr?: number; unit?: string }>
}

export function oilpricesFromPayload(payload: unknown, retrievedAt: string): SourceObservation[] {
  const body = payload as OilPricesPayload | null
  if (!body || !Array.isArray(body.products)) return []
  const effectiveDate = typeof body.effectiveDate === 'string' ? body.effectiveDate.slice(0, 10) : null

  const out: SourceObservation[] = []
  for (const product of body.products) {
    const name = typeof product?.product === 'string' ? product.product : ''
    const price = product?.pricePkr
    if (!name || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue
    const mapping = OILPRICES_PRODUCTS.find((entry) => entry.match.test(name))
    if (!mapping) continue // An unrecognised product is skipped, never guessed at.
    const unit = normaliseUnit(typeof product.unit === 'string' ? product.unit : 'litre')
    out.push({
      country: 'PK',
      countryName: countryName('PK'),
      fuel: mapping.fuel,
      grade: mapping.grade,
      price,
      currency: 'PKR',
      unit,
      pricePerLitre: perLitre(price, unit),
      definition: 'regulated',
      source: OILPRICES_META.id,
      sourceUrl: URL,
      // The endpoint carries no observation stamp, only the effective date: the
      // notification was signed before it took effect, and we read it after.
      observedAt: null,
      effectiveDate,
      retrievedAt,
      official: true,
    })
  }
  return out
}

type HistoryPayload = Array<{
  effectiveDate?: string
  product?: string
  pricePkr?: number
  unit?: string
}>

/**
 * The archive, as a series of notified prices.
 *
 * The endpoint carries every notification back to 2015, one row per product per
 * effective date, with the OGRA document id. Two rules make it drawable rather than
 * noisy: only the requested window is kept, and a notification that repeated the
 * previous price is folded into the one before it, because a chart of daily
 * confirmations would be a flat line with ninety dots on it. The date kept is the
 * first day the price was in force, which is what "took effect" has always meant here.
 */
export function oilpricesHistoryFromPayload(
  payload: unknown,
  options: { days: number; now: number },
): SourceObservation[] {
  if (!Array.isArray(payload)) return []
  const cutoff = new Date(options.now - options.days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const retrievedAt = new Date(options.now).toISOString()

  const byFuel = new Map<string, Array<{ date: string; price: number; unit: string; grade: string }>>()
  for (const entry of payload as HistoryPayload) {
    const date = typeof entry?.effectiveDate === 'string' ? entry.effectiveDate.slice(0, 10) : ''
    if (!date || date < cutoff) continue
    const name = typeof entry?.product === 'string' ? entry.product : ''
    const price = entry?.pricePkr
    if (!name || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) continue
    const mapping = OILPRICES_PRODUCTS.find((product) => product.match.test(name))
    if (!mapping) continue
    const unit = normaliseUnit(typeof entry.unit === 'string' ? entry.unit : 'litre')
    const bucket = byFuel.get(mapping.fuel)
    const point = { date, price, unit, grade: mapping.grade }
    if (bucket) bucket.push(point)
    else byFuel.set(mapping.fuel, [point])
  }

  const out: SourceObservation[] = []
  for (const [fuel, points] of byFuel) {
    const ordered = [...points].sort((a, b) => a.date.localeCompare(b.date))
    let previous: number | null = null
    for (const point of ordered) {
      if (previous !== null && previous === point.price) continue
      previous = point.price
      out.push({
        country: 'PK',
        countryName: countryName('PK'),
        fuel: fuel as SourceObservation['fuel'],
        grade: point.grade,
        price: point.price,
        currency: 'PKR',
        unit: point.unit,
        pricePerLitre: perLitre(point.price, point.unit),
        definition: 'regulated',
        source: OILPRICES_META.id,
        sourceUrl: HISTORY_URL,
        observedAt: null,
        effectiveDate: point.date,
        retrievedAt,
        official: true,
      })
    }
  }
  return out
}

export const oilpricesPk: Provider = {
  meta: OILPRICES_META,
  historyCountry: 'PK',
  async fetchAll(ctx: ProviderContext) {
    return oilpricesFromPayload(await ctx.getJson(URL), new Date(ctx.now).toISOString())
  },
  async fetchHistory(ctx: ProviderContext, options: { days: number }) {
    return oilpricesHistoryFromPayload(await ctx.getJson(HISTORY_URL), { days: options.days, now: ctx.now })
  },
}
