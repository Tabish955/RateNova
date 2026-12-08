/**
 * The fuel catalogue, and how each provider's own words map onto it.
 *
 * Two rules keep this honest. The catalogue is small and stable — a visitor is
 * comparing countries, so "petrol" has to mean the same thing everywhere. The
 * provider's own label is never thrown away: it travels with the record as
 * `grade`, because "Motor Spirit (Petrol)" and "gasoline_regular" are not
 * interchangeable claims, and a reader checking us against the source should be
 * able to see exactly which grade we took.
 *
 * A provider is allowed to have no opinion about a fuel. Missing is not zero, and
 * nothing here invents a mapping for a grade it does not recognise.
 */

import type { FuelKey } from './types'

export type FuelMeta = {
  key: FuelKey
  name: string
  /** What this grade usually is, in one line, for the tooltip on the table. */
  about: string
  /** The unit a price of this fuel is usually quoted in, where it varies. */
  usualUnit: 'litre' | 'kg' | 'm3'
}

export const FUELS: FuelMeta[] = [
  {
    key: 'petrol_regular',
    name: 'Petrol',
    about: 'Regular grade motor spirit — the standard pump petrol.',
    usualUnit: 'litre',
  },
  {
    key: 'petrol_premium',
    name: 'Premium petrol',
    about: 'The higher-octane grade most stations also sell.',
    usualUnit: 'litre',
  },
  {
    key: 'petrol_super',
    name: 'Super petrol',
    about: 'Top-octane or branded super grade where a country prices it separately.',
    usualUnit: 'litre',
  },
  {
    key: 'diesel',
    name: 'Diesel',
    about: 'High-speed or automotive diesel, the standard road grade.',
    usualUnit: 'litre',
  },
  {
    key: 'diesel_premium',
    name: 'Premium diesel',
    about: 'A premium or branded diesel priced above the standard grade.',
    usualUnit: 'litre',
  },
  { key: 'lpg', name: 'LPG', about: 'Liquefied petroleum gas, usually sold by weight.', usualUnit: 'kg' },
  { key: 'cng', name: 'CNG', about: 'Compressed natural gas, sold by kilogram or by cubic metre.', usualUnit: 'kg' },
  { key: 'e85', name: 'E85', about: '85% ethanol blend for flex-fuel engines.', usualUnit: 'litre' },
  { key: 'kerosene', name: 'Kerosene', about: 'Illuminating kerosene or superior kerosene oil.', usualUnit: 'litre' },
  {
    key: 'light_diesel',
    name: 'Light diesel oil',
    about: 'A heavier diesel grade used in some markets for agriculture and industry.',
    usualUnit: 'litre',
  },
  { key: 'other', name: 'Other fuel', about: 'A nationally reported transport fuel outside the main grades.', usualUnit: 'litre' },
]

const BY_KEY = new Map(FUELS.map((fuel) => [fuel.key, fuel]))

export function fuelName(key: FuelKey): string {
  return BY_KEY.get(key)?.name ?? key
}

export function isFuelKey(value: string): value is FuelKey {
  return BY_KEY.has(value as FuelKey)
}

/** The order the interface lists them in: the two everyone knows first. */
export function fuelOrder(key: FuelKey): number {
  const index = FUELS.findIndex((fuel) => fuel.key === key)
  return index === -1 ? 99 : index
}

/**
 * OpenVan.camp's grade keys. `gasoline_regular` and `gasoline` are the same claim
 * at different levels of specificity, so the more specific key wins when both
 * arrive — see `pickGrade` below.
 */
export const OPENVAN_GRADES: Record<string, { fuel: FuelKey; rank: number }> = {
  gasoline_regular: { fuel: 'petrol_regular', rank: 3 },
  gasoline: { fuel: 'petrol_regular', rank: 2 },
  gasoline_premium: { fuel: 'petrol_premium', rank: 3 },
  premium: { fuel: 'petrol_premium', rank: 1 },
  gasoline_super: { fuel: 'petrol_super', rank: 3 },
  diesel_regular: { fuel: 'diesel', rank: 3 },
  diesel: { fuel: 'diesel', rank: 2 },
  diesel_premium: { fuel: 'diesel_premium', rank: 2 },
  lpg: { fuel: 'lpg', rank: 2 },
  cng: { fuel: 'cng', rank: 2 },
  e85: { fuel: 'e85', rank: 2 },
  kerosene: { fuel: 'kerosene', rank: 2 },
}

/**
 * OilPrices.pk publishes OGRA's four notified products, named the way the
 * notification names them.
 */
export const OILPRICES_PRODUCTS: Array<{ match: RegExp; fuel: FuelKey; grade: string }> = [
  // Order matters, and every word is bounded. "Liquefied Petroleum Gas" contains the
  // letters of "petrol"; an unanchored /petrol/ once filed LPG under petrol at 294 a
  // kilogram, which is exactly the kind of quiet error this catalogue must not make.
  { match: /liquefied petroleum|\blpg\b/i, fuel: 'lpg', grade: 'Liquefied Petroleum Gas (LPG)' },
  { match: /light diesel|\bldo\b/i, fuel: 'light_diesel', grade: 'Light Diesel Oil (LDO)' },
  { match: /high speed diesel|\bhsd\b/i, fuel: 'diesel', grade: 'High Speed Diesel (HSD)' },
  { match: /kerosene|\bsko\b/i, fuel: 'kerosene', grade: 'Superior Kerosene Oil (SKO)' },
  { match: /\bmotor spirit\b|\bpetrol\b/i, fuel: 'petrol_regular', grade: 'Motor Spirit (Petrol)' },
]

/** AutoOnes publishes the two daily-notified grades under short slugs. */
export const AUTOONES_PRODUCTS: Record<string, { fuel: FuelKey; grade: string }> = {
  petrol: { fuel: 'petrol_regular', grade: 'Petrol (Motor Spirit)' },
  diesel: { fuel: 'diesel', grade: 'High Speed Diesel (HSD)' },
}

/**
 * Which of two observations of the same fuel to keep when a provider sends both a
 * general and a specific grade. Specific wins (rank); equal ranks keep the first,
 * so a provider's own order decides.
 */
export function preferGrade(incoming: { rank: number }, existing: { rank: number }): boolean {
  return incoming.rank > existing.rank
}
