import { describe, expect, it } from 'vitest'
import { changeAgainst, evidenceTime, publishedPrice, resolvePrice, STALE_AFTER_MS } from '../lib/fuel/verify'
import type { FuelPriceRecord, SourceMeta, VerificationStatus } from '../lib/fuel/types'

/**
 * The accuracy engine, held to the rules the brief set out.
 *
 * These tests are the part of the feature that matters most: a wrong price is worse
 * than a missing one, so every path that could publish a wrong one is pinned here.
 */

const NOW = Date.parse('2026-12-10T09:00:00Z')

const META: Record<string, SourceMeta> = {
  'oilprices-pk': {
    id: 'oilprices-pk',
    name: 'OilPrices.pk',
    home: 'https://oilprices.pk/fuel-price-api-pakistan',
    licence: 'CC BY 4.0',
    kind: 'notified',
    tier: 1,
    category: 'B',
    covers: ['PK'],
    countries: 'Pakistan',
    fuels: 'All',
    refreshMs: 900_000,
    cadence: 'daily',
    official: true,
  },
  'autoones-pk': {
    id: 'autoones-pk',
    name: 'AutoOnes',
    home: 'https://autoones.com/fuel-prices-api',
    licence: 'Free to use',
    kind: 'republished',
    tier: 2,
    category: 'B',
    covers: ['PK'],
    countries: 'Pakistan',
    fuels: 'All',
    refreshMs: 900_000,
    cadence: 'daily',
    official: true,
  },
  openvan: {
    id: 'openvan',
    name: 'OpenVan.camp',
    home: 'https://openvan.camp',
    licence: 'CC BY 4.0',
    kind: 'aggregate',
    tier: 3,
    category: 'E',
    covers: 'world',
    countries: 'Worldwide',
    fuels: 'All',
    refreshMs: 21_600_000,
    cadence: 'hourly',
    official: false,
  },
}

const TIERS = { 'oilprices-pk': { tier: 1 as const }, 'autoones-pk': { tier: 2 as const }, openvan: { tier: 3 as const } }

function row(over: Partial<FuelPriceRecord> = {}): FuelPriceRecord {
  return {
    country: 'PK',
    countryName: 'Pakistan',
    fuel: 'petrol_regular',
    grade: 'Petrol',
    price: 315,
    currency: 'PKR',
    unit: 'litre',
    pricePerLitre: 315,
    definition: 'regulated',
    source: 'oilprices-pk',
    sourceUrl: 'https://oilprices.pk/api/latest',
    observedAt: null,
    effectiveDate: '2026-12-08',
    retrievedAt: '2026-12-09T00:10:00Z',
    official: true,
    priceUsd: 1.12,
    usdRate: 280.5,
    usdRateDate: '2026-12-09',
    usdRateAt: '2026-12-09T05:40:00Z',
    verifiedAt: '2026-12-09T00:10:00Z',
    status: 'single',
    confidence: 0,
    ...over,
  }
}

function resolve(rows: FuelPriceRecord[]) {
  const verdict = resolvePrice(rows, TIERS, NOW)
  expect(verdict).not.toBeNull()
  return verdict!
}

