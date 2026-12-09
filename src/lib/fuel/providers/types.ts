/**
 * What a provider adapter has to be.
 *
 * An adapter is a translator, not a decision-maker: it turns one provider's reply
 * into `SourceObservation`s and says nothing about which of them should win. That
 * belongs to `verify.ts`, so adding a source can never change how a conflict is
 * settled — only what evidence exists to settle it with.
 *
 * `meta` is contract, not decoration. The refresh interval is the one the provider
 * documents, the licence is the one they publish, and both are shown to visitors on
 * the data page. A provider that cannot state its licence does not get an adapter.
 */

import type { SourceMeta, SourceObservation } from '../types.js'

/** Server-side JSON fetch with a deadline: `serverGetJson` in `src/lib/rate-http.ts`. */
export type GetJson = (url: string, signal?: AbortSignal) => Promise<unknown>

/** The same, for the CSV and text endpoints governments publish. */
export type GetText = (url: string, signal?: AbortSignal) => Promise<string>

/** The same, for the files published as spreadsheets: `serverGetBytes` in `rate-http.ts`. */
export type GetBytes = (url: string, signal?: AbortSignal) => Promise<Uint8Array>

export type ProviderContext = {
  /** Milliseconds since the epoch, from the server clock. */
  now: number
  /** ISO calendar day in UTC, for providers that want a day rather than an instant. */
  today: string
  getJson: GetJson
  /** CSV and plain-text sources. A provider that needs this says so by using it. */
  getText: GetText
  /** Spreadsheet sources, where there is no CSV alongside. */
  getBytes?: GetBytes
}

export type Provider = {
  meta: SourceMeta
  /** Provider is omitted from active sweeps until this server-side secret exists. */
  requiresEnv?: string
  /** Everything the provider publishes, in one request where possible. */
  fetchAll(ctx: ProviderContext): Promise<SourceObservation[]>
  /** One country, where the provider supports narrowing; used for the fast path. */
  fetchCountry?(code: string, ctx: ProviderContext): Promise<SourceObservation[]>
  /**
   * Past prices from the provider's own archive, where it publishes one.
   *
   * Optional, and used only to fill a store that has no history yet: an observation
   * from an archive is a real notified price with its real effective date, not an
   * estimate, which is why it can be drawn. A provider that only publishes today's
   * figure simply omits this.
   */
  fetchHistory?(ctx: ProviderContext, options: { days: number }): Promise<SourceObservation[]>
  /** The country that archive covers, used to check whether it is needed at all. */
  historyCountry?: string
}
