/**
 * What the fuel feature needs from a database, in one place.
 *
 * Two implementations follow: an in-memory store for local development and for a
 * deployment with no database configured, and a PostgREST store for a free Supabase
 * project. Keeping the interface this small is deliberate — the sync engine and the
 * API never learn which one they are talking to, and a third backend (a real
 * Postgres client, KV, whatever) is a new file rather than a rewrite.
 *
 * Two properties matter more than the storage itself:
 *
 *   *One row per provider, per country and fuel*, with superseded rows kept. That
 *   is what stops a price we re-read every quarter of an hour from becoming 96
 *   duplicates a day, while still preserving history when a price actually moves.
 *
 *   *A lock that expires*, so two visitors arriving at once cannot both start a
 *   sweep, and a function that dies mid-sweep cannot wedge the system.
 */

import type { FuelPriceRecord, ProviderRun, SourceObservation } from '../types.js'

/** Exchange-rate lookup handed to the store, so the store never fetches anything. */
export type UsdConverter = (currency: string) => { rate: number | null; date: string | null; fetchedAt: string | null }

export type ApplyResult = { inserted: number; refreshed: number; unchanged: number }

export type HistoryRow = {
  country: string
  fuel: string
  source: string
  price: number
  currency: string
  unit: string
  priceUsd: number | null
  effectiveDate: string | null
  observedAt: string | null
  retrievedAt: string
  status: string
}

export type ReleaseLock = () => Promise<void>

export type FuelStore = {
  kind: 'memory' | 'postgres'
  /** False when the data would not survive a restart, which the page admits. */
  persistent: boolean
  /** Monotonic counter, bumped whenever a stored price changes. */
  version(): Promise<number>
  /** Every current row, optionally for one country. */
  current(country?: string): Promise<FuelPriceRecord[]>
  /** Writes one provider's observations. Returns what actually changed. */
  apply(source: string, observations: SourceObservation[], convert: UsdConverter): Promise<ApplyResult>
  /** Newest-first rows for one country and fuel, current one included. */
  history(country: string, fuel?: string, limit?: number): Promise<HistoryRow[]>
  /**
   * Writes past prices a provider publishes an archive of, as superseded rows.
   *
   * This is the one place history arrives without a change being observed: a store
   * that was created yesterday has nothing to draw a 90 day chart from, and a price
   * that moves once a month would leave the window empty for weeks. Rows written here
   * are never current, never carry a USD figure (the rate on the day is not known),
   * and never replace the one current row per provider, country and fuel. Rows whose
   * country, fuel and effective date are already stored are skipped, so running it
   * twice costs nothing.
   */
  seedHistory(source: string, observations: SourceObservation[]): Promise<{ inserted: number }>
  logRun(run: ProviderRun): Promise<void>
  runs(source?: string, limit?: number): Promise<ProviderRun[]>
  /** True when this caller now holds the lock. */
  lock(key: string, holder: string, ttlMs: number): Promise<ReleaseLock | null>
  meta(): Promise<{ lastSyncAt: string | null }>
  /**
   * The source registry, if this store keeps one. Empty for the memory store, and for a
   * database that has not been migrated yet: the code's own provider list then stands in.
   */
  sources(): Promise<unknown[]>
  setLastSync(at: string): Promise<void>
  /** A short, honest description of where the data lives, for `/status`. */
  describe(): string
}