describe('resolving one country and fuel', () => {
  it('publishes the official figure and calls it official', () => {
    const verdict = resolve([row()])
    expect(verdict.winner.price).toBe(315)
    expect(verdict.resolution.status).toBe<VerificationStatus>('official')
  })

  it('never lets an aggregator overwrite an official figure', () => {
    const verdict = resolve([row(), row({ source: 'openvan', price: 311, official: false, definition: 'market_reported' })])
    expect(verdict.winner.source).toBe('oilprices-pk')
    expect(verdict.winner.price).toBe(315)
  })

  it('matches an aggregator that quotes the same definition to corroborate it', () => {
    const verdict = resolve([
      row({ source: 'autoones-pk', price: 313 }),
      row({ source: 'oilprices-pk', price: 315 }),
    ])
    expect(verdict.winner.source).toBe('oilprices-pk')
    expect(verdict.resolution.status).toBe<VerificationStatus>('official')
    expect(verdict.resolution.compared).toBe(1)
    expect(verdict.resolution.spread).toBe(2)
  })

  it('reports a disagreement as disputed and never averages it', () => {
    const verdict = resolve([
      row({ source: 'oilprices-pk', price: 315 }),
      row({ source: 'autoones-pk', price: 312 }),
      row({ source: 'autoones-pk', price: 340, fuel: 'diesel', grade: 'Diesel' }),
    ])
    // 315 against 312 is inside the two percent tolerance, so it corroborates.
    expect(verdict.resolution.disputed).toBe(false)

    const split = resolve([row({ source: 'oilprices-pk', price: 315 }), row({ source: 'autoones-pk', price: 330 })])
    expect(split.resolution.status).toBe<VerificationStatus>('disputed')
    expect(split.resolution.disputed).toBe(true)
    // The winner is still the official one, at its own figure: nothing was averaged.
    expect(split.winner.price).toBe(315)
    expect(split.resolution.spread).toBe(15)
  })

  it('does not compare rows whose units or definitions differ', () => {
    const verdict = resolve([
      row({ source: 'oilprices-pk', price: 315 }),
      row({ source: 'autoones-pk', price: 294.08, fuel: 'lpg', grade: 'LPG', unit: 'kg', pricePerLitre: null }),
    ])
    expect(verdict.resolution.compared).toBe(0)
    expect(verdict.resolution.disputed).toBe(false)
  })

  it('keeps a three week old official price and says it is stale', () => {
    const old = NOW - STALE_AFTER_MS - 86_400_000
    const verdict = resolve([
      row({ effectiveDate: '2026-11-01', retrievedAt: new Date(old).toISOString(), verifiedAt: new Date(old).toISOString() }),
    ])
    expect(verdict.resolution.status).toBe<VerificationStatus>('stale')
    expect(verdict.resolution.confidence).toBeLessThan(0.7)
  })

  it('calls a lone non official source single, not corroborated', () => {
    const verdict = resolve([row({ source: 'openvan', price: 1.42, currency: 'EUR', official: false, definition: 'market_reported' })])
    expect(verdict.resolution.status).toBe<VerificationStatus>('single')
    expect(verdict.resolution.compared).toBe(0)
  })

  it('trusts the fresher of two sources of equal authority', () => {
    const older = row({ source: 'autoones-pk', price: 315, observedAt: '2026-12-02T00:00:00Z', retrievedAt: '2026-12-02T00:05:00Z', verifiedAt: '2026-12-02T00:05:00Z', effectiveDate: '2026-12-08' })
    const fresher = row({ source: 'oilprices-pk', price: 315, retrievedAt: '2026-12-09T00:10:00Z', verifiedAt: '2026-12-09T00:10:00Z' })
    expect(evidenceTime(fresher)).toBeGreaterThan(evidenceTime(older))
  })

  it('does not discount a price that took effect this morning', () => {
    // NOW is 09:00 on 10 December; this price became effective at midnight.
    const verdict = resolve([row({ effectiveDate: '2026-12-10' })])
    expect(verdict.resolution.confidence).toBeCloseTo(0.94, 2)
    expect(verdict.resolution.status).toBe<VerificationStatus>('official')
  })

  it('does discount one announced for tomorrow', () => {
    const verdict = resolve([row({ effectiveDate: '2026-12-11' })])
    expect(verdict.resolution.confidence).toBeCloseTo(0.89, 2)
  })

  it('discounts confirmation without touching the figure', () => {
    const alone = resolve([row()])
    const withSecond = resolve([row(), row({ source: 'autoones-pk', price: 314 })])
    expect(withSecond.resolution.confidence).toBeGreaterThan(alone.resolution.confidence)
    expect(withSecond.winner.price).toBe(alone.winner.price)
  })

  it('publishes both figures and their sources when they disagree', () => {
    const rows = [row({ source: 'oilprices-pk', price: 315 }), row({ source: 'autoones-pk', price: 330 })]
    const published = publishedPrice(resolve(rows), rows, META['oilprices-pk'])
    expect(published.disputed).toBe(true)
    expect(published.evidence.map((entry) => entry.price).sort((a, b) => a - b)).toEqual([315, 330])
    // Cheapest first, and both present: the strip is a comparison, not a ranking.
    expect(published.evidence[0].price).toBe(315)
    expect(published.evidence.map((entry) => entry.source)).toEqual(['oilprices-pk', 'autoones-pk'])
    expect(published.source.name).toBe('OilPrices.pk')
  })

  it('refuses to publish nothing at all', () => {
    expect(resolvePrice([], TIERS, NOW)).toBeNull()
  })
})

describe('the change against the previous price', () => {
  const previous = { price: 313, currency: 'PKR', unit: 'litre', effectiveDate: '2026-11-21' }

  it('computes a percentage for a comparable pair', () => {
    expect(changeAgainst({ price: 315, currency: 'PKR', unit: 'litre' }, previous)).toEqual({
      price: 313,
      effectiveDate: '2026-11-21',
      changePct: 0.64,
    })
  })

  it('shows nothing when the unit changed, because the two are not comparable', () => {
    expect(changeAgainst({ price: 294.08, currency: 'PKR', unit: 'kg' }, previous)).toBeNull()
  })

  it('shows nothing when the currency changed', () => {
    expect(changeAgainst({ price: 1.4, currency: 'USD', unit: 'litre' }, previous)).toBeNull()
  })
})
