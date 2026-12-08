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

export type ProviderContext = {
  /** Milliseconds since the epoch, from the server clock. */
  now: number
  /** ISO calendar day in UTC, for providers that want a day rather than an instant. */
  today: string
  getJson: GetJson
}

export type Provider = {
  meta: SourceMeta
  /** Everything the provider publishes, in one request where possible. */
  fetchAll(ctx: ProviderContext): Promise<SourceObservation[]>
  /** One country, where the provider supports narrowing; used for the fast path. */
  fetchCountry?(code: string, ctx: ProviderContext): Promise<SourceObservation[]>
}
