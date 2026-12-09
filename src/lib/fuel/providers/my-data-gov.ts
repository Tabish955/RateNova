/**
 * Malaysia — data.gov.my, the government open-data portal.
 *
 * Category A: the Malaysian government publishes this file itself, at a stable URL, with
 * no key, no registration and no crawl restriction. It is the weekly retail price the
 * Ministry of Finance sets, per litre in ringgit, and it goes back to 2017 — which also
 * gives the country a real history rather than one day of it.
 *
 * Two distinctions the file itself makes and this adapter keeps:
 *
 *   RON95 is one price for the whole country. RON97 is unsubsidised and also national.
 *   Diesel is *not* one price: `diesel` is Peninsular Malaysia and `diesel_eastmsia` is
 *   Sabah and Sarawak, which have been cheaper for years. Publishing one of them as "the
 *   national diesel price" would be a quiet lie, so the Peninsular figure is published
 *   with the region in its grade and the East Malaysian figure is named in the note.
 *
 * The subsidy columns (`ron95_budi95`, `ron95_skps`, `diesel_skds`, `diesel_budi`) are
 * programme prices for eligible groups, not the pump price. They are deliberately not
 * read: a subsidised rate for a lorry fleet is not what a reader at a pump pays.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { countryName } from '../countries.js'

const URL = 'https://storage.data.gov.my/commodities/fuelprice.csv'
const SOURCE_URL = 'https://data.gov.my/data-catalogue/fuelprice'

export const MY_DATA_GOV_META: SourceMeta = {
  id: 'my-data-gov',
  name: 'data.gov.my (Ministry of Finance)',
  home: SOURCE_URL,
  licence: 'CC BY 4.0',
  kind: 'Weekly national retail prices set by the Malaysian government, published as open data',
  tier: 1,
  category: 'A',
  covers: ['MY'],
  countries: 'Malaysia',
  fuels: 'RON95, RON97, diesel (Peninsular Malaysia and East Malaysia)',
  refreshMs: 6 * 60 * 60 * 1000,
  cadence: 'Weekly, published by the Ministry of Finance; the file is a full history from March 2017',
  official: true,
  note: 'Diesel is published for Peninsular Malaysia; Sabah and Sarawak have their own price. Subsidy-programme rates are not the pump price and are not read.',
}

type Row = Record<string, string>

/** A CSV with no quoted commas in the fields this file actually uses. */
function parseCsv(text: string): Row[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  if (lines.length < 2) return []
  const header = splitLine(lines[0])
  const rows: Row[] = []
  for (let index = 1; index < lines.length; index += 1) {
    const cells = splitLine(lines[index])
    if (cells.length !== header.length) continue
    const row: Row = {}
    for (let cell = 0; cell < header.length; cell += 1) row[header[cell]] = cells[cell]
    rows.push(row)
  }
  return rows
}

function splitLine(line: string): string[] {
  const out: string[] = []
  let current = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (char === ',' && !quoted) {
      out.push(current)
      current = ''
    } else {
      current += char
    }
  }
  out.push(current)
  return out
}

/** The newest `level` row: the file interleaves `level` and `change_weekly` series. */
function newestLevel(rows: Row[]): Row | null {
  let best: Row | null = null
  for (const row of rows) {
    if (row.series_type !== 'level') continue
    if (!row.date || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue
    if (!best || row.date > (best.date ?? '')) best = row
  }
  return best
}

function price(row: Row, key: string): number | null {
  const raw = row[key]
  if (raw === undefined || raw === '') return null
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : null
}

export function toObservations(text: string, retrievedAt: string): SourceObservation[] {
  const row = newestLevel(parseCsv(text))
  if (!row) return []

  const date = row.date
  const base = {
    country: 'MY',
    countryName: countryName('MY'),
    currency: 'MYR',
    unit: 'litre',
    pricePerLitre: null,
    definition: 'regulated' as const,
    source: MY_DATA_GOV_META.id,
    sourceUrl: SOURCE_URL,
    observedAt: null,
    effectiveDate: date,
    retrievedAt,
    official: true,
  }

  const out: SourceObservation[] = []
  const push = (fuel: SourceObservation['fuel'], grade: string, value: number | null) => {
    if (value === null) return
    out.push({ ...base, fuel, grade, price: value, pricePerLitre: value } as SourceObservation)
  }

  push('petrol_regular', 'RON95, retail price set weekly', price(row, 'ron95'))
  push('petrol_premium', 'RON97, retail price set weekly', price(row, 'ron97'))
  push('diesel', 'Diesel, Peninsular Malaysia', price(row, 'diesel'))

  return out
}

export const myDataGov: Provider = {
  meta: MY_DATA_GOV_META,
  async fetchAll(ctx: ProviderContext): Promise<SourceObservation[]> {
    const retrievedAt = new Date(ctx.now).toISOString()
    const text = await ctx.getText(URL)
    return toObservations(text, retrievedAt)
  },
}
