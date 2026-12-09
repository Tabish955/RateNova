import { describe, expect, it } from 'vitest'
import { toObservations as malaysia, MY_DATA_GOV_META } from '../lib/fuel/providers/my-data-gov'
import {
  toObservations as newZealand,
  newestFile,
  dayFromFileName,
  NZ_COMCOM_META,
  nzComcom,
} from '../lib/fuel/providers/nz-comcom'
import { readXlsx, readXlsxSheets, excelDay } from '../lib/fuel/xlsx'
import { toObservations as europe, EC_OIL_BULLETIN_META, EU_CODES } from '../lib/fuel/providers/ec-oil-bulletin'
import { providersForCountry, PROVIDER_META } from '../lib/fuel/providers'
import type { SourceObservation } from '../lib/fuel/types'

/**
 * The two government sources, parsed from the real file shapes.
 *
 * The fixtures below are the real headers and row layouts: the CSV that
 * `storage.data.gov.my/commodities/fuelprice.csv` actually serves, and an XLSX built to the
 * Commission's published column headings. What is being pinned is not the numbers but the
 * reading: which column is the pump price, which rows are changes rather than levels,
 * which of the two Malaysian diesel prices is published, and that a cost column can never
 * be mistaken for one.
 */

const RETRIEVED = '2026-12-10T09:00:00Z'

const MALAYSIA_CSV = `series_type,date,ron95,ron97,diesel,diesel_eastmsia,ron95_budi95,ron95_skps,diesel_skds,diesel_budi
level,2026-11-19,2.05,2.60,2.15,2.05,,,,
level,2026-11-26,2.05,2.60,2.15,2.05,,,,
level,2026-12-03,2.05,2.55,2.10,2.00,,,,
change_weekly,2026-12-03,0.0,-0.05,-0.05,-0.05,0.0,0.0,0.0,0.0
level,2026-12-10,2.05,2.50,2.10,2.00,1.99,2.05,2.10,2.15
`

/**
 * Build a real XLSX in the test.
 *
 * Entries are stored rather than deflated, which keeps the test free of a compressor while
 * still exercising the parts that matter: the zip directory, the local headers, shared
 * strings, column references that skip cells, and the namespace prefix Excel writes.
 */
function cellXml(cell: string, reference: string, prefix: string, shared?: string[]): string {
  const tag = (name: string) => (prefix ? `${prefix}:${name}` : name)
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  if (/^-?[0-9.]+$/.test(cell)) return `<${tag('c')} r="${reference}"><${tag('v')}>${cell}</${tag('v')}></${tag('c')}>`
  const position = shared ? shared.indexOf(cell) : -1
  if (position >= 0)
    return `<${tag('c')} r="${reference}" t="s"><${tag('v')}>${position}</${tag('v')}></${tag('c')}>`
  return `<${tag('c')} r="${reference}" t="inlineStr"><${tag('is')}><${tag('t')}>${escape(cell)}</${tag('t')}></${tag('is')}></${tag('c')}>`
}

function columnName(index: number): string {
  let name = ''
  let rest = index + 1
  while (rest > 0) {
    const digit = (rest - 1) % 26
    name = String.fromCharCode(65 + digit) + name
    rest = Math.floor((rest - 1) / 26)
  }
  return name
}

function sheetXml(rows: string[][], prefix = '', shared?: string[]): string {
  const tag = (name: string) => (prefix ? `${prefix}:${name}` : name)
  const body = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((cell, cellIndex) => cellXml(cell, `${columnName(cellIndex)}${rowIndex + 1}`, prefix, shared))
        .join('')
      return `<${tag('row')} r="${rowIndex + 1}">${cells}</${tag('row')}>`
    })
    .join('')
  const xmlns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>'
  return `${declaration}<${tag('worksheet')} xmlns${prefix ? `:${prefix}` : ''}="${xmlns}"><${tag('sheetData')}>${body}</${tag('sheetData')}></${tag('worksheet')}>`
}

