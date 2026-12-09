import { describe, expect, it } from 'vitest'
import { toObservations as malaysia, MY_DATA_GOV_META } from '../lib/fuel/providers/my-data-gov'
import { toObservations as newZealand, NZ_MBIE_META } from '../lib/fuel/providers/nz-mbie'
import { providersForCountry, PROVIDER_META } from '../lib/fuel/providers'
import type { SourceObservation } from '../lib/fuel/types'

/**
 * The two government sources, parsed from the real file shapes.
 *
 * The fixtures below are the actual headers and row layouts of
 * `storage.data.gov.my/commodities/fuelprice.csv` and MBIE's `weekly-table.csv`, trimmed
 * to a few weeks. What is being pinned is not the numbers but the reading: which column
 * is the pump price, which rows are changes rather than levels, and which of the two
 * Malaysian diesel prices is being published.
 */

const RETRIEVED = '2026-12-10T09:00:00Z'

const MALAYSIA_CSV = `series_type,date,ron95,ron97,diesel,diesel_eastmsia,ron95_budi95,ron95_skps,diesel_skds,diesel_budi
level,2026-11-19,2.05,2.60,2.15,2.05,,,,
level,2026-11-26,2.05,2.60,2.15,2.05,,,,
level,2026-12-03,2.05,2.55,2.10,2.00,,,,
change_weekly,2026-12-03,0.0,-0.05,-0.05,-0.05,0.0,0.0,0.0,0.0
level,2026-12-10,2.05,2.50,2.10,2.00,1.99,2.05,2.10,2.15
`

const NZ_CSV = `"Week","Date","Fuel","Variable","Value","Unit","Status"
"2026w47",2026-11-20,"Diesel","Board price",180.1,"NZD c/L","Final"
"2026w47",2026-11-20,"Diesel","Adjusted retail price",182.5,"NZD c/L","Final"
"2026w47",2026-11-20,"Regular Petrol","Adjusted retail price",262.9,"NZD c/L","Final"
"2026w48",2026-11-27,"Diesel","Adjusted retail price",184.9,"NZD c/L","Provisional"
"2026w48",2026-11-27,"Regular Petrol","Adjusted retail price",264.4,"NZD c/L","Final"
"2026w48",2026-11-27,"Premium Petrol 95R","Adjusted retail price",294.9,"NZD c/L","Final"
"2026w49",2026-12-04,"NA","Dubai crude price",72,"USD/bbl","Final"
`

function byFuel(rows: SourceObservation[]): Record<string, SourceObservation> {
  const out: Record<string, SourceObservation> = {}
  for (const row of rows) out[row.fuel] = row
  return out
}

describe('Malaysia, from the government open-data file', () => {
  const rows = byFuel(malaysia(MALAYSIA_CSV, RETRIEVED))

  it('reads the newest week, not the last line of the file', () => {
    // The final level row is the newest date here; a change row follows it in the real
    // file, and would be nonsense as a price.
    expect(rows.petrol_regular.effectiveDate).toBe('2026-12-10')
  })

  it('publishes RON95, RON97 and Peninsular diesel, in ringgit per litre', () => {
    expect(rows.petrol_regular.price).toBe(2.05)
    expect(rows.petrol_premium.price).toBe(2.5)
    expect(rows.diesel.price).toBe(2.1)
    for (const row of Object.values(rows)) {
      expect(row.currency).toBe('MYR')
      expect(row.unit).toBe('litre')
      expect(row.definition).toBe('regulated')
      expect(row.country).toBe('MY')
    }
  })

  it('names the region on diesel, because East Malaysia is priced separately', () => {
    // 2.00 in Sabah and Sarawak against 2.10 in the peninsula: publishing either as "the
    // national diesel price" would be a quiet lie.
    expect(rows.diesel.grade).toMatch(/Peninsular/)
    expect(rows.diesel.price).not.toBe(2.0)
  })

  it('does not read subsidy-programme columns as the pump price', () => {
    // budi95 is 1.99 on the newest row; the pump price for everyone else is 2.05.
    expect(rows.petrol_regular.price).toBe(2.05)
    expect(rows.petrol_regular.price).not.toBe(1.99)
  })

  it('is classified as a category A source and claims only Malaysia', () => {
    expect(MY_DATA_GOV_META.category).toBe('A')
    expect(MY_DATA_GOV_META.covers).toEqual(['MY'])
    expect(MY_DATA_GOV_META.official).toBe(true)
  })
})

describe('New Zealand, from the MBIE weekly table', () => {
  const rows = byFuel(newZealand(NZ_CSV, RETRIEVED))

  it('takes the newest week for each fuel and converts cents to dollars', () => {
    expect(rows.petrol_regular.price).toBeCloseTo(2.644, 3)
    expect(rows.petrol_premium.price).toBeCloseTo(2.949, 3)
    expect(rows.diesel.price).toBeCloseTo(1.849, 3)
    for (const row of Object.values(rows)) {
      expect(row.currency).toBe('NZD')
      expect(row.unit).toBe('litre')
      expect(row.pricePerLitre).toBeCloseTo(row.price, 6)
    }
  })

  it('reads the retail price, never the board price', () => {
    // 180.1 is the board price for the same week; 184.9 is the newest retail figure.
    expect(rows.diesel.price).not.toBeCloseTo(1.801, 3)
    expect(rows.diesel.effectiveDate).toBe('2026-11-27')
  })

  it('ignores rows that are not a fuel price at all', () => {
    expect(Object.keys(rows).sort()).toEqual(['diesel', 'petrol_premium', 'petrol_regular'])
  })

  it('is a national average published by a government, not a regulated price', () => {
    expect(NZ_MBIE_META.category).toBe('B')
    expect(NZ_MBIE_META.tier).toBe(2)
    expect(rows.petrol_regular.definition).toBe('national_average')
    // The figure is published by a ministry, but it is an average of what importers
    // charge, so it must not be able to win a conflict against a regulated price.
    expect(NZ_MBIE_META.official).toBe(false)
  })
})

describe('routing a country to its sources', () => {
  it('sends Malaysia to the government file first and New Zealand to MBIE', () => {
    expect(providersForCountry('MY')[0].meta.id).toBe('my-data-gov')
    expect(providersForCountry('NZ')[0].meta.id).toBe('nz-mbie')
  })

  it('does not run a country-specific source for a country it does not cover', () => {
    const ids = providersForCountry('DE').map((provider) => provider.meta.id)
    expect(ids).not.toContain('my-data-gov')
    expect(ids).not.toContain('nz-mbie')
    // The worldwide aggregator still answers, because that is the only thing it is for.
    expect(ids).toContain('openvan')
  })

  it('gives every admitted source a category', () => {
    for (const meta of PROVIDER_META) {
      expect(['A', 'B', 'C', 'D', 'E']).toContain(meta.category)
    }
  })
})
