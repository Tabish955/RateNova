import { describe, expect, it } from 'vitest'
import { METAL_UNITS, applyUnits, perUnitFactor, unitLabel } from '../lib/metal-units'

const base = { fromUnit: 'ozt', toUnit: 'ozt', fromIsMetal: false, toIsMetal: false } as const

describe('metal weight units', () => {
  it('leaves a pair of currencies exactly as it was', () => {
    expect(applyUnits(276.38228878, base)).toBeCloseTo(276.38228878, 8)
    expect(applyUnits(276.38228878, { ...base, fromIsMetal: true })).toBeCloseTo(276.38228878, 8)
  })

  it('prices a tola, a gram and a kilo against the ounce', () => {
    const ounce = 2000
    expect(applyUnits(ounce, { ...base, fromIsMetal: true, fromUnit: 'tola' })).toBeCloseTo(
      (ounce * METAL_UNITS.tola.grams) / METAL_UNITS.ozt.grams,
      6,
    )
    expect(applyUnits(ounce, { ...base, fromIsMetal: true, fromUnit: 'g' })).toBeCloseTo(ounce / 31.1034768, 6)
    expect(applyUnits(ounce, { ...base, fromIsMetal: true, fromUnit: 'kg' })).toBeCloseTo(
      (ounce * 1000) / 31.1034768,
      4,
    )
  })

  it('keeps the traditional sub-divisions in proportion', () => {
    expect(METAL_UNITS.tola.grams / METAL_UNITS.masha.grams).toBeCloseTo(12, 8)
    expect(METAL_UNITS.tola.grams / METAL_UNITS.ratti.grams).toBeCloseTo(96, 8)
  })

  it('converts between two metal units through the ounce', () => {
    const oneTolaInGrams = applyUnits(1, { ...base, fromIsMetal: true, toIsMetal: true, fromUnit: 'tola', toUnit: 'g' })
    expect(oneTolaInGrams).toBeCloseTo(METAL_UNITS.tola.grams, 8)
    expect(perUnitFactor('ozt')).toBe(1)
  })

  it('labels a metal amount with its unit and a currency with its code', () => {
    expect(unitLabel('XAU', 'tola', true)).toBe('tola XAU')
    expect(unitLabel('USD', 'tola', false)).toBe('USD')
  })
})
