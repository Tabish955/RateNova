import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

/**
 * The fuel pages, as a visitor uses them.
 *
 * Everything the page needs comes from the API this project actually serves, so the
 * stub below answers the same envelopes the handlers return. Two of them matter to the
 * shape of the feature: `/countries` answers one row per country (never one per grade),
 * and `/status` long-polls, which is what makes a new price appear without a reload.
 */

const TEST_NOW = '2026-12-09T06:00:00.000Z'
const TEST_CLOCK = Date.parse(TEST_NOW)

type Price = {
  country: string
  countryName: string
  fuel: string
  fuelName: string
  price: number
  currency: string
  unit: string
  priceUsd: number | null
  status: string
  effectiveDate: string | null
  verifiedAt: string
}

function price(over: Partial<Price> & { country: string; countryName: string; fuel: string; fuelName: string }): Price {
  return {
    price: 315,
    currency: 'PKR',
    unit: 'litre',
    priceUsd: 1.125,
    status: 'official',
    effectiveDate: '2026-12-08',
    verifiedAt: TEST_NOW,
    ...over,
  }
}

const PRICES: Price[] = [
  price({ country: 'PK', countryName: 'Pakistan', fuel: 'petrol_regular', fuelName: 'Petrol' }),
  price({ country: 'PK', countryName: 'Pakistan', fuel: 'diesel', fuelName: 'Diesel', price: 341, priceUsd: 1.218 }),
  price({
    country: 'PK',
    countryName: 'Pakistan',
    fuel: 'lpg',
    fuelName: 'LPG',
    price: 294.08,
    unit: 'kg',
    priceUsd: 1.05,
    status: 'disputed',
  }),
  price({
    country: 'DE',
    countryName: 'Germany',
    fuel: 'petrol_regular',
    fuelName: 'Petrol',
    price: 1.72,
    currency: 'EUR',
    priceUsd: 1.87,
    status: 'single',
  }),
  price({
    country: 'NP',
    countryName: 'Nepal',
    fuel: 'lpg',
    fuelName: 'LPG',
    price: 1900,
    currency: 'NPR',
    unit: 'kg',
    priceUsd: 13.5,
    status: 'disputed',
    effectiveDate: '2026-12-01',
  }),
]

const ORDER = ['petrol_regular', 'petrol_premium', 'petrol_super', 'diesel', 'diesel_premium', 'lpg', 'cng', 'kerosene']

const RANK: Record<string, number> = { official: 0, corroborated: 1, single: 2, disputed: 3, stale: 4, unavailable: 5 }

