/**
 * Units, and the one conversion that is always safe.
 *
 * Prices arrive per litre, per US gallon, per imperial gallon, per kilogram or per
 * cubic metre, and the unit is part of the price: 1.79 per litre and 1.79 per
 * gallon are not the same claim. So the unit is stored as the provider wrote it,
 * and a second, comparable figure is only produced when the arithmetic is exact —
 * a US gallon is 3.785411784 litres, full stop.
 *
 * Nothing here converts kilograms to litres or cubic metres to kilograms. LPG and
 * CNG are sold by weight or by volume at different densities in different markets,
 * and a density guessed from a table would quietly invent a price. A unit that
 * cannot be converted honestly is published as it is, and the interface shows the
 * unit next to the number.
 */

const LITRE = new Set(['litre', 'liter', 'l', 'litres', 'liters'])
const US_GALLON = new Set(['gallon', 'gal', 'us gallon', 'usg'])
const IMPERIAL_GALLON = new Set(['imperial_gallon', 'imperial gallon', 'impgal', 'imp gal'])

/** Litres in one unit — exact definitions, not market averages. */
const LITRES_PER: Record<string, number> = {
  litre: 1,
  gallon: 3.785411784,
  imperial_gallon: 4.54609,
}

/** The canonical spelling of a unit, for display and for grouping. */
export function normaliseUnit(unit: string): string {
  const key = unit.trim().toLowerCase().replace(/\s+/g, ' ')
  if (key === 'kg' || key === 'kilogram' || key === 'kilograms') return 'kg'
  if (key === 'm3' || key === 'm³' || key === 'cubic metre' || key === 'cubic_meter') return 'm3'
  if (IMPERIAL_GALLON.has(key)) return 'imperial_gallon'
  if (US_GALLON.has(key)) return 'gallon'
  if (LITRE.has(key)) return 'litre'
  return key
}

/**
 * Price per litre, for units where that is a fact rather than an estimate.
 * Returns null for anything sold by weight or by volume, which is a refusal, not
 * a failure.
 */
export function perLitre(price: number, unit: string): number | null {
  if (!Number.isFinite(price)) return null
  const factor = LITRES_PER[normaliseUnit(unit)]
  // One US gallon is 3.785411784 litres, so a price per gallon divided by that is
  // the price per litre. (Multiplying gives the cost of 3.78 litres, which is a
  // different and much less useful number.)
  if (factor === undefined) return null
  return Number((price / factor).toFixed(4))
}

/** What to print beside a number: "per litre", "per kg", "per m³". */
export function unitLabel(unit: string): string {
  const key = normaliseUnit(unit)
  if (key === 'litre') return 'per litre'
  if (key === 'gallon') return 'per US gallon'
  if (key === 'imperial_gallon') return 'per imperial gallon'
  if (key === 'kg') return 'per kg'
  if (key === 'm3') return 'per m³'
  return `per ${key}`
}

/** The short form used in a table cell: L, gal, kg, m³. */
export function unitSuffix(unit: string): string {
  const key = normaliseUnit(unit)
  if (key === 'litre') return 'L'
  if (key === 'gallon') return 'gal'
  if (key === 'imperial_gallon') return 'imp gal'
  return key
}

/**
 * Whether two observations are describing the same thing. Currency and unit both
 * have to match before a comparison means anything — the accuracy engine hangs off
 * this returning false for things that merely look similar.
 */
export function comparable(
  a: { currency: string; unit: string },
  b: { currency: string; unit: string },
): boolean {
  return a.currency.toUpperCase() === b.currency.toUpperCase() && normaliseUnit(a.unit) === normaliseUnit(b.unit)
}