/** A zip with stored entries: no compressor, but the same directory a real file has. */
function zip(files: Array<[string, string]>): Uint8Array {
  const chunks: number[] = []
  const central: number[] = []
  const u16 = (value: number) => [value & 0xff, (value >> 8) & 0xff]
  const u32 = (value: number) => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff]

  for (const [name, text] of files) {
    const data = Array.from(new TextEncoder().encode(text))
    const encoded = Array.from(new TextEncoder().encode(name))
    const offset = chunks.length
    chunks.push(
      ...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(data.length), ...u32(data.length),
      ...u16(encoded.length), ...u16(0), ...encoded, ...data,
    )
    central.push(
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(data.length), ...u32(data.length),
      ...u16(encoded.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
      ...encoded,
    )
  }

  const directoryOffset = chunks.length
  return new Uint8Array([
    ...chunks,
    ...central,
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length),
    ...u32(central.length), ...u32(directoryOffset), ...u16(0),
  ])
}

function xlsx(rows: string[][], options: { prefix?: string; shared?: string[] } = {}): Uint8Array {
  const prefix = options.prefix ?? ''
  const files: Array<[string, string]> = [['xl/worksheets/sheet1.xml', sheetXml(rows, prefix, options.shared)]]
  if (options.shared) {
    const tag = (name: string) => (prefix ? `${prefix}:${name}` : name)
    const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    files.push([
      'xl/sharedStrings.xml',
      `<?xml version="1.0" encoding="UTF-8"?><${tag('sst')} xmlns${prefix ? `:${prefix}` : ''}="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${options.shared
        .map((text) => `<${tag('si')}><${tag('t')}>${escape(text)}</${tag('t')}></${tag('si')}>`)
        .join('')}</${tag('sst')}>`,
    ])
  }
  return zip(files)
}

/** A workbook of several named sheets, wired the way Excel wires them. */
function xlsxWorkbook(sheets: Array<{ name: string; rows: string[][]; path?: string }>): Uint8Array {
  const files: Array<[string, string]> = []
  const workbookSheets: string[] = []
  const relationships: string[] = []
  sheets.forEach((sheet, index) => {
    // Real workbooks often name the part after the sheet, not after its position.
    const path = sheet.path ?? `worksheets/sheet${index + 1}.xml`
    files.push([`xl/${path}`, sheetXml(sheet.rows, '')])
    workbookSheets.push(`<sheet name="${sheet.name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    relationships.push(
      `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${path}"/>`,
    )
  })
  files.push([
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets.join('')}</sheets></workbook>`,
  ])
  files.push([
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}</Relationships>`,
  ])
  return zip(files)
}

/** The Commission's real headings and row shape, with blank rows above them. */
const NZ_SHEET = [
  ['', '', '', ''],
  ['', '', '', ''],
  ['DATE', 'FUEL_TYPE', 'REFINED_COSTS', 'RETAIL_PRICES_AVG'],
  ['18/07/2026', '91', '240', '295'],
  ['18/07/2026', '95', '248', '315'],
  ['18/07/2026', 'Diesel', '180', '245'],
  ['10/11/2026', '91', '300', '330'],
  ['10/11/2026', '95', '330', '360'],
  ['10/11/2026', 'Diesel', '260', '290'],
  ['24/11/2026', '91', '252', '325'],
  ['24/11/2026', '95', '260', '345'],
  ['24/11/2026', 'Diesel', '230', '295'],
]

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

