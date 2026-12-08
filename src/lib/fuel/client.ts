/**
 * The browser's side of the fuel feature.
 *
 * It talks only to our own `/api/v1/fuel-prices`, never to a provider: a provider's
 * key or rate limit belongs to the server, and a page that called OpenVan.camp
 * directly would both leak the attribution marker and put a third party in the
 * visitor's network log.
 *
 * The four formatters here exist because a fuel price is not a currency rate. A
 * rate is a small dimensionless number; a fuel price is money in a currency most
 * readers do not hold, often with three decimals when it is per kilogram. So the
 * local figure keeps its currency code rather than a symbol that may not exist in
 * the reader's font, and the unit is always spelled out beside it.
 */

import type { FuelStatus, PriceDefinition, VerificationStatus } from './types.js'
import { unitLabel, unitSuffix } from './units.js'

export type FuelRow = {
  country: string
  countryName: string
  fuel: string
  fuelName: string
  grade: string
  price: number
  currency: string
  unit: string
  pricePerLitre: number | null
  priceUsd: number | null
  definition: PriceDefinition
  status: VerificationStatus
  confidence: number
  effectiveDate: string | null
  observedAt: string | null
  verifiedAt: string
  /** `/countries` returns only the id and name; `/fuel-prices` returns the meta. */
  source: { id: string; name: string; home?: string; licence?: string; tier?: number } | string
  sourceUrl: string
  evidence?: Array<{
    source: string
    price: number
    currency: string
    unit: string
    effectiveDate?: string | null
    observedAt?: string | null
    official: boolean
  }>
  spread?: number | null
  disputed?: boolean
}

export type HistoryPoint = {
  date: string
  price: number
  unit: string
  currency: string
}

export type CountryFuel = FuelRow & {
  previous: { price: number; effectiveDate: string | null; changePct: number } | null
  history: HistoryPoint[]
}

export type HeadlinePrice = {
  fuel: string
  fuelName: string
  price: number
  currency: string
  unit: string
  priceUsd: number | null
  status: VerificationStatus
  effectiveDate: string | null
}

/**
 * One country, not one fuel.
 *
 * The list is grouped by country because that is how a visitor shops for this: they
 * know where they are going, not which grade they want first. `headline` carries up
 * to four prices so a row can say what a country charges without a second request,
 * and the country page carries the rest.
 */
export type CountryRow = {
  code: string
  name: string
  fuels: number
  best: VerificationStatus
  lastVerifiedAt: string
  headline: HeadlinePrice[]
  fuelKeys: string[]
  currencies: string[]
  disputed: number
}

export type CountryPayload = {
  country: string
  countryName: string
  prices: CountryFuel[]
  sources: Array<{ id: string; name: string; home: string; licence: string; tier: number }>
  exchange: { base: string; date: string | null; fetchedAt: string | null } | null
}

type Envelope<T> = { ok: boolean; data: T; error?: string; meta?: Record<string, unknown> }

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, headers: { Accept: 'application/json' } })
  const body = (await response.json().catch(() => null)) as Envelope<T> | null
  if (!response.ok || !body?.ok) {
    throw new Error(body?.error ?? `The price service answered ${response.status}.`)
  }
  return body.data
}

export type FuelFilters = {
  country?: string
  fuel?: string
  status?: string
  query?: string
  availability?: 'all' | 'verified'
}

export function fetchPrices(filters: FuelFilters = {}, signal?: AbortSignal) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== 'all') params.set(key === 'query' ? 'q' : key, String(value))
  }
  const query = params.toString()
  return getJson<FuelRow[]>(`/api/v1/fuel-prices${query ? `?${query}` : ''}`, signal)
}

/** Every country with at least one published price, already grouped. */
export function fetchCountries(signal?: AbortSignal) {
  return getJson<CountryRow[]>('/api/v1/fuel-prices/countries', signal)
}

export function fetchCountry(code: string, signal?: AbortSignal) {
  return getJson<CountryPayload>(`/api/v1/fuel-prices/country/${code.toUpperCase()}`, signal)
}

export type StatusPayload = FuelStatus & { version: number }

/**
 * The live channel: hold the request for a few seconds and answer when the stored
 * version moves. It is a long poll rather than a socket because the data changes a
 * few times a day, and a socket open all day to catch three updates is a socket
 * held open for nothing.
 */
export function fetchStatus(options: { since?: number; wait?: number } = {}, signal?: AbortSignal) {
  const params = new URLSearchParams()
  if (typeof options.since === 'number' && options.since >= 0) params.set('since', String(options.since))
  if (options.wait) params.set('wait', String(options.wait))
  const query = params.toString()
  return getJson<StatusPayload>(`/api/v1/fuel-prices/status${query ? `?${query}` : ''}`, signal)
}

/** Money in the price's own currency, with the code spelled out. */
export function localPrice(price: number, currency: string): string {
  const digits = price >= 100 ? 2 : price >= 10 ? 2 : 3
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    }).format(price)
  } catch {
    // Some providers use a code Intl has never heard of; show the number and the code
    // rather than a wrong symbol.
    return `${price.toFixed(digits)} ${currency}`
  }
}

/** The USD equivalent, or an explicit dash when there is no trustworthy rate. */
export function usdPrice(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const digits = value >= 10 ? 2 : value >= 1 ? 3 : 4
  return value.toLocaleString(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: digits })
}

export function unitText(unit: string): string {
  return unitLabel(unit)
}

/** The short unit for a column of figures: L, gal, kg, m³. */
export function unitShort(unit: string): string {
  return unitSuffix(unit)
}

export const STATUS_COPY: Record<VerificationStatus, { label: string; hint: string }> = {
  official: { label: 'Officially verified', hint: 'Published by the government or by a source transcribing its notification.' },
  corroborated: { label: 'Independently corroborated', hint: 'Two independent sources agree within two percent.' },
  single: { label: 'Single source', hint: 'One source only. Nothing to compare it with yet.' },
  disputed: { label: 'Disputed', hint: 'Sources disagree. Both figures are shown, neither is preferred silently.' },
  stale: { label: 'Stale', hint: 'The newest evidence is more than three weeks old.' },
  unavailable: { label: 'Unavailable', hint: 'No usable price has been published for this country yet.' },
}

export const DEFINITION_COPY: Record<PriceDefinition, string> = {
  regulated: 'regulated price',
  national_average: 'national average',
  market_reported: 'market reported',
}

/**_The source in a row, which the list endpoint sends as an object and the
 * countries endpoint as a bare id._ */
export function sourceMetaOf(source: FuelRow['source']): { id: string; name: string; home: string | null } {
  if (typeof source === 'string') return { id: source, name: source, home: null }
  return { id: source.id, name: source.name, home: source.home ?? null }
}

/** "just now", "12 min ago", "3 days ago". Deliberately not a countdown. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never'
  const then = Date.parse(iso)
  if (!Number.isFinite(then)) return 'never'
  const seconds = Math.max(0, Math.round((now - then) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.round(hours / 24)
  if (days < 45) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  const months = Math.round(days / 30)
  return `${months} ${months === 1 ? 'month' : 'months'} ago`
}

/** A stable key for a row, used for change detection across a refresh. */
export function rowKey(row: { country: string; fuel: string }): string {
  return `${row.country}:${row.fuel}`
}