/** The same grouping the countries handler does, so the stub cannot drift from it. */
function summaries(prices: Price[]) {
  const byCountry = new Map<string, Price[]>()
  for (const entry of prices) {
    const bucket = byCountry.get(entry.country)
    if (bucket) bucket.push(entry)
    else byCountry.set(entry.country, [entry])
  }
  return [...byCountry.entries()]
    .map(([code, list]) => {
      const ordered = [...list].sort((a, b) => ORDER.indexOf(a.fuel) - ORDER.indexOf(b.fuel))
      return {
        code,
        name: list[0].countryName,
        fuels: list.length,
        best: list.reduce((best, entry) => (RANK[entry.status] < RANK[best] ? entry.status : best), 'unavailable'),
        lastVerifiedAt: TEST_NOW,
        headline: ordered.slice(0, 4).map((entry) => ({
          fuel: entry.fuel,
          fuelName: entry.fuelName,
          price: entry.price,
          currency: entry.currency,
          unit: entry.unit,
          priceUsd: entry.priceUsd,
          status: entry.status,
          effectiveDate: entry.effectiveDate,
        })),
        fuelKeys: ordered.map((entry) => entry.fuel),
        currencies: [...new Set(list.map((entry) => entry.currency))],
        disputed: list.filter((entry) => entry.status === 'disputed').length,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

const STATUS = {
  version: 1,
  store: 'postgres' as const,
  persistent: true,
  lastSyncAt: TEST_NOW,
  countries: { monitored: 3, official: 1, corroborated: 0, disputed: 1, stale: 0 },
  fuels: 3,
  prices: PRICES.length,
  exchange: { base: 'USD', date: '2026-12-09', fetchedAt: TEST_NOW },
  providers: [],
}

function statusResponse(version: number, changed: boolean | null) {
  return { ok: true, data: { ...STATUS, version }, meta: { changed, waitedMs: 0 } }
}

const COUNTRY = {
  country: 'PK',
  countryName: 'Pakistan',
  prices: [
    {
      ...price({ country: 'PK', countryName: 'Pakistan', fuel: 'petrol_regular', fuelName: 'Petrol' }),
      grade: 'Motor Spirit (Petrol)',
      pricePerLitre: 315,
      definition: 'regulated',
      confidence: 0.94,
      observedAt: null,
      source: { id: 'oilprices-pk', name: 'OilPrices.pk', home: 'https://oilprices.pk', licence: 'CC BY 4.0', tier: 1 },
      sourceUrl: 'https://oilprices.pk/api/latest',
      previous: { price: 313, effectiveDate: '2026-11-21', changePct: 0.64 },
      history: [
        { date: '2026-08-01', price: 300, unit: 'litre', currency: 'PKR' },
        { date: '2026-11-21', price: 313, unit: 'litre', currency: 'PKR' },
        { date: '2026-12-08', price: 315, unit: 'litre', currency: 'PKR' },
      ],
      evidence: [
        { source: 'autoones-pk', price: 340, currency: 'PKR', unit: 'litre', effectiveDate: '2026-12-08', official: true },
        { source: 'oilprices-pk', price: 315, currency: 'PKR', unit: 'litre', effectiveDate: '2026-12-08', official: true },
      ],
      disputed: true,
      status: 'disputed',
    },
    {
      ...price({ country: 'PK', countryName: 'Pakistan', fuel: 'diesel', fuelName: 'Diesel', price: 341 }),
      grade: 'High Speed Diesel (HSD)',
      pricePerLitre: 341,
      definition: 'regulated',
      confidence: 0.94,
      observedAt: null,
      source: { id: 'oilprices-pk', name: 'OilPrices.pk', home: 'https://oilprices.pk', licence: 'CC BY 4.0', tier: 1 },
      sourceUrl: 'https://oilprices.pk/api/latest',
      previous: null,
      history: [{ date: '2026-12-08', price: 341, unit: 'litre', currency: 'PKR' }],
      evidence: [],
      disputed: false,
      status: 'official',
    },
  ],
  sources: [
    { id: 'oilprices-pk', name: 'OilPrices.pk', home: 'https://oilprices.pk/fuel-price-api-pakistan', licence: 'CC BY 4.0', tier: 1 },
    { id: 'autoones-pk', name: 'AutoOnes', home: 'https://autoones.com/fuel-prices-api', licence: 'Free to use', tier: 2 },
  ],
  exchange: { base: 'USD', date: '2026-12-09', fetchedAt: TEST_NOW },
}

/** Answers the fuel endpoints the way the real handlers do. */
function mockFuelApi(options: { version?: number; country?: unknown; changing?: boolean } = {}) {
  let prices = PRICES.map((entry) => ({ ...entry }))
  let version = options.version ?? 1
  let statusCalls = 0

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)

    if (url.includes('/api/v1/fuel-prices/status')) {
      statusCalls += 1
      const since = new URL(url, 'http://localhost').searchParams.get('since')
      // The first answer establishes a baseline; the second is what a new
      // notification looks like to a page that is already open.
      if (statusCalls === 2 && options.changing !== false) {
        version = 2
        prices = prices.map((entry) =>
          entry.country === 'PK' && entry.fuel === 'petrol_regular' ? { ...entry, price: 320, priceUsd: 1.14 } : entry,
        )
        return json(statusResponse(version, since === null ? null : true))
      }
      await new Promise((resolve) => setTimeout(resolve, 40))
      return json(statusResponse(version, since === null ? null : false))
    }

    if (url.includes('/api/v1/fuel-prices/country/')) {
      const code = url.match(/country\/([A-Z]{2})/)?.[1]
      if (code === 'PK' && options.country !== null) {
        return json({ ok: true, data: (options.country as any) ?? COUNTRY, meta: {} })
      }
      return json({ ok: false, error: `No verified national fuel price is published for ${code} yet.` }, 404)
    }

    if (url.includes('/api/v1/fuel-prices/countries')) {
      return json({
        ok: true,
        data: summaries(prices),
        meta: { total: 3, store: 'Supabase Postgres', persistent: true },
      })
    }

    return json({ ok: false, error: 'not found' }, 404)
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function json(body: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response)
}

function renderAt(path: string) {
  window.history.pushState({}, '', path)
  document.documentElement.dataset.theme = 'light'
  return render(<App />)
}

beforeEach(() => {
  vi.useRealTimers()
  // A fixed clock, so "last 30 days" means the same thing on every run.
  vi.spyOn(Date, 'now').mockReturnValue(TEST_CLOCK)
  window.localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the fuel prices page', () => {
  it('is reachable from the masthead and shows the coverage strip', async () => {
    mockFuelApi()
    const user = userEvent.setup()
    renderAt('/')

    const nav = screen.getByRole('navigation', { name: 'Primary' })
    await user.click(within(nav).getByRole('link', { name: 'Fuel' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Fuel prices, by country' })).toBeInTheDocument()
    expect(await screen.findByText('Countries monitored')).toBeInTheDocument()
    expect(screen.getAllByText('Officially verified').length).toBeGreaterThan(1)
    expect(document.title).toContain('Fuel Prices')
  })

  it('lists one row per country, with its flag and every grade it publishes', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices, one row per country/i })
    const rows = within(table).getAllByRole('row')
    // Three countries, plus the header: not five rows for five prices.
    expect(rows.length).toBe(4)
    expect(within(table).getAllByRole('link', { name: /Pakistan/ }).length).toBe(1)

    // The flag is a local SVG keyed by the ISO country code, not an emoji and not a
    // third-party request.
    const images = document.querySelectorAll('.mark--flag img')
    expect(images.length).toBeGreaterThan(0)
    expect([...images].some((image) => image.getAttribute('src')?.includes('/flags/pk.svg'))).toBe(true)
    expect([...images].some((image) => image.getAttribute('src')?.includes('/flags/de.svg'))).toBe(true)
    expect(within(table).queryByText(/🇵🇰/)).toBeNull()

    // All of Pakistan's grades on the one row, each with its unit, kilogram included.
    const pk = within(table).getByRole('link', { name: /PK Pakistan/ }).closest('tr') as HTMLElement
    expect(within(pk).getByText('Petrol')).toBeInTheDocument()
    expect(within(pk).getByText('Diesel')).toBeInTheDocument()
    expect(within(pk).getByText('LPG')).toBeInTheDocument()
    expect(within(pk).getByText('/kg')).toBeInTheDocument()
    expect(within(pk).getByText(/315/)).toBeInTheDocument()
    expect(within(pk).getByText(/341/)).toBeInTheDocument()

    // Germany publishes one grade, and appears once, not once per price.
    const de = within(table).getByRole('link', { name: /DE Germany/ }).closest('tr') as HTMLElement
    expect(within(de).getAllByRole('listitem').length).toBe(1)
  })

  it('stars fuel-price countries and keeps the list on this device', async () => {
    mockFuelApi({ changing: false })
    const user = userEvent.setup()
    renderAt('/fuel-prices')
    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    const star = within(table).getByRole('button', { name: 'Star Pakistan' })
    await user.click(star)
    expect(within(table).getByRole('button', { name: 'Unstar Pakistan' })).toHaveAttribute('aria-pressed', 'true')
    expect(JSON.parse(localStorage.getItem('rn.fuel-starred') ?? '[]')).toEqual(['PK'])
    expect(screen.getByRole('region', { name: 'Fuel price alerts' })).toHaveTextContent('Follow countries')
  })

  it('searches by name and by code without asking the server again', async () => {
    // The live channel is quiet here: this case is about typing, not about a price move.
    const fetchMock = mockFuelApi({ changing: false })
    const user = userEvent.setup()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    const search = screen.getByRole('searchbox', { name: /Search countries/i })
    const before = fetchMock.mock.calls.filter(([url]) => String(url).includes('/countries')).length

    await user.type(search, 'germ')
    await waitFor(() => expect(within(table).getByRole('link', { name: /Germany/ })).toBeInTheDocument())
    expect(within(table).queryByRole('link', { name: /Pakistan/ })).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'pk')
    await waitFor(() => expect(within(table).getByRole('link', { name: /Pakistan/ })).toBeInTheDocument())
    expect(within(table).queryByRole('link', { name: /Germany/ })).not.toBeInTheDocument()

    // Filtering is local: the list was fetched once and never again for a keystroke.
    const after = fetchMock.mock.calls.filter(([url]) => String(url).includes('/countries')).length
    expect(after).toBe(before)
  })

  it('filters by grade and by the strength of the evidence', async () => {
    mockFuelApi()
    const user = userEvent.setup()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Fuel' }), 'diesel')
    await waitFor(() => expect(within(table).queryByRole('link', { name: /Germany/ })).not.toBeInTheDocument())
    expect(within(table).getByRole('link', { name: /Pakistan/ })).toBeInTheDocument()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Fuel' }), 'all')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Best evidence' }), 'single')
    await waitFor(() => expect(within(table).getByRole('link', { name: /Germany/ })).toBeInTheDocument())
    expect(within(table).queryByRole('link', { name: /Pakistan/ })).not.toBeInTheDocument()
  })

  it('hides countries whose best evidence is disputed when the visitor asks it to', async () => {
    mockFuelApi()
    const user = userEvent.setup()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(within(table).getByRole('link', { name: /Nepal/ })).toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Hide disputed and stale' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    await waitFor(() => expect(within(table).queryByRole('link', { name: /Nepal/ })).not.toBeInTheDocument())
    // Pakistan stays: its leading figure is an official one, and only its LPG is contested.
    expect(within(table).getByRole('link', { name: /Pakistan/ })).toBeInTheDocument()
  })

  it('shows the evidence behind a contested price instead of a single number', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(within(table).getByText('Disputed')).toBeInTheDocument()
    expect(within(table).getByText('Single source')).toBeInTheDocument()
    expect(within(table).getAllByText('Officially verified').length).toBeGreaterThan(0)
    expect(within(table).getAllByText(/1 contested figure/).length).toBe(2)
  })

  it('brings a new price in without reloading, and marks only the row that moved', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(within(table).getByText(/315/)).toBeInTheDocument()

    // The status channel reports version 2 with petrol moved to 320; the page then
    // refetches and marks that one row.
    await waitFor(() => expect(within(table).getByText(/320/)).toBeInTheDocument(), { timeout: 4000 })
    const flashed = document.querySelectorAll('tr.is-changed')
    expect(flashed).toHaveLength(1)
    expect(flashed[0].textContent).toContain('Pakistan')
    expect(flashed[0].textContent).not.toContain('Germany')
  })

  it('does not say where the prices were fetched from', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(table.textContent).not.toMatch(/OilPrices|AutoOnes|OpenVan/)

    const page = document.querySelector('.fuel-section') as HTMLElement
    expect(page.textContent).not.toMatch(/OilPrices|AutoOnes|OpenVan|CC BY/)
    // The documentation keeps the credits; the page keeps the figures.
    expect(screen.getByRole('link', { name: /method page/i })).toBeInTheDocument()
  })
})