describe('New Zealand, from the Commerce Commission spreadsheet', () => {
  const rows = byFuel(newZealand(NZ_SHEET, RETRIEVED, '2026-11-24'))

  it('reads the long table: newest day per fuel, cents to dollars, three fuels', () => {
    expect(rows.petrol_regular.price).toBeCloseTo(3.25, 4)
    expect(rows.petrol_premium.price).toBeCloseTo(3.45, 4)
    expect(rows.diesel.price).toBeCloseTo(2.95, 4)
    for (const row of Object.values(rows)) {
      expect(row.currency).toBe('NZD')
      expect(row.unit).toBe('litre')
      expect(row.pricePerLitre).toBeCloseTo(row.price, 6)
      expect(row.observedAt).toBe('2026-11-24T00:00:00.000Z')
    }
  })

  it('never reads the refined cost column as a retail price', () => {
    // 252 is the refined cost on the same row and one column to the left of the price.
    expect(rows.petrol_regular.price).not.toBeCloseTo(2.52, 4)
    expect(rows.diesel.price).not.toBeCloseTo(2.3, 4)
    expect(rows.petrol_regular.grade).toContain('national mean')
  })

  it('reads day/month/year dates the way the file writes them', () => {
    // 24/11/2026 is 24 November, not 11 month 24.
    expect(rows.diesel.observedAt).toBe('2026-11-24T00:00:00.000Z')
  })

  it('is a national average published by a regulator, not a price anyone is obliged to charge', () => {
    expect(NZ_COMCOM_META.category).toBe('B')
    expect(NZ_COMCOM_META.tier).toBe(2)
    expect(rows.petrol_regular.definition).toBe('national_average')
    expect(NZ_COMCOM_META.official).toBe(false)
  })

  it('refuses a layout it cannot identify instead of guessing at columns', () => {
    expect(() => newZealand([['Something else'], ['1', '2', '3']], RETRIEVED, null)).toThrow(
      /unrecognised sheet layout/,
    )
  })

  it('ignores a fuel label it does not publish, and days with no price', () => {
    const mixed = [
      ['DATE', 'FUEL_TYPE', 'REFINED_COSTS', 'RETAIL_PRICES_AVG'],
      ['24/11/2026', '98', '260', '355'],
      ['25/11/2026', '91', '252', ''],
      ['24/11/2026', '91', '252', '325'],
    ]
    const out = byFuel(newZealand(mixed, RETRIEVED, null))
    expect(Object.keys(out)).toEqual(['petrol_regular'])
    expect(out.petrol_regular.price).toBeCloseTo(3.25, 4)
  })

  it('finds the newest spreadsheet linked from the reports page', () => {
    const page = `
      <a href="/assets/Uploads/Fuel-price-monitoring-Data-to-12-November-2026.xlsx">old</a>
      <a href="/assets/Uploads/Fuel-price-monitoring-Data-to-24-November-2026.xlsx">new</a>
      <a href="/assets/Uploads/Fuel-price-monitoring-20-August-2026.pdf">pdf</a>`
    const file = newestFile(page)
    expect(file?.day).toBe('2026-11-24')
    expect(file?.url).toBe(
      'https://www.comcom.govt.nz/assets/Uploads/Fuel-price-monitoring-Data-to-24-November-2026.xlsx',
    )
    expect(newestFile('<a href="/nothing-here.pdf">x</a>')).toBeNull()
  })

  it('reads the day out of the file name rather than trusting the clock', () => {
    expect(dayFromFileName('Fuel-price-monitoring-Data-to-24-November-2026')).toBe('2026-11-24')
    expect(dayFromFileName('Fuel-price-monitoring-Data-to-1-May-2027')).toBe('2027-05-01')
  })
})

describe('fetching the Commission file end to end', () => {
  const PAGE = '<a href="/assets/Uploads/Fuel-price-monitoring-Data-to-24-November-2026.xlsx">xlsx</a>'

  it('skips the chart sheet and reads the dated table on the sheet after it', async () => {
    // The published file opens on a sheet of chart numbers with no dates or fuel labels.
    const bytes = xlsxWorkbook([
      {
        name: 'Chart',
        rows: [
          ['', '', '197.4', '258.7'],
          ['', '', '202.7', '275.4'],
        ],
      },
      { name: 'Data', rows: NZ_SHEET },
    ])

    const out = await nzComcom.fetchAll({
      now: Date.parse('2026-12-10T00:00:00Z'),
      today: '2026-12-10',
      getJson: async () => ({}),
      getText: async () => PAGE,
      getBytes: async () => bytes,
    })

    const rows = byFuel(out)
    expect(rows.petrol_regular.price).toBeCloseTo(3.25, 4)
    expect(rows.diesel.price).toBeCloseTo(2.95, 4)
    expect(rows.diesel.observedAt).toBe('2026-11-24T00:00:00.000Z')
  })

  it('names the sheets it looked at when none of them holds the table', async () => {
    const bytes = xlsxWorkbook([{ name: 'Chart', rows: [['', '', '197.4']] }])
    await expect(
      nzComcom.fetchAll({
        now: Date.parse('2026-12-10T00:00:00Z'),
        today: '2026-12-10',
        getJson: async () => ({}),
        getText: async () => PAGE,
        getBytes: async () => bytes,
      }),
    ).rejects.toThrow(/no worksheet carried the price table: Chart/)
  })

  it('re-reads the reports page when a remembered file name stops working', async () => {
    let asked = 0
    const out = await nzComcom.fetchAll({
      now: Date.parse('2026-12-10T00:00:00Z'),
      today: '2026-12-10',
      getJson: async () => ({}),
      getText: async () => {
        asked += 1
        return PAGE
      },
      // The first remembered name 404s, which is how a new fortnight is noticed.
      getBytes: async () => {
        throw new Error('Request failed with status 404')
      },
    }).catch((error: Error) => error)
    expect(String(out)).toMatch(/404|no worksheet/)
    expect(asked).toBeGreaterThan(0)
  })
})

