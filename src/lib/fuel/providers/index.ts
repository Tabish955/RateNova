/**
 * The providers we actually ask, and the order we ask them in.
 *
 * Sources include government datasets, country-specific feeds, and a global
 * aggregator. Their scope and evidence class stay visible rather than being flattened
 * into a single "official" label. Credential-backed providers remain inactive until
 * their server-side environment variable is configured.
 *
 * Providers can be restricted with `FUEL_PROVIDERS` (a comma-separated list of ids)
 * without touching code, which is useful if a source fails or changes its reuse terms.
 */

import { autoonesPk, AUTOONES_META } from './autoones-pk.js'
import { ecOilBulletin, EC_OIL_BULLETIN_META } from './ec-oil-bulletin.js'
import { eiaUs, EIA_US_META } from './eia-us.js'
import { francePrixCarburants, FRANCE_PRIX_META } from './france-prix-carburants.js'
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
export const ALL_PROVIDERS: Provider[] = [ecOilBulletin, eiaUs, francePrixCarburants, myDataGov, nzComcom, oilpricesPk, autoonesPk, openvan]

export const PROVIDER_META = [EC_OIL_BULLETIN_META, EIA_US_META, FRANCE_PRIX_META, MY_DATA_GOV_META, NZ_COMCOM_META, OILPRICES_META, AUTOONES_META, OPENVAN_META]

function readEnv(): Record<string, string | undefined> {
  const scope = globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }
  return scope.process?.env ?? {}
}

export function enabledProviders(env: Record<string, string | undefined> = readEnv()): Provider[] {
  const raw = (env.FUEL_PROVIDERS || '').trim()
  const allowed = new Set(
    raw
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  )
  return ALL_PROVIDERS.filter((provider) => {
    if (provider.requiresEnv && !env[provider.requiresEnv]?.trim()) return false
    return !raw || allowed.has(provider.meta.id)
  })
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
