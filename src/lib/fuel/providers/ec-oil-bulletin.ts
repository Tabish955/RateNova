/**
 * European Union — Weekly Oil Bulletin, DG Energy.
 *
 * Category A. The Commission publishes, every week, the consumer prices for petroleum
 * products that each Member State reports under Commission Recommendation COM(2013) 8737.
 * That is an official national figure with a documented method, which is why it can carry
 * `official: true` where a crowd-sourced average could not. It is stored as
 * `national_average` all the same: nobody is obliged to sell at the reported price.
 *
 * The file is one sheet, small and stable in shape:
 *
 *   in EUR                          | Euro-super 95 (I) | Gas oil automobile (I) | ...
 *   2026-11-30                      | 1000 l            | 1000 l                 | ...
 *   Austria                         | 1,531.00          | 1,901.00               | ...
 *   ...
 *   CE/EC/EG EUR27_2020 (IV) ...    | 1,745.40          | 1,954.87               | ...
 *   CE/EC/EG Euro Area 20 (V) ...   | 1,824.83          | 2,011.74               | ...
 *
 * Two things in that shape are traps, and both are handled by name rather than by
 * position: the price date is in the row *below* the product headings, and the last two
 * rows are weighted averages, not countries. The brief is explicit that the EU-wide figure
 * must never be presented as a single EU price, so those rows are dropped and only real
 * countries are stored.
 *
 * Fuel oil columns are priced per tonne, so they are not read: every price here is per
 * litre, and converting a tonne of heavy fuel oil into a litre needs a density the file does
 * not publish.
 *
 * Licence: published by DG Energy. The data.europa.eu record (eu-oil-bulletin) marks the
 * access right as public and states no explicit licence, so this is used with attribution
 * and without the EU flag or the Commission logo, as the Commission's notice requires.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { countryName } from '../countries.js'
import { excelDay, readXlsxSheets, type SheetRows } from '../xlsx.js'

const DOCUMENT = 'https://energy.ec.europa.eu/document/download/264c2d0f-f161-4ea3-a777-78faae59bea0_en'
const SOURCE_URL = 'https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en'

/** The twenty-seven Member States, by the name the bulletin prints. */
export const EU_COUNTRIES: Record<string, string> = {
  Austria: 'AT',
  Belgium: 'BE',
  Bulgaria: 'BG',
  Croatia: 'HR',
  Cyprus: 'CY',
  Czechia: 'CZ',
  Denmark: 'DK',
  Estonia: 'EE',
  Finland: 'FI',
  France: 'FR',
  Germany: 'DE',
  Greece: 'GR',
  Hungary: 'HU',
  Ireland: 'IE',
  Italy: 'IT',
  Latvia: 'LV',
  Lithuania: 'LT',
  Luxembourg: 'LU',
  Malta: 'MT',
  Netherlands: 'NL',
  Poland: 'PL',
  Portugal: 'PT',
  Romania: 'RO',
  Slovakia: 'SK',
  Slovenia: 'SI',
  Spain: 'ES',
  Sweden: 'SE',
}

export const EU_CODES = Object.values(EU_COUNTRIES)

export const EC_OIL_BULLETIN_META: SourceMeta = {
  id: 'ec-oil-bulletin',
  name: 'European Commission Weekly Oil Bulletin',
  home: SOURCE_URL,
  licence: 'European Commission, DG Energy. The data.europa.eu record marks access as public and states no explicit licence; used with attribution and without the EU flag or logo.',
  kind: 'Weekly consumer prices reported by each Member State to the Commission, including tax',
  tier: 1,
  category: 'A',
  covers: EU_CODES,
  countries: 'EU member states',
  fuels: 'Euro-super 95, automotive gas oil (diesel), heating gas oil, LPG motor fuel',
  refreshMs: 12 * 60 * 60 * 1000,
  cadence: 'Weekly. Prices are dated the Monday they were collected and published on the Thursday, so the newest figure is a few days old by design',
  official: true,
  definition: 'national_average',
  note: 'National consumer prices including tax, reported by each Member State under COM(2013) 8737. The weighted EUR27 and euro-area averages in the same file are not countries and are not stored.',
}

type Columns = {
  date: string | null
  regular: number
  diesel: number
  heating: number
  lpg: number
}

/** A cell written as "1,531.00", "1531" or "1531.004" as a number in EUR per litre. */
function perLitre(cell: string): number | null {
  const cleaned = cell.replace(/[\s,]/g, '').replace(/[^0-9.-]/g, '')
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null
  const thousands = Number(cleaned)
  if (!Number.isFinite(thousands) || thousands <= 0) return null
  // The file is in EUR per 1000 litres. A figure below 100 would be euros per litre
  // already, which the Commission has never published, so it is refused rather than
  // stored a thousand times too large.
  if (thousands < 100) return null
  return Math.round((thousands / 1000) * 100_000) / 100_000
}