describe('reading a spreadsheet', () => {
  it('refuses an oversized archive before attempting to parse it', async () => {
    await expect(readXlsxSheets(new Uint8Array(8 * 1024 * 1024 + 1))).rejects.toThrow(/compressed-size limit/)
  })

  it('reads an XLSX written with a namespace prefix and skipped cells', async () => {
    const rows = await readXlsx(
      xlsx(
        [
          ['Date', '', 'Retail price (91)'],
          ['2026-11-24', '', '325'],
        ],
        { prefix: 'x' },
      ),
    )
    expect(rows[0]).toEqual(['Date', '', 'Retail price (91)'])
    // A cell reference of C2 lands in column 3, so the gap stays a gap.
    expect(rows[1]).toEqual(['2026-11-24', '', '325'])
  })

  it('finds sheets whose parts are named after their contents', async () => {
    const sheets = await readXlsxSheets(
      xlsxWorkbook([
        { name: 'Chart data', rows: [['', '', '197.4']], path: 'worksheets/Chart data.xml' },
        { name: 'Prices', rows: [['DATE', 'FUEL_TYPE', 'RETAIL_PRICES_AVG']], path: 'worksheets/Prices.xml' },
      ]),
    )
    // `sheet1.xml` is only the default name. A file that names its parts otherwise used to
    // look like a workbook with one sheet of chart numbers in it.
    expect(sheets.map((sheet) => sheet.name)).toEqual(['Chart data', 'Prices'])
  })

  it('names the sheets it found', async () => {
    const sheets = await readXlsxSheets(
      xlsxWorkbook([
        { name: 'Chart', rows: [['a']] },
        { name: 'Data', rows: [['b']] },
      ]),
    )
    expect(sheets.map((sheet) => sheet.name)).toEqual(['Chart', 'Data'])
  })

  it('reads shared strings in a workbook that prefixes every element', async () => {
    const rows = await readXlsx(
      xlsx([['DATE', 'FUEL_TYPE'], ['24/11/2026', 'Diesel']], { prefix: 'x', shared: ['DATE', 'FUEL_TYPE'] }),
    )
    // Numbers survived while every string disappeared when the prefix was left on, which
    // looked exactly like a worksheet that held no table.
    expect(rows[0]).toEqual(['DATE', 'FUEL_TYPE'])
  })

  it('reads shared strings, which is how Excel stores the headings', async () => {
    const rows = await readXlsx(xlsx([['Date', 'Price'], ['2026-11-24', '325']], { shared: ['Date', 'Price'] }))
    expect(rows[0]).toEqual(['Date', 'Price'])
  })

  it('turns an Excel date serial into the day it stands for', () => {
    expect(excelDay('46350')).toBe('2026-11-24')
    expect(excelDay('Date')).toBeNull()
    expect(excelDay('12')).toBeNull()
  })
})

/**
 * The bulletin's real shape, trimmed to three countries and one average row.
 *
 * The headings are printed in three languages in one cell, the units sit in the row below
 * the headings, and the price date sits in the first cell of that same row. The last row is
 * a weighted average, not a country, and must never reach the store.
 */
const EU_ROWS = [
  [
    'in EUR',
    'Euro-super 95  (I)',
    'Gas oil automobile Automotive gas oil Dieselkraftstoff (I)',
    'Gas oil de chauffage Heating gas oil Heizöl (II)',
    'Fuel oil - Schweres Heizöl (III) Soufre',
    'GPL pour moteur LPG motor fuel',
  ],
  // The day is a real Excel date in the Commission's file, so it arrives as a serial number
  // of days: 46356 is 2026-11-30. A hand-typed ISO string here would hide exactly the bug
  // that production found.
  ['46356', '1000 l', '1000 l', '1000 l', 't', '1000 l'],
  ['Austria', '1,531.00', '1,901.00', '1,644.65', '', ''],
  ['Spain', '1,497.17', '1,731.46', '1,312.63', '761.18', '1,142.30'],
  ['Sweden', '1,324.34', '1,784.99', '1,616.10', '951.66', ''],
  [
    'CE/EC/EG EUR27_2020 (IV) Moyenne pondérée Weighted average Gewichteter Durchschnitt',
    '1,745.40',
    '1,954.87',
    '1,540.36',
    '764.81',
    '943.91',
  ],
]

