/**
 * Read models for the API and the page.
 *
 * The store holds one row per provider; everything a visitor sees is worked out
 * here, from those rows, every time the stored version changes. That is a
 * deliberate trade: resolving on read means a new provider's opinion immediately
 * changes the label on a price without any migration of that price, and it keeps a
 * disagreement visible instead of freezing whichever value happened to arrive first.
 *
 * Resolution is memoised per version, so a page view costs one computation per
 * deploy rather than one per visitor.
 */

import type { FuelPriceRecord, FuelStatus, ResolvedPrice, VerificationStatus } from './types.js'
import type { FuelStore } from './store/types.js'
import { FUELS, fuelName, fuelOrder } from './fuels.js'
import { countryName, matchesQuery } from './countries.js'
import { changeAgainst, publishedPrice, resolvePrice } from './verify.js'
import { PROVIDER_META, enabledProviders, metaFor, tierMap } from './providers/index.js'
import { exchangeSnapshot, providerState } from './sync.js'

const MEMO_TTL_MS = 60_000

let memo: { version: number; at: number; records: ResolvedPrice[] } | null = null

/** The tiers do not change at runtime, so build them once. */
const TIERS = tierMap()

function group(rows: FuelPriceRecord[]): Map<string, FuelPriceRecord[]> {
  const groups = new Map<string, FuelPriceRecord[]>()
  for (const row of rows) {
    const key = `${row.country}|${row.fuel}`
    const bucket = groups.get(key)
    if (bucket) bucket.push(row)
    else groups.set(key, [row])
  }
  return groups
}

/** Every published price, resolved from the current rows. */
export async function resolvedPrices(store: FuelStore, now = Date.now()): Promise<ResolvedPrice[]> {
  const version = await store.version()
  if (memo && memo.version === version && now - memo.at < MEMO_TTL_MS) return memo.records

  const rows = await store.current()
  const records: ResolvedPrice[] = []
  for (const bucket of group(rows).values()) {
    const verdict = resolvePrice(bucket, TIERS, now)
    if (!verdict) continue
    const meta = metaFor(verdict.winner.source)
    if (!meta) continue // A row written by a provider we no longer ship is not published.
    records.push(publishedPrice(verdict, bucket, meta))
  }

  records.sort(
    (a, b) =>
      a.countryName.localeCompare(b.countryName) || fuelOrder(a.fuel) - fuelOrder(b.fuel) || a.fuel.localeCompare(b.fuel),
  )
  memo = { version, at: now, records }
  return records
}

/** Test hook. */
export function resetQueryCache(): void {
  memo = null
}

export type ListOptions = {
  country?: string
  fuel?: string
  status?: VerificationStatus | 'all'
  query?: string
  /** 'verified' hides disputed and stale rows; 'all' keeps everything. */
  availability?: 'verified' | 'all'
  limit?: number
}

