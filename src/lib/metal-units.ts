/**
 * Weight units for the metals.
 *
 * A metal price is one number per troy ounce, but almost nobody buys an ounce of
 * gold. This module holds the units people actually quote: grams and kilos in
 * most of the world, tola, masha and ratti across South Asia and the Gulf.
 */

export type MetalUnit = 'ozt' | 'g' | 'kg' | 'tola' | 'masha' | 'ratti'

export const TROY_OUNCE_GRAMS = 31.1034768
const TOLA_GRAMS = 11.6638038

export const METAL_UNITS: Record<MetalUnit, { label: string; short: string; grams: number }> = {
  ozt: { label: 'Troy ounce', short: 'oz t', grams: TROY_OUNCE_GRAMS },
  g: { label: 'Gram', short: 'g', grams: 1 },
  kg: { label: 'Kilogram', short: 'kg', grams: 1000 },
  tola: { label: 'Tola', short: 'tola', grams: TOLA_GRAMS },
  // 1 tola = 12 masha = 96 ratti, the traditional sub-divisions.
  masha: { label: 'Masha', short: 'masha', grams: TOLA_GRAMS / 12 },
  ratti: { label: 'Ratti', short: 'ratti', grams: TOLA_GRAMS / 96 },
}

export const METAL_UNIT_KEYS = Object.keys(METAL_UNITS) as MetalUnit[]

export function isMetalUnit(value: string): value is MetalUnit {
  return value in METAL_UNITS
}

/** Grams in one of whatever a side is counted in. Currency units count as one ounce. */
export function gramsPer(unit: MetalUnit): number {
  return METAL_UNITS[unit].grams
}

/** The multiplier that turns a per-ounce quote into a per-unit quote. */
export function perUnitFactor(unit: MetalUnit): number {
  return METAL_UNITS[unit].grams / TROY_OUNCE_GRAMS
}

/**
 * The rate between two sides once their weight units are taken into account.
 *
 * Both factors are relative to the troy ounce, so a pair of currencies (or a
 * currency against an ounce) is left exactly as it was.
 */
export function applyUnits(
  rate: number,
  options: { fromUnit: MetalUnit; toUnit: MetalUnit; fromIsMetal: boolean; toIsMetal: boolean },
): number {
  if (rate <= 0) return rate
  const from = options.fromIsMetal ? perUnitFactor(options.fromUnit) : 1
  const to = options.toIsMetal ? perUnitFactor(options.toUnit) : 1
  return (rate * from) / to
}

/** Short unit label used beside an amount: "tola XAU", or just the code for anything else. */
export function unitLabel(code: string, unit: MetalUnit, isMetal: boolean): string {
  return isMetal ? `${METAL_UNITS[unit].short} ${code}` : code
}
