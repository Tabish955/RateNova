/**
 * New Zealand — Commerce Commission, fortnightly fuel price monitoring.
 *
 * This replaces the MBIE weekly CSV, which cannot be read any more: around 20 May 2026
 * mbie.govt.nz put its whole domain behind an Imperva JavaScript challenge. The deployment
 * gets a 403 and a browser gets a 200, and the same wall fronts the data.govt.nz and
 * figure.nz copies. Solving that challenge is not something this project is going to do, so
 * the source is recorded as blocked rather than quietly retried forever.
 *
 * The Commission is the regulator for fuel under the Fuel Industry Act 2020 and publishes
 * the same national picture in its fortnightly monitoring report, as a 31 KB spreadsheet
 * with no wall in front of it. Its own note on the figure says what it is:
 *
 *   "New Zealand national mean fuel prices, inclusive of excise, ETS, and 15% GST.
 *    These are subject to revision including for historical data. Source: Gaspy."
 *
 * So this is category B, not A: the Commission publishes it, but the prices are
 * crowd-sourced from service stations by a third party and averaged. It is a national mean
 * of market prices, not a price anyone is obliged to charge, which is why it is stored as
 * `national_average` with `official: false` and can never outvote a regulated price.
 *
 * Numbers in the file are NZ cents per litre. They are divided by 100 and stored as dollars
 * per litre, like every other price here. The reporting period is a fortnight, so the
 * figure is shown with the date it refers to and not as a live price.
 *
 * Licence: CC BY 4.0 (New Zealand), stated on the Commission's site.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { countryName } from '../countries.js'
import { excelDay, readXlsxSheets, type SheetRows } from '../xlsx.js'

const REPORTS = 'https://www.comcom.govt.nz/regulated-industries/fuel/quarterly-monitoring-reports/'
const ASSET_ROOT = 'https://www.comcom.govt.nz'
const FILE = /\/assets\/Uploads\/(Fuel-price-monitoring-Data-to-[0-9]{1,2}-[A-Za-z]+-[0-9]{4})\.xlsx/g

export const NZ_COMCOM_META: SourceMeta = {
  id: 'nz-comcom',
  name: 'Commerce Commission fuel price monitoring',
  home: REPORTS,
  licence: 'CC BY 4.0 (New Zealand)',
  kind: 'Regulator-published national mean of crowd-sourced station prices, fortnightly',
  tier: 2,
  category: 'B',
  covers: ['NZ'],
  countries: 'New Zealand',
  fuels: 'Regular 91, Premium 95, Diesel',
  refreshMs: 12 * 60 * 60 * 1000,
  cadence: 'Fortnightly, published with each monitoring report',
  official: false,
  definition: 'national_average',
  note: 'A national mean of station prices sourced from Gaspy, inclusive of excise, ETS and GST. Revised retrospectively, so it is a reported average rather than a notified price.',
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

/** `24-November-2026` from the file name, as an ISO day. */
export function dayFromFileName(name: string): string | null {
  const match = /Data-to-([0-9]{1,2})-([A-Za-z]+)-([0-9]{4})/.exec(name)
  if (!match) return null
  const month = MONTHS.indexOf(match[2].toLowerCase())
  if (month < 0) return null
  const day = match[1].padStart(2, '0')
  return `${match[3]}-${String(month + 1).padStart(2, '0')}-${day}`
}

/** The newest report file linked from the reports page. */
export function newestFile(page: string): { url: string; day: string | null } | null {
  let best: { url: string; day: string | null } | null = null
  for (const match of page.matchAll(FILE)) {
    const day = dayFromFileName(match[1])
    if (!day) continue
    if (!best || (best.day ?? '') < day) best = { url: `${ASSET_ROOT}/assets/Uploads/${match[1]}.xlsx`, day }
  }
  return best
}

/** Any date the Commission might print: an Excel serial, an ISO day, or day/month/year. */
function asDay(cell: string): string | null {
  const text = cell.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10)
  const serial = excelDay(text)
  if (serial) return serial
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  return null
}

/**
 * A cell as dollars per litre.
 *
 * The Commission publishes cents per litre, so the number in the sheet is divided by 100.
 * A retail price in New Zealand has never been below 50 cents a litre, which makes the
 * magnitude a reliable way to tell cents from dollars without trusting a header that may
 * have been retyped. Anything outside a plausible range is refused rather than stored.
 */
function dollars(cell: string): number | null {
  const value = Number(cell.replace(/[^0-9.-]/g, ''))
  if (!Number.isFinite(value) || value <= 0 || value > 1_000) return null
  const perLitre = value > 50 ? value / 100 : value
  return Math.round(perLitre * 10_000) / 10_000
}

/**
 * One row of the sheet, which is long rather than wide: a day, a fuel, a cost and a price.
 *
 *   DATE       FUEL_TYPE   REFINED_COSTS   RETAIL_PRICES_AVG
 *   1/02/2026  91          197.4           258.7
 *   1/02/2026  95          202.7           275.4
 *   1/02/2026  Diesel      129.1           188.3
 *
 * Dates are day/month/year and prices are NZ cents per litre. Only the retail column is
 * read: the refined cost sits on the same row and is an input cost, not a pump price.
 */
type Layout = { date: number; fuel: number; retail: number }

