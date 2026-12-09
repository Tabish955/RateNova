/**
 * France — Ministry of Economy's official live station-price dataset.
 *
 * The source is station-level, not a national regulated price. The API performs an
 * arithmetic mean over stations with a current reported price for each fuel; no
 * historical or national-average claim is made. The raw station data and timestamps
 * remain available at the source URL.
 */
import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { countryName } from '../countries.js'

const API = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records'
const SOURCE = 'https://data.economie.gouv.fr/explore/assets/prix-des-carburants-en-france-flux-instantane-v2/'

export const FRANCE_PRIX_META: SourceMeta = {
  id: 'france-prix-carburants',
  name: 'French Ministry of Economy — fuel prices',
  home: SOURCE,
  licence: 'Licence Ouverte / Open Licence (Etalab)',
  kind: 'Live station-reported retail prices; the adapter reports an arithmetic mean of stations with a current price for each fuel',
  tier: 1,
  category: 'A',
  covers: ['FR'],
  countries: 'France',
  fuels: 'Diesel, SP95, E10, SP98, E85, LPG',
  refreshMs: 6 * 60 * 60 * 1000,
  cadence: 'Live station updates; source dataset is refreshed as stations report changes',
  official: true,
  definition: 'market_reported',
  note: 'The Ministry dataset contains individual station prices. This adapter publishes a simple unweighted mean across stations currently reporting each fuel; it is not a government-set price and is not weighted by sales or population. Station-level fields and update timestamps are on the source dataset.',
}

type AggregatePayload = { results?: Array<Record<string, unknown>> }
type FuelColumn = { price: string; updated: string; priceAlias: string; updatedAlias: string; fuel: SourceObservation['fuel']; grade: string }
const COLUMNS: FuelColumn[] = [
  { price: 'gazole_prix', updated: 'gazole_maj', priceAlias: 'gazole_avg', updatedAlias: 'gazole_updated', fuel: 'diesel', grade: 'Gazole, mean of reporting stations' },
  { price: 'sp95_prix', updated: 'sp95_maj', priceAlias: 'sp95_avg', updatedAlias: 'sp95_updated', fuel: 'petrol_regular', grade: 'SP95, mean of reporting stations' },
  { price: 'e10_prix', updated: 'e10_maj', priceAlias: 'e10_avg', updatedAlias: 'e10_updated', fuel: 'petrol_regular', grade: 'E10, mean of reporting stations' },
  { price: 'sp98_prix', updated: 'sp98_maj', priceAlias: 'sp98_avg', updatedAlias: 'sp98_updated', fuel: 'petrol_premium', grade: 'SP98, mean of reporting stations' },
  { price: 'e85_prix', updated: 'e85_maj', priceAlias: 'e85_avg', updatedAlias: 'e85_updated', fuel: 'e85', grade: 'E85, mean of reporting stations' },
  { price: 'gplc_prix', updated: 'gplc_maj', priceAlias: 'gplc_avg', updatedAlias: 'gplc_updated', fuel: 'lpg', grade: 'GPLc, mean of reporting stations' },
]

function positive(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(number) && number > 0 ? number : null
}
function timestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null
  return new Date(value).toISOString()
}

export function franceFromPayload(payload: unknown, retrievedAt: string): SourceObservation[] {
  const rows = (payload as AggregatePayload | null)?.results
  if (!Array.isArray(rows) || !rows.length || !rows[0] || typeof rows[0] !== 'object') return []
  const row = rows[0]
  const out: SourceObservation[] = []
  for (const column of COLUMNS) {
    const price = positive(row[column.priceAlias])
    if (price === null) continue
    const observedAt = timestamp(row[column.updatedAlias])
    out.push({
      country: 'FR', countryName: countryName('FR'), fuel: column.fuel, grade: column.grade,
      price, currency: 'EUR', unit: 'litre', pricePerLitre: price,
      definition: 'market_reported', source: FRANCE_PRIX_META.id, sourceUrl: SOURCE,
      observedAt, effectiveDate: observedAt?.slice(0, 10) ?? null, retrievedAt, official: true,
    })
  }
  return out
}

function aggregateUrl(): string {
  const select = COLUMNS.flatMap(({ price, updated, priceAlias, updatedAlias }) => [`avg(${price}) as ${priceAlias}`, `max(${updated}) as ${updatedAlias}`]).join(',')
  const url = new URL(API)
  url.searchParams.set('select', select)
  url.searchParams.set('limit', '1')
  return url.toString()
}

export const francePrixCarburants: Provider = {
  meta: FRANCE_PRIX_META,
  async fetchAll(ctx: ProviderContext): Promise<SourceObservation[]> {
    const result = franceFromPayload(await ctx.getJson(aggregateUrl()), new Date(ctx.now).toISOString())
    if (!result.length) throw new Error('French fuel dataset returned no valid station-price averages')
    return result
  },
}
