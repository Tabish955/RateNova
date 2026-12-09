/**
 * New Zealand — Ministry of Business, Innovation and Employment.
 *
 * Category B: the government publishes the national average, but the observations under it
 * come from retail importer data that MBIE collects, not from a price the government sets.
 * That is exactly the distinction the brief asks for, and it is why this provider is tier 2
 * and carries `definition: 'national_average'` rather than `'regulated'`: an average of what
 * importers charge is not a price anyone is obliged to honour.
 *
 * The file is a long table — one row per week, fuel and variable — in NZD cents per litre:
 *
 *   "Week","Date","Fuel","Variable","Value","Unit","Status"
 *   "2004w17",2004-04-23,"Diesel","Adjusted retail price",67.5,"NZD c/L","Final"
 *
 * The variable read here is *Adjusted retail price*: MBIE's own national retail figure.
 * "Board price" is the pre-adjustment price and "Importer cost" is not a retail price at
 * all, so neither is used. Cents are divided by 100 to store dollars per litre, because
 * every other price in this project is in the currency's own unit.
 *
 * Licence: CC BY 4.0 New Zealand, stated on the page that serves the file.
 */

import type { Provider, ProviderContext } from './types.js'
import type { SourceMeta, SourceObservation } from '../types.js'
import { countryName } from '../countries.js'

const URL = 'https://www.mbie.govt.nz/assets/Data-Files/Energy/Weekly-fuel-price-monitoring/weekly-table.csv'
const SOURCE_URL =
  'https://www.mbie.govt.nz/building-and-energy/energy-and-natural-resources/energy-statistics-and-modelling/energy-statistics/weekly-fuel-price-monitoring'

export const NZ_MBIE_META: SourceMeta = {
  id: 'nz-mbie',
  name: 'MBIE weekly fuel price monitoring',
  home: SOURCE_URL,
  licence: 'CC BY 4.0 (New Zealand)',
  kind: 'Government-published weekly national average retail prices, from data MBIE collects',
  tier: 2,
  category: 'B',
  covers: ['NZ'],
  countries: 'New Zealand',
  fuels: 'Regular petrol, premium petrol, diesel',
  refreshMs: 12 * 60 * 60 * 1000,
  cadence: 'Weekly, published on a Wednesday for the week ended the previous Friday',
  official: false,
  note: 'A national average published by a government, computed from importer data: it is not a regulated price and no station is obliged to match it.',
}

/** Which fuel names in the file map to which catalogue key. */
const FUEL_MAP: Record<string, { fuel: SourceObservation['fuel']; grade: string }> = {
  'Regular Petrol': { fuel: 'petrol_regular', grade: 'Regular petrol, national average retail' },
  'Premium Petrol 95R': { fuel: 'petrol_premium', grade: 'Premium petrol 95R, national average retail' },
  Diesel: { fuel: 'diesel', grade: 'Diesel, national average retail' },
}

const VARIABLE = 'Adjusted retail price'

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

export function toObservations(text: string, retrievedAt: string): SourceObservation[] {
  const lines = text.split(/\r?\n/)
  if (lines.length < 2) return []

  const header = splitLine(lines[0]).map((cell) => cell.trim().replace(/^"|"$/g, ''))
  const at = (name: string) => header.indexOf(name)
  const iDate = at('Date')
  const iFuel = at('Fuel')
  const iVariable = at('Variable')
  const iValue = at('Value')
  const iUnit = at('Unit')
  const iStatus = at('Status')
  if (iDate < 0 || iFuel < 0 || iVariable < 0 || iValue < 0) return []

  // Keep the newest row per fuel. The file is chronological, but sorting on the date
  // rather than trusting the order is the difference between working and not.
  const newest = new Map<string, { date: string; value: number }>()
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line || !line.includes(VARIABLE)) continue
    const cells = splitLine(line).map((cell) => cell.trim().replace(/^"|"$/g, ''))
    const fuel = cells[iFuel]
    if (!fuel || !FUEL_MAP[fuel]) continue
    if (cells[iVariable] !== VARIABLE) continue
    if (iStatus >= 0 && cells[iStatus] === 'Provisional' && false) continue // provisional values are still the published figure
    if (iUnit >= 0 && !/c\/L/i.test(cells[iUnit])) continue
    const date = cells[iDate]
    const value = Number(cells[iValue])
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !Number.isFinite(value) || value <= 0) continue
    const held = newest.get(fuel)
    if (!held || date > held.date) newest.set(fuel, { date, value })
  }

  const out: SourceObservation[] = []
  for (const [fuelName, priced] of newest) {
    const mapped = FUEL_MAP[fuelName]
    // Cents per litre to dollars per litre, rounded to four places — the file's own
    // precision is one decimal of a cent.
    const perLitre = Math.round((priced.value / 100) * 10_000) / 10_000
    out.push({
      country: 'NZ',
      countryName: countryName('NZ'),
      fuel: mapped.fuel,
      grade: mapped.grade,
      price: perLitre,
      currency: 'NZD',
      unit: 'litre',
      pricePerLitre: perLitre,
      definition: 'national_average',
      source: NZ_MBIE_META.id,
      sourceUrl: SOURCE_URL,
      observedAt: null,
      effectiveDate: priced.date,
      retrievedAt,
      official: false,
    })
  }
  return out
}

export const nzMbie: Provider = {
  meta: NZ_MBIE_META,
  async fetchAll(ctx: ProviderContext): Promise<SourceObservation[]> {
    const retrievedAt = new Date(ctx.now).toISOString()
    const text = await ctx.getText(URL)
    return toObservations(text, retrievedAt)
  },
}