const FUELS: Array<{ pattern: RegExp; fuel: SourceObservation['fuel']; grade: string }> = [
  { pattern: /^91\b|regular/, fuel: 'petrol_regular', grade: 'Regular 91, national mean including tax' },
  { pattern: /^95\b|premium/, fuel: 'petrol_premium', grade: 'Premium 95, national mean including tax' },
  { pattern: /diesel/, fuel: 'diesel', grade: 'Diesel, national mean including tax' },
]

/**
 * Find the header row and the three columns that matter.
 *
 * The sheet opens with a chart's worth of numbers and blank rows, so the header is located
 * by its words rather than by its position. A file whose header cannot be identified is
 * refused with what the first rows actually contained: guessing would put the refined cost
 * into the price field, and that is the one mistake this parser must not make.
 */
export function findLayout(rows: SheetRows): Layout | null {
  for (let index = 0; index < Math.min(rows.length, 60); index += 1) {
    const cells = rows[index].map((cell) => cell.trim().toLowerCase())
    const date = cells.findIndex((cell) => cell === 'date' || cell.startsWith('date'))
    const fuel = cells.findIndex((cell) => /fuel/.test(cell))
    const retail = cells.findIndex(
      (cell) => /retail|price/.test(cell) && /avg|average|price/.test(cell) && !/cost/.test(cell),
    )
    if (date >= 0 && fuel >= 0 && retail >= 0) return { date, fuel, retail }
  }
  return null
}

/** The newest day on which each fuel has a retail price in a plausible range. */
function newestByFuel(rows: SheetRows, layout: Layout): Map<string, { day: string; value: string }> {
  const newest = new Map<string, { day: string; value: string }>()
  for (const row of rows) {
    const day = asDay(row[layout.date] ?? '')
    if (!day) continue
    const label = (row[layout.fuel] ?? '').trim().toLowerCase()
    const kind = FUELS.find((entry) => entry.pattern.test(label))
    if (!kind) continue
    const raw = row[layout.retail] ?? ''
    if (dollars(raw) === null) continue
    const held = newest.get(kind.fuel)
    if (!held || held.day < day) newest.set(kind.fuel, { day, value: raw })
  }
  return newest
}

export function toObservations(rows: SheetRows, retrievedAt: string, fallbackDay: string | null): SourceObservation[] {
  const layout = findLayout(rows)
  if (!layout) {
    const seen = rows
      .filter((row) => row.some((cell) => cell.trim() !== ''))
      .slice(0, 4)
      .map((row) => row.slice(0, 5).join(' | '))
      .join(' // ')
    throw new Error(`unrecognised sheet layout, first non-empty rows: ${seen.slice(0, 240)}`)
  }

  const newest = newestByFuel(rows, layout)
  const out: SourceObservation[] = []

  for (const kind of FUELS) {
    const found = newest.get(kind.fuel)
    if (!found) continue
    const price = dollars(found.value)
    if (price === null) continue
    const day = found.day ?? fallbackDay
    if (!day) continue
    out.push({
      country: 'NZ',
      countryName: countryName('NZ'),
      currency: 'NZD',
      unit: 'litre',
      price: price,
      pricePerLitre: price,
      definition: 'national_average',
      source: NZ_COMCOM_META.id,
      sourceUrl: REPORTS,
      grade: kind.grade,
      fuel: kind.fuel,
      effectiveDate: null,
      observedAt: `${day}T00:00:00.000Z`,
      retrievedAt,
      official: false,
    } as SourceObservation)
  }

  return out
}

/**
 * The file found last time, per instance.
 *
 * Resolving the newest file costs a page request, and the file changes once a fortnight, so
 * a sweep a minute later should not pay for the lookup again. A cached name that stops
 * working is dropped and the page is read once more, which is how a new fortnight is
 * picked up without waiting for the instance to be replaced.
 */
let cached: { url: string; day: string | null } | null = null

export const nzComcom: Provider = {
  meta: NZ_COMCOM_META,
  async fetchAll(ctx: ProviderContext): Promise<SourceObservation[]> {
    const retrievedAt = new Date(ctx.now).toISOString()
    if (!ctx.getBytes) throw new Error('this build cannot read spreadsheets: getBytes is missing')
    const getBytes = ctx.getBytes

    let file = cached
    let bytes: Uint8Array | null = null
    if (file) {
      try {
        bytes = await getBytes(file.url)
      } catch {
        cached = null
        file = null
      }
    }

    if (!file || !bytes) {
      const page = await ctx.getText(REPORTS)
      file = newestFile(page)
      if (!file) throw new Error('no Fuel-price-monitoring spreadsheet linked from the reports page')
      bytes = await getBytes(file.url)
      cached = file
    }

    const sheets = await readXlsxSheets(bytes)
    // The file opens on a sheet of chart numbers; the dated table is on another one. The
    // sheet that has the headings is the sheet, wherever it happens to sit.
    const tried: string[] = []
    for (const sheet of sheets) {
      if (!findLayout(sheet.rows)) {
        tried.push(sheet.name)
        continue
      }
      const observations = toObservations(sheet.rows, retrievedAt, file.day)
      if (observations.length > 0) return observations
      tried.push(`${sheet.name} (no priced rows)`)
    }
    throw new Error(`no worksheet carried the price table: ${tried.join(', ') || 'none found'}`)
  },
}