export async function listPrices(store: FuelStore, options: ListOptions = {}, now = Date.now()) {
  const records = await resolvedPrices(store, now)
  const country = options.country?.toUpperCase()
  const fuel = options.fuel
  const status = options.status && options.status !== 'all' ? options.status : null
  const query = options.query ?? ''
  const availability = options.availability ?? 'all'

  const filtered = records.filter((record) => {
    if (country && record.country !== country) return false
    if (fuel && record.fuel !== fuel) return false
    if (status && record.status !== status) return false
    if (availability === 'verified' && (record.status === 'disputed' || record.status === 'stale')) return false
    if (query && !matchesQuery(record.country, record.countryName, query)) return false
    return true
  })

  const limit = Math.min(Math.max(options.limit ?? 500, 1), 2000)
  return { records: filtered.slice(0, limit), total: filtered.length }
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

export type CountrySummary = {
  code: string
  name: string
  fuels: number
  best: VerificationStatus
  lastVerifiedAt: string
  /**
   * Up to four prices in the catalogue's own order, for the one-row-per-country
   * list. The whole table lives on the country page; this is what a reader needs to
   * decide whether to open it.
   */
  headline: HeadlinePrice[]
  /** Every fuel key this country publishes, so a fuel filter can match a summary. */
  fuelKeys: string[]
  /** Every currency this country publishes in, usually one. */
  currencies: string[]
  /** How many of its prices are contested, so the row can say so without the table. */
  disputed: number
}

/** One row per country, for the overview cards and the picker. */
export async function countrySummaries(store: FuelStore, now = Date.now()): Promise<CountrySummary[]> {
  const records = await resolvedPrices(store, now)
  const byCountry = new Map<string, ResolvedPrice[]>()
  for (const record of records) {
    const bucket = byCountry.get(record.country)
    if (bucket) bucket.push(record)
    else byCountry.set(record.country, [record])
  }

  const rank: Record<VerificationStatus, number> = {
    official: 0,
    corroborated: 1,
    single: 2,
    disputed: 3,
    stale: 4,
    unavailable: 5,
  }

  return [...byCountry.entries()]
    .map(([code, prices]) => {
      const ordered = [...prices].sort(
        (a, b) => fuelOrder(a.fuel) - fuelOrder(b.fuel) || a.fuel.localeCompare(b.fuel),
      )
      return {
        code,
        name: prices[0]?.countryName || countryName(code),
        fuels: prices.length,
        best: prices.reduce<VerificationStatus>(
          (best, price) => (rank[price.status] < rank[best] ? price.status : best),
          'unavailable',
        ),
        lastVerifiedAt: prices.reduce((latest, price) => (price.verifiedAt > latest ? price.verifiedAt : latest), ''),
        headline: ordered.slice(0, 4).map((price) => ({
          fuel: price.fuel,
          fuelName: price.fuelName,
          price: price.price,
          currency: price.currency,
          unit: price.unit,
          priceUsd: price.priceUsd,
          status: price.status,
          effectiveDate: price.effectiveDate,
        })),
        fuelKeys: ordered.map((price) => price.fuel),
        currencies: [...new Set(prices.map((price) => price.currency))],
        disputed: prices.filter((price) => price.status === 'disputed').length,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function countryView(store: FuelStore, code: string, now = Date.now()) {
  const wanted = code.toUpperCase()
  const records = (await resolvedPrices(store, now)).filter((record) => record.country === wanted)

  // History and change figures are only computed for the country on screen: it is
  // the one place a visitor can ask for them, and it costs one query per fuel.
  const withHistory = []
  for (const record of records) {
    const rows = await store.history(wanted, record.fuel, 200)
    const previousRow = rows.find(
      (row) =>
        row.source === record.source.id &&
        (row.effectiveDate ?? '') !== (record.effectiveDate ?? '') &&
        row.price !== record.price,
    )
    const series = rows
      .filter((row) => row.source === record.source.id)
      .map((row) => ({
        date: row.effectiveDate ?? row.retrievedAt.slice(0, 10),
        price: row.price,
        unit: row.unit,
        currency: row.currency,
      }))

    withHistory.push({
      ...record,
      previous: changeAgainst(record, previousRow ?? null),
      history: series,
    })
  }

  return {
    country: wanted,
    name: records[0]?.countryName || countryName(wanted),
    prices: withHistory,
    sources: [...new Set(records.map((record) => record.source.id))].map((id) => metaFor(id)).filter(Boolean),
  }
}

/** The raw history of one price, for the chart and for `/history/{code}`. */
export async function historyFor(store: FuelStore, code: string, fuel?: string, limit = 60) {
  const rows = await store.history(code.toUpperCase(), fuel, Math.min(Math.max(limit, 1), 400))
  return rows
}

export async function statusView(store: FuelStore, now = Date.now()): Promise<FuelStatus> {
  const version = await store.version()
  const records = await resolvedPrices(store, now)
  const meta = await store.meta()
  const countries = new Map<string, ResolvedPrice[]>()
  for (const record of records) {
    const bucket = countries.get(record.country)
    if (bucket) bucket.push(record)
    else countries.set(record.country, [record])
  }

  const countCountries = (status: VerificationStatus) =>
    [...countries.values()].filter((prices) => prices.some((price) => price.status === status)).length

  const enabled = enabledProviders()

  return {
    version,
    store: store.kind,
    persistent: store.persistent,
    lastSyncAt: meta.lastSyncAt,
    countries: {
      monitored: countries.size,
      official: countCountries('official'),
      corroborated: countCountries('corroborated'),
      disputed: countCountries('disputed'),
      stale: countCountries('stale'),
    },
    fuels: new Set(records.map((record) => record.fuel)).size,
    prices: records.length,
    exchange: exchangeSnapshot() ? { base: 'USD', ...exchangeSnapshot()! } : null,
    providers: PROVIDER_META.map((provider) => {
      const live = providerState(provider.id)
      return {
        ...provider,
        enabled: enabled.some((entry) => entry.meta.id === provider.id),
        lastRun: live.lastRun,
        nextRunAt: live.nextRunAt,
        backoffUntil: live.backoffUntil,
      }
    }),
  }
}

/** The catalogue itself, for `/types` and for the filter chips. */
export function fuelTypes() {
  return FUELS.map((fuel) => ({ ...fuel, name: fuel.name, key: fuel.key }))
}

export { fuelName }
