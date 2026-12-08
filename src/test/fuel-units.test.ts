import { describe, expect, it } from 'vitest'
import { normaliseUnit, perLitre, unitLabel } from '../lib/fuel/units'
import { countryName, matchesQuery } from '../lib/fuel/countries'
import { fuelName, isFuelKey } from '../lib/fuel/fuels'

/**
 * Units, names, and search. Small module, large consequences: a wrong factor here
 * would put a plausible and completely wrong number on the page.
 */

describe('units', () => {
  it('canonicalises the spellings providers use', () => {
    expect(normaliseUnit('Litre')).toBe('litre')
    expect(normaliseUnit('liter')).toBe('litre')
    expect(normaliseUnit('US gallon')).toBe('gallon')
    expect(normaliseUnit('Imp gal')).toBe('imperial_gallon')
    expect(normaliseUnit('KG')).toBe('kg')
    expect(normaliseUnit('m³')).toBe('m3')
  })

  it('converts a gallon to a litre by dividing, not multiplying', () => {
    expect(perLitre(1, 'gallon')).toBeCloseTo(0.2642, 4)
    expect(perLitre(3.785411784, 'gallon')).toBeCloseTo(1, 6)
    expect(perLitre(4.54609, 'imperial_gallon')).toBeCloseTo(1, 6)
    expect(perLitre(1.5, 'litre')).toBe(1.5)
  })

  it('refuses to convert weight or volume to litres', () => {
    // LPG and CNG are priced per kilogram or cubic metre in most markets; a density
    // guessed from a table would be an invented price.
    expect(perLitre(294.08, 'kg')).toBeNull()
    expect(perLitre(120, 'm3')).toBeNull()
  })

  it('always says which unit a price is per', () => {
    expect(unitLabel('litre')).toBe('per litre')
    expect(unitLabel('gallon')).toBe('per US gallon')
    expect(unitLabel('kg')).toBe('per kg')
    expect(unitLabel('m3')).toBe('per m³')
    expect(unitLabel('barrel')).toBe('per barrel')
  })
})

describe('names and search', () => {
  it('names a country from an ISO code, falling back to the code itself', () => {
    expect(countryName('PK')).toBe('Pakistan')
    expect(countryName('DE')).toBe('Germany')
    expect(countryName('ZZ')).toBe('ZZ')
  })

  it('finds a country by name, by partial name and by code, ignoring case and accents', () => {
    expect(matchesQuery('TR', 'Türkiye', 'turkiye')).toBe(true)
    expect(matchesQuery('TR', 'Türkiye', 'TÜRK')).toBe(true)
    expect(matchesQuery('DE', 'Germany', 'de')).toBe(true)
    expect(matchesQuery('DE', 'Germany', 'pak')).toBe(false)
  })

  it('knows its fuel keys and refuses unknown ones', () => {
    expect(isFuelKey('diesel')).toBe(true)
    expect(isFuelKey('diesel_premium')).toBe(true)
    expect(isFuelKey('jet fuel')).toBe(false)
    expect(fuelName('lpg')).toBe('LPG')
  })
})