describe('the country page', () => {
  it('shows every fuel the country publishes, each with its own price and unit', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/PK')

    expect(await screen.findByRole('heading', { level: 1, name: /Pakistan/ })).toBeInTheDocument()
    expect(screen.getByText('Petrol')).toBeInTheDocument()
    expect(screen.getByText('Diesel')).toBeInTheDocument()
    expect(screen.getAllByText(/per litre/).length).toBeGreaterThan(0)
    expect(screen.getByText(/341/)).toBeInTheDocument()

    // The flag on the country heading is the local SVG for the country code.
    const flag = document.querySelector('.fuel-title .mark--flag img')
    expect(flag?.getAttribute('src')).toContain('/flags/pk.svg')
  })

  it('shows the change against the previous price, and the history over a chosen range', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/PK')

    expect(await screen.findByText(/0\.6% from/)).toBeInTheDocument()

    const history = screen.getByRole('table', { name: /Recorded prices for Pakistan, Petrol/i })
    // The default window is the last 90 days, so the August price is not in it.
    expect(within(history).getByText('2026-11-21')).toBeInTheDocument()
    expect(within(history).queryByText('2026-08-01')).toBeNull()

    const figure = history.closest('figure') as HTMLElement
    const user = userEvent.setup()
    await user.click(within(figure).getByRole('button', { name: 'All' }))
    await waitFor(() => expect(within(history).getByText('2026-08-01')).toBeInTheDocument())

    await user.click(within(figure).getByRole('button', { name: '30 days' }))
    await waitFor(() => expect(within(history).queryByText('2026-08-01')).toBeNull())
    expect(within(history).getByText('2026-12-08')).toBeInTheDocument()
    expect(within(history).getByText('2026-11-21')).toBeInTheDocument()
  })

  it('shows both figures when the sources disagree and says they are not averaged', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/PK')

    await screen.findByRole('heading', { level: 1, name: /Pakistan/ })
    expect(screen.getByText('Sources disagree')).toBeInTheDocument()
    expect(screen.getByText(/not averaged/)).toBeInTheDocument()
    expect(screen.getByText(/340/)).toBeInTheDocument()
    // Which publishers said what is recorded in the API, not stamped on the page.
    expect(screen.getByText('Official record 1')).toBeInTheDocument()
    expect(screen.queryByText(/OilPrices|AutoOnes/)).toBeNull()
  })

  it('explains itself rather than inventing a price for a country with no data', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/ZZ')

    expect(await screen.findByRole('alert')).toHaveTextContent(/No verified national fuel price/)
  })
})
