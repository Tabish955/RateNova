/**
 * United States — U.S. Energy Information Administration (EIA), weekly retail series.
 *
 * EIA publishes national survey averages for regular gasoline and on-highway diesel.
 * These are government statistical estimates of pump prices, including taxes—not a
 * regulated price at every pump. They are therefore `national_average`, not `regulated`.
 * The API is free but requires an individually registered API key, kept server-side.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { countryName } from '../countries.js'
import { perLitre } from '../units.js'

const API = 'https://api.eia.gov/v2/seriesid/'
const SOURCE = 'https://www.eia.gov/dnav/pet/pet_pri_gnd_dcus_nus_w.htm'
const SERIES = [
  {
    id: 'PET.EMM_EPMR_PTE_NUS_DPG.W',
    fuel: 'petrol_regular' as const,
    grade: 'Regular gasoline, all formulations, national weekly retail survey',
  },
  {
    id: 'PET.EMD_EPD2D_PTE_NUS_DPG.W',
    fuel: 'diesel' as const,
    grade: 'No. 2 on-highway diesel, national weekly retail survey',
  },
]

export const EIA_US_META: SourceMeta = {
  id: 'eia-us',
  name: 'U.S. Energy Information Administration (EIA)',
  home: SOURCE,
  licence: 'U.S. federal government data; public domain. Attribute the U.S. Energy Information Administration.',
  kind: 'Weekly national retail-price survey, including taxes',
  tier: 1,
  category: 'A',
  covers: ['US'],
  countries: 'United States',
  fuels: 'Regular gasoline, No. 2 on-highway diesel',
  refreshMs: 12 * 60 * 60 * 1000,
  cadence: 'Weekly; EIA publishes the national retail survey on Mondays, generally Monday evening or Tuesday',
  official: true,
  definition: 'national_average',
  note: 'National statistical averages, not a regulated nationwide pump price. Requires a free EIA API key; the key is read only by the server and is never returned by RateNova.',
}

type EiaRow = { period?: unknown; value?: unknown }
type EiaPayload = { response?: { data?: unknown } }

/** Refuse error, empty, malformed, non-positive, or non-finite series data. */
export function latestEiaValue(payload: unknown): { period: string; value: number } | null {
  const rows = (payload as EiaPayload | null)?.response?.data
  if (!Array.isArray(rows)) return null
  let latest: { period: string; value: number } | null = null
  for (const candidate of rows as EiaRow[]) {
    if (typeof candidate?.period !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.period)) continue
    const value = typeof candidate.value === 'number' ? candidate.value : Number(candidate.value)
    if (!Number.isFinite(value) || value <= 0) continue
    if (!latest || candidate.period > latest.period) latest = { period: candidate.period, value }
  }
  return latest
}

export function eiaFromPayloads(
  payloads: unknown[],
  retrievedAt: string,
): SourceObservation[] {
  const out: SourceObservation[] = []
  SERIES.forEach((series, index) => {
    const latest = latestEiaValue(payloads[index])
    if (!latest) return
    const price = latest.value
    out.push({
      country: 'US',
      countryName: countryName('US'),
      fuel: series.fuel,
      grade: series.grade,
      price,
      currency: 'USD',
      unit: 'gallon',
      pricePerLitre: perLitre(price, 'gallon'),
      definition: 'national_average',
      source: EIA_US_META.id,
      sourceUrl: SOURCE,
      observedAt: `${latest.period}T00:00:00.000Z`,
      effectiveDate: latest.period,
      retrievedAt,
      official: true,
    })
  })
  return out
}

function eiaApiKey(): string {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
  return (env?.EIA_API_KEY ?? '').trim()
}

export const eiaUs: Provider = {
  meta: EIA_US_META,
  requiresEnv: 'EIA_API_KEY',
  async fetchAll(ctx: ProviderContext): Promise<SourceObservation[]> {
    const key = eiaApiKey()
    if (!key) throw new Error('EIA_API_KEY is not configured')
    const retrievedAt = new Date(ctx.now).toISOString()
    // EIA requires the key as a query parameter. This URL is created and used only in
    // this server-side adapter; it is never copied into observations or error messages.
    const payloads = await Promise.all(
      SERIES.map(({ id }) => {
        const url = new URL(encodeURIComponent(id), API)
        url.searchParams.set('api_key', key)
        return ctx.getJson(url.toString())
      }),
    )
    const rows = eiaFromPayloads(payloads, retrievedAt)
    if (!rows.length) throw new Error('EIA returned no valid national retail observations')
    return rows
  },
}