describe('the European Union, from the Weekly Oil Bulletin', () => {
  const rows = europe(EU_ROWS, RETRIEVED)

  it('reads the price date out of an Excel serial, which is how the file stores it', () => {
    expect(rows[0].observedAt).toBe('2026-11-30T00:00:00.000Z')
  })
  const find = (country: string, fuel: string) =>
    rows.find((row) => row.country === country && row.fuel === fuel)

  it('reads euros per thousand litres as euros per litre', () => {
    expect(find('ES', 'petrol_regular')?.price).toBeCloseTo(1.49717, 5)
    expect(find('ES', 'diesel')?.price).toBeCloseTo(1.73146, 5)
    for (const row of rows) {
      expect(row.currency).toBe('EUR')
      expect(row.unit).toBe('litre')
      expect(row.pricePerLitre).toBeCloseTo(row.price, 6)
    }
  })

  it('dates every price with the day the bulletin declares, not the day it was fetched', () => {
    for (const row of rows) expect(row.observedAt).toBe('2026-11-30T00:00:00.000Z')
  })

  it('never stores the weighted average as a country', () => {
    expect(rows.some((row) => /EUR27|Euro Area|CE\/EC/u.test(row.countryName))).toBe(false)
    expect(new Set(rows.map((row) => row.country))).toEqual(new Set(['AT', 'ES', 'SE']))
    // 1,745.40 is the EU-27 average and must not appear as anybody's price.
    expect(rows.some((row) => Math.abs(row.price - 1.7454) < 0.00001)).toBe(false)
  })

  it('maps each column to the fuel it actually is', () => {
    expect(find('ES', 'diesel')?.grade).toContain('Automotive gas oil')
    expect(find('ES', 'kerosene')?.grade).toContain('Heating gas oil')
    expect(find('ES', 'lpg')?.price).toBeCloseTo(1.1423, 5)
    // Fuel oil is sold by the tonne and is not read at all.
    expect(find('ES', 'other')).toBeUndefined()
  })

  it('skips a country with no figure for a product rather than inventing one', () => {
    expect(find('AT', 'lpg')).toBeUndefined()
    expect(find('SE', 'lpg')).toBeUndefined()
    expect(find('AT', 'petrol_regular')?.price).toBeCloseTo(1.531, 5)
  })

  it('is category A, covers the twenty-seven, and says it is an average', () => {
    expect(EC_OIL_BULLETIN_META.category).toBe('A')
    expect(EC_OIL_BULLETIN_META.tier).toBe(1)
    expect(EU_CODES).toHaveLength(27)
    expect(new Set(EU_CODES).size).toBe(27)
    expect(find('ES', 'petrol_regular')?.definition).toBe('national_average')
    expect(EC_OIL_BULLETIN_META.note).toMatch(/not countries and are not stored/)
  })

  it('refuses a layout it cannot read instead of guessing', () => {
    expect(() => europe([['nothing', 'useful']], RETRIEVED)).toThrow(/unrecognised bulletin layout/)
  })
})

describe('routing a country to its sources', () => {
  it('sends Malaysia to the government file first and New Zealand to the Commission', () => {
    expect(providersForCountry('MY')[0].meta.id).toBe('my-data-gov')
    expect(providersForCountry('NZ')[0].meta.id).toBe('nz-comcom')
  })

  it('does not run a country-specific source for a country it does not cover', () => {
    const ids = providersForCountry('DE').map((provider) => provider.meta.id)
    expect(ids).not.toContain('my-data-gov')
    expect(ids).not.toContain('nz-comcom')
    // The worldwide aggregator still answers, because that is the only thing it is for.
    expect(ids).toContain('openvan')
  })

  it('gives every admitted source a category', () => {
    for (const meta of PROVIDER_META) {
      expect(['A', 'B', 'C', 'D', 'E']).toContain(meta.category)
    }
  })
})
