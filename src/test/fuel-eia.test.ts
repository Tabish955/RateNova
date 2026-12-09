import { describe, expect, it } from 'vitest'
import { EIA_US_META, eiaFromPayloads, latestEiaValue } from '../lib/fuel/providers/eia-us'
import { enabledProviders, providersForCountry } from '../lib/fuel/providers'

const retrieved = '2026-12-09T12:00:00.000Z'

describe('U.S. EIA national fuel-price provider', () => {
  it('is catalogued as a free-key, official national survey and not a regulated price', () => {
    expect(EIA_US_META.category).toBe('A')
    expect(EIA_US_META.tier).toBe(1)
    expect(EIA_US_META.official).toBe(true)
    expect(EIA_US_META.note).toMatch(/free EIA API key/i)
  })

  it('stays out of live sweeps until the server credential exists', () => {
    expect(enabledProviders({}).some((provider) => provider.meta.id === 'eia-us')).toBe(false)
    const configured = enabledProviders({ EIA_API_KEY: 'configured-in-secret-store' })
    expect(configured.some((provider) => provider.meta.id === 'eia-us')).toBe(true)
    expect(providersForCountry('US', configured).map((provider) => provider.meta.id)).toContain('eia-us')
  })

  it('selects the latest valid EIA row and ignores malformed or non-positive values', () => {
    expect(latestEiaValue({ response: { data: [
      { period: '2026-12-07', value: '3.464' },
      { period: 'not-a-date', value: '9.99' },
      { period: '2026-12-08', value: '0' },
      { period: '2026-11-30', value: '3.505' },
    ] } })).toEqual({ period: '2026-12-07', value: 3.464 })
    expect(latestEiaValue({ response: { data: [] } })).toBeNull()
  })

  it('preserves EIA units, dates, and source attribution while adding exact per-litre equivalents', () => {
    const rows = eiaFromPayloads([
      { response: { data: [{ period: '2026-12-07', value: '3.464' }] } },
      { response: { data: [{ period: '2026-12-07', value: '4.912' }] } },
    ], retrieved)

    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      country: 'US', fuel: 'petrol_regular', price: 3.464, currency: 'USD', unit: 'gallon',
      definition: 'national_average', official: true, effectiveDate: '2026-12-07',
      observedAt: '2026-12-07T00:00:00.000Z', retrievedAt: retrieved, source: 'eia-us',
    })
    expect(rows[0].pricePerLitre).toBeCloseTo(3.464 / 3.785411784, 4)
    expect(rows[1].fuel).toBe('diesel')
    expect(rows[1].price).toBe(4.912)
    expect(rows[1].sourceUrl).toBe(EIA_US_META.home)
  })
})
