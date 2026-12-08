/**
 * The providers we actually ask, and the order we ask them in.
 *
 * Two are Pakistan-specific and read the notifications of the day; one is global.
 * That asymmetry is deliberate and is shown to the visitor rather than hidden: the
 * countries where a regulator publishes a number get a stronger label than the
 * countries where only an aggregator has an opinion.
 *
 * A provider can be switched off with `FUEL_PROVIDERS` (a comma-separated list of
 * ids) without touching code, which is what to do when one of them starts failing
 * its own terms — the feature keeps working with what is left.
 */

import { autoonesPk, AUTOONES_META } from './autoones-pk.js'
import { oilpricesPk, OILPRICES_META } from './oilprices-pk.js'
import { openvan, OPENVAN_META } from './openvan.js'
import type { Provider } from './types.js'
import type { SourceTier } from '../types.js'

/** Official-first, then the corroborating national service, then the aggregator. */
export const ALL_PROVIDERS: Provider[] = [oilpricesPk, autoonesPk, openvan]

export const PROVIDER_META = [OILPRICES_META, AUTOONES_META, OPENVAN_META]

function readEnv(): Record<string, string | undefined> {
  const scope = globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }
  return scope.process?.env ?? {}
}

export function enabledProviders(env: Record<string, string | undefined> = readEnv()): Provider[] {
  const raw = (env.FUEL_PROVIDERS || '').trim()
  if (!raw) return ALL_PROVIDERS
  const allowed = new Set(
    raw
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  )
  return ALL_PROVIDERS.filter((provider) => allowed.has(provider.meta.id))
}

/** Providers that can answer for one country, cheapest first. */
export function providersForCountry(code: string, providers = enabledProviders()): Provider[] {
  const upper = code.toUpperCase()
  const islamabad = upper === 'PK'
  return providers.filter((provider) => (provider.meta.countries === 'Pakistan' ? islamabad : true))
}

export function providerById(id: string, providers = enabledProviders()): Provider | undefined {
  return providers.find((provider) => provider.meta.id === id)
}

export function tierMap(): Record<string, { tier: SourceTier }> {
  const out: Record<string, { tier: SourceTier }> = {}
  for (const meta of PROVIDER_META) out[meta.id] = { tier: meta.tier }
  return out
}

export function metaFor(id: string) {
  return PROVIDER_META.find((meta) => meta.id === id)
}
