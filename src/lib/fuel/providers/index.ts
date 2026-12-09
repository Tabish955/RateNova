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
import { ecOilBulletin, EC_OIL_BULLETIN_META } from './ec-oil-bulletin.js'
import { myDataGov, MY_DATA_GOV_META } from './my-data-gov.js'
import { nzComcom, NZ_COMCOM_META } from './nz-comcom.js'
import { oilpricesPk, OILPRICES_META } from './oilprices-pk.js'
import { openvan, OPENVAN_META } from './openvan.js'
import type { Provider } from './types.js'
import type { SourceTier } from '../types.js'

/**
 * Government-published first, then the national corroborators, then the aggregator.
 *
 * The order is the order of authority, and it decides which observation wins a country:
 * Malaysia's own open-data file is not going to be outvoted by an aggregator's estimate
 * of the same litre.
 */
export const ALL_PROVIDERS: Provider[] = [ecOilBulletin, myDataGov, nzComcom, oilpricesPk, autoonesPk, openvan]

export const PROVIDER_META = [EC_OIL_BULLETIN_META, MY_DATA_GOV_META, NZ_COMCOM_META, OILPRICES_META, AUTOONES_META, OPENVAN_META]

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

/**
 * Providers that can answer for one country.
 *
 * Coverage is declared by the provider (`covers`) rather than guessed from the display
 * string it uses for humans, so adding a country-specific source cannot accidentally make
 * it run for all two hundred.
 */
export function providersForCountry(code: string, providers = enabledProviders()): Provider[] {
  const upper = code.toUpperCase()
  return providers.filter((provider) => {
    const covers = provider.meta.covers
    if (covers === 'world') return true
    return Array.isArray(covers) && covers.includes(upper)
  })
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
