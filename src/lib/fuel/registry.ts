/**
 * The source registry: one row per source we know about, whether or not we read it.
 *
 * The distinction this file exists to keep is between a source we actually fetch and a
 * source we merely know exists. A list of "sources we support" that includes every
 * regulator whose website we once opened is a wish list; the registry records `live`,
 * `documented`, `blocked` and `retired` separately, and the coverage report counts only
 * the first.
 *
 * The rows live in Postgres (`public.fuel_sources`) so an operator can add a source
 * without a deploy, and the live ones are overlaid from the provider registry so the
 * status shown is the status the sweep just produced rather than a stale field.
 */

import { enabledProviders } from './providers/index.js'
import type { SourceCategory } from './types.js'

export type RegistryStatus = 'live' | 'documented' | 'blocked' | 'retired'

export type RegistryRow = {
  id: string
  name: string
  countryCode: string | null
  category: SourceCategory
  coverage: string
  sourceUrl: string
  endpoint: string | null
  fuels: string | null
  priceDefinition: string | null
  updateFrequency: string | null
  licence: string | null
  status: RegistryStatus
  statusNote: string | null
  lastFetchAt: string | null
  lastVerifiedAt: string | null
  lastError: string | null
  /** True when this process will actually ask it on the next sweep. */
  integrated: boolean
}

type DbRow = {
  id: string
  name: string
  country_code: string | null
  category: SourceCategory
  coverage: string
  source_url: string
  endpoint: string | null
  fuels: string | null
  price_definition: string | null
  update_frequency: string | null
  licence: string | null
  status: RegistryStatus
  status_note: string | null
  last_fetch_at: string | null
  last_verified_at: string | null
  last_error: string | null
}

export function fromDb(row: DbRow, integrated: boolean): RegistryRow {
  return {
    id: row.id,
    name: row.name,
    countryCode: row.country_code,
    category: row.category,
    coverage: row.coverage,
    sourceUrl: row.source_url,
    endpoint: row.endpoint,
    fuels: row.fuels,
    priceDefinition: row.price_definition,
    updateFrequency: row.update_frequency,
    licence: row.licence,
    status: row.status,
    statusNote: row.status_note,
    lastFetchAt: row.last_fetch_at,
    lastVerifiedAt: row.last_verified_at,
    lastError: row.last_error,
    integrated,
  }
}

/**
 * The rows a store that cannot answer (the memory store, a failing database) can still
 * produce: everything the code itself knows, which is exactly the set we read.
 */
export function fromProviders(): RegistryRow[] {
  return enabledProviders().map((provider) => provider.meta).map((meta) => ({
    id: meta.id,
    name: meta.name,
    countryCode: Array.isArray(meta.covers) ? (meta.covers[0] ?? null) : null,
    category: meta.category,
    coverage: meta.covers === 'world' ? 'world' : 'national',
    sourceUrl: meta.home,
    endpoint: null,
    fuels: meta.fuels,
    priceDefinition: meta.definition ?? (meta.official ? 'regulated' : 'market_reported'),
    updateFrequency: meta.cadence,
    licence: meta.licence,
    status: 'live' as const,
    statusNote: meta.note ?? null,
    lastFetchAt: null,
    lastVerifiedAt: null,
    lastError: null,
    integrated: true,
  }))
}

/**
 * The database rows, with the live provider list folded in.
 *
 * A source is `integrated` only when a provider in this build names the same id, so a row
 * an operator adds can never claim to be running before the code that reads it exists.
 */
export function merge(dbRows: DbRow[] | null): RegistryRow[] {
  const live = new Set(enabledProviders().map((provider) => provider.meta.id))
  const byId = new Map<string, RegistryRow>()
  for (const row of dbRows ?? []) {
    const integrated = live.has(row.id) && row.status === 'live'
    byId.set(row.id, fromDb(row, integrated))
  }
  // A provider with no row is still a provider: it is added rather than shown as missing.
  for (const row of fromProviders()) {
    if (!byId.has(row.id)) byId.set(row.id, row)
    else byId.set(row.id, { ...byId.get(row.id)!, integrated: true })
  }
  return [...byId.values()].sort((a, b) => {
    if (a.integrated !== b.integrated) return a.integrated ? -1 : 1
    if (a.category !== b.category) return a.category.localeCompare(b.category)
    return a.name.localeCompare(b.name)
  })
}

/** Coverage, as the report and the page both need it. */
export function coverage(rows: RegistryRow[]): {
  integrated: number
  byCategory: Record<string, number>
  countriesCovered: number
} {
  const integrated = rows.filter((row) => row.integrated)
  const countries = new Set<string>()
  for (const row of integrated) {
    if (row.coverage === 'world') continue
    if (row.countryCode) countries.add(row.countryCode)
  }
  const byCategory: Record<string, number> = {}
  for (const row of integrated) byCategory[row.category] = (byCategory[row.category] ?? 0) + 1
  return { integrated: integrated.length, byCategory, countriesCovered: countries.size }
}
