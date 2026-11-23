import { describe, expect, it } from 'vitest'
import { formatAmount, formatDateLong, formatPercent, formatRate, parseAmount, sanitizeAmountInput } from '../lib/format'

describe('amount parsing', () => {
  it('reads plain and grouped amounts', () => {
    expect(parseAmount('1000')).toBe(1000)
    expect(parseAmount('1,000')).toBe(1000)
    expect(parseAmount('1,234.56')).toBe(1234.56)
    expect(parseAmount(' 42 ')).toBe(42)
    expect(parseAmount('.5')).toBe(0.5)
    expect(parseAmount('0.0036')).toBe(0.0036)
  })

  it('rejects input that is not a number', () => {
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('-5')).toBeNull()
  })

  it('keeps only digits and separators while typing', () => {
    expect(sanitizeAmountInput('1a2b3')).toBe('123')
    expect(sanitizeAmountInput('1,234.5')).toBe('1,234.5')
    expect(sanitizeAmountInput('$100')).toBe('100')
  })
})

describe('display formatting', () => {
  it('formats money with the right precision', () => {
    expect(formatAmount(27638.228878, 'PKR')).toBe('27,638.23')
    expect(formatAmount(100, 'USD')).toBe('100.00')
    expect(formatAmount(1500, 'JPY')).toBe('1,500')
    expect(formatAmount(0.003618, 'USD')).toBe('0.003618')
  })

  it('formats rates to six significant digits', () => {
    expect(formatRate(276.38228878)).toBe('276.382')
    expect(formatRate(0.90902884)).toBe('0.909029')
    expect(formatRate(0)).toBe('n/a')
  })

  it('formats dates and percentages without inventing a day', () => {
    expect(formatDateLong('2026-11-23')).toBe('23 Nov 2026')
    expect(formatPercent(1.234)).toBe('+1.23%')
    expect(formatPercent(-0.5)).toBe('-0.50%')
  })
})