/** The day the prices belong to: the row beneath the headings holds it in the first cell. */
function priceDay(rows: SheetRows, headerRow: number): string | null {
  // One row above as well as two below: a hand-made sheet can put the date either side of
  // its headings, and reading both costs nothing.
  for (let index = Math.max(0, headerRow - 1); index < Math.min(rows.length, headerRow + 3); index += 1) {
    for (const cell of rows[index] ?? []) {
      const text = cell.trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
      const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
      if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
      // The Commission's own file stores this cell as a real Excel date, so what arrives
      // here is a serial number of days (46356), not anything that looks like a date. That
      // single line is the difference between a working source and a sweep that reports
      // "the bulletin does not state the day its prices belong to" while the day sits in
      // plain sight in A2.
      const serial = excelDay(text)
      if (serial) return serial
    }
  }
  return null
}

/**
 * Find the product headings.
 *
 * Position is not trusted: the columns are found by the words in them, because the
 * Commission reorders the sheet when it adds a product and a parser that counted columns
 * would then put heating oil in the diesel field.
 */
export function findColumns(rows: SheetRows): Columns | null {
  for (let index = 0; index < Math.min(rows.length, 12); index += 1) {
    const cells = rows[index].map((cell) => cell.trim().toLowerCase())
    const regular = cells.findIndex((cell) => /euro-?super|eurosuper/.test(cell))
    const diesel = cells.findIndex((cell) => /gas oil automobile|automotive gas oil|dieselkraftstoff/.test(cell))
    const heating = cells.findIndex((cell) => /chauffage|heating gas oil|heizöl/.test(cell))
    const lpg = cells.findIndex((cell) => /gpl|motor fuel.*lpg|lpg motor/.test(cell))
    if (regular < 0 && diesel < 0) continue
    return { date: priceDay(rows, index), regular, diesel, heating, lpg }
  }
  return null
}

export function toObservations(rows: SheetRows, retrievedAt: string): SourceObservation[] {
  const columns = findColumns(rows)
  if (!columns) {
    const seen = rows
      .slice(0, 3)
      .map((row) => row.slice(0, 6).join(' | '))
      .join(' // ')
    throw new Error(`unrecognised bulletin layout, first rows: ${seen.slice(0, 240)}`)
  }
  if (!columns.date) throw new Error('the bulletin does not state the day its prices belong to')

  const out: SourceObservation[] = []
  const observedAt = `${columns.date}T00:00:00.000Z`

  for (const row of rows) {
    const label = (row[0] ?? '').trim()
    const code = EU_COUNTRIES[label]
    // The weighted averages, the units row and any footnote all fail this test.
    if (!code) continue

    const push = (fuel: SourceObservation['fuel'], grade: string, column: number) => {
      if (column < 0) return
      const price = perLitre(row[column] ?? '')
      if (price === null) return
      out.push({
        country: code,
        countryName: countryName(code),
        fuel,
        grade,
        price,
        pricePerLitre: price,
        currency: 'EUR',
        unit: 'litre',
        definition: 'national_average',
        source: EC_OIL_BULLETIN_META.id,
        sourceUrl: SOURCE_URL,
        effectiveDate: null,
        observedAt,
        retrievedAt,
        official: true,
      } as SourceObservation)
    }

    push('petrol_regular', 'Euro-super 95, consumer price including tax', columns.regular)
    push('diesel', 'Automotive gas oil, consumer price including tax', columns.diesel)
    push('kerosene', 'Heating gas oil, consumer price including tax', columns.heating)
    push('lpg', 'LPG motor fuel, consumer price including tax', columns.lpg)
  }

  return out
}

export const ecOilBulletin: Provider = {
  meta: EC_OIL_BULLETIN_META,
  async fetchAll(ctx: ProviderContext): Promise<SourceObservation[]> {
    const retrievedAt = new Date(ctx.now).toISOString()
    if (!ctx.getBytes) throw new Error('this build cannot read spreadsheets: getBytes is missing')
    const bytes = await ctx.getBytes(DOCUMENT)
    const sheets = await readXlsxSheets(bytes)
    for (const sheet of sheets) {
      if (!findColumns(sheet.rows)) continue
      const observations = toObservations(sheet.rows, retrievedAt)
      if (observations.length > 0) return observations
    }
    throw new Error('the bulletin carried no country prices')
  },
}
