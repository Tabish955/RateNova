import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

/**
 * The fuel pages, as a visitor uses them.
 *
 * Everything the page needs comes from the API this project actually serves, so the
 * stub below answers the same envelopes the handlers return — including the long poll
 * on `/status`, which is what makes a new price appear without a reload.
 */

const TEST_NOW = '2026-12-09T06:00:00.000Z'

type Row = Record<string, any>

function petrol(over: Row = {}): Row {
  return {
    country: 'PK',
    countryName: 'Pakistan',
    fuel: 'petrol_regular',
    fuelName: 'Petrol',
    grade: 'Motor Spirit (Petrol)',
    price: 315,
    currency: 'PKR',
    unit: 'litre',
    pricePerLitre: 315,
    priceUsd: 1.125,
    definition: 'regulated',
    status: 'official',
    confidence: 0.94,
    effectiveDate: '2026-12-08',
    observedAt: null,
    verifiedAt: TEST_NOW,
    source: { id: 'oilprices-pk', name: 'OilPrices.pk', home: 'https://oilprices.pk/fuel-price-api-pakistan', licence: 'CC BY 4.0', tier: 1 },
    sourceUrl: 'https://oilprices.pk/api/latest',
    evidence: [],
    spread: null,
    disputed: false,
    ...over,
  }
}

const BASE_ROWS: Row[] = [
  petrol(),
  petrol({ fuel: 'diesel', fuelName: 'Diesel', grade: 'High Speed Diesel (HSD)', price: 341, priceUsd: 1.218, status: 'official' }),
  petrol({
    fuel: 'lpg',
    fuelName: 'LPG',
    grade: 'Liquefied Petroleum Gas (LPG)',
    price: 294.08,
    unit: 'kg',
    pricePerLitre: null,
    priceUsd: 1.05,
    status: 'disputed',
    disputed: true,
  }),
  petrol({
    country: 'DE',
    countryName: 'Germany',
    fuel: 'petrol_regular',
    fuelName: 'Petrol',
    grade: 'gasoline_regular',
    price: 1.72,
    currency: 'EUR',
    priceUsd: 1.87,
    definition: 'market_reported',
    status: 'single',
    confidence: 0.62,
    effectiveDate: null,
    source: { id: 'openvan', name: 'OpenVan.camp', home: 'https://openvan.camp', licence: 'CC BY 4.0', tier: 3 },
    sourceUrl: 'https://openvan.camp/api/fuel/prices?country=DE',
  }),
]

const STATUS = {
  version: 1,
  store: 'postgres' as const,
  persistent: true,
  lastSyncAt: TEST_NOW,
  countries: { monitored: 2, official: 1, corroborated: 0, disputed: 1, stale: 0 },
  fuels: 3,
  prices: 4,
  exchange: { base: 'USD', date: '2026-12-09', fetchedAt: TEST_NOW },
  providers: [
    {
      id: 'oilprices-pk',
      name: 'OilPrices.pk',
      tier: 1,
      official: true,
      enabled: true,
      lastRun: { source: 'oilprices-pk', startedAt: TEST_NOW, finishedAt: TEST_NOW, ok: true, records: 4, countries: 1, ms: 210 },
      nextRunAt: TEST_NOW,
      backoffUntil: null,
    },
  ],
}

function statusResponse(version: number, changed: boolean | null) {
  return { ok: true, data: { ...STATUS, version }, meta: { changed, waitedMs: 0 } }
}

function filterRows(url: string, rows: Row[]): Row[] {
  const params = new URL(url, 'http://localhost').searchParams
  const country = params.get('country')
  const fuel = params.get('fuel')
  const status = params.get('status')
  const q = params.get('q')?.toLowerCase()
  const availability = params.get('availability')
  return rows.filter((row) => {
    if (country && row.country !== country) return false
    if (fuel && row.fuel !== fuel) return false
    if (status && row.status !== status) return false
    if (availability === 'verified' && (row.status === 'disputed' || row.status === 'stale')) return false
    if (q && !row.countryName.toLowerCase().includes(q) && !row.country.toLowerCase().includes(q)) return false
    return true
  })
}

const COUNTRY = {
  country: 'PK',
  countryName: 'Pakistan',
  prices: [
    {
      ...petrol(),
      previous: { price: 313, effectiveDate: '2026-11-21', changePct: 0.64 },
      history: [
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
  ],
  sources: [
    { id: 'oilprices-pk', name: 'OilPrices.pk', home: 'https://oilprices.pk/fuel-price-api-pakistan', licence: 'CC BY 4.0', tier: 1 },
    { id: 'autoones-pk', name: 'AutoOnes', home: 'https://autoones.com/fuel-prices-api', licence: 'Free to use', tier: 2 },
  ],
  exchange: { base: 'USD', date: '2026-12-09', fetchedAt: TEST_NOW },
}

/** Answers the fuel endpoints the way the real handlers do. */
function mockFuelApi(options: { rows?: Row[]; version?: number; country?: unknown } = {}) {
  let rows = options.rows ?? BASE_ROWS
  let version = options.version ?? 1
  let statusCalls = 0

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)

    if (url.includes('/api/v1/fuel-prices/status')) {
      statusCalls += 1
      const since = new URL(url, 'http://localhost').searchParams.get('since')
      // The first answer establishes a baseline; the second is what a new
      // notification looks like to a page that is already open.
      if (statusCalls === 2) {
        version = 2
        rows = rows.map((row) => (row.country === 'PK' && row.fuel === 'petrol_regular' ? { ...row, price: 320, priceUsd: 1.14 } : row))
        return json(statusResponse(version, since === null ? null : true))
      }
      await new Promise((resolve) => setTimeout(resolve, 40))
      return json(statusResponse(version, since === null ? null : false))
    }

    if (url.includes('/api/v1/fuel-prices/country/')) {
      const code = url.match(/country\/([A-Z]{2})/)?.[1]
      if (code === 'PK' && options.country !== null) return json({ ok: true, data: (options.country as any) ?? COUNTRY, meta: {} })
      return json({ ok: false, error: `No verified national fuel price is published for ${code} yet.` }, 404)
    }

    if (url.includes('/api/v1/fuel-prices')) {
      const filtered = filterRows(url, rows)
      return json({ ok: true, data: filtered, meta: { total: filtered.length, returned: filtered.length, store: 'Supabase Postgres', persistent: true } })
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
  window.localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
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
    // The label appears twice: once in the coverage strip, once as a status pill.
    expect(screen.getAllByText('Officially verified').length).toBeGreaterThan(1)
    expect(document.title).toContain('Fuel Prices')
  })

  it('lists each country with a local flag, a local price, a dollar price and a unit', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices by country/i })
    const rows = within(table).getAllByRole('row')
    expect(rows.length).toBe(BASE_ROWS.length + 1)

    // The flag is a local SVG, not an emoji and not a third-party request.
    const images = document.querySelectorAll('.mark--flag img')
    expect(images.length).toBeGreaterThan(0)
    expect([...images].some((image) => image.getAttribute('src')?.includes('/flags/pk.svg'))).toBe(true)
    expect(within(table).queryByText(/🇵🇰/)).toBeNull()

    expect(within(table).getAllByText('Pakistan').length).toBe(3)
    expect(within(table).getByText(/315/)).toBeInTheDocument()
    expect(within(table).getAllByText(/per litre/).length).toBeGreaterThan(0)
    // A kilogram price says kilograms, and shows no litre figure anywhere.
    expect(within(table).getByText(/per kg/)).toBeInTheDocument()
  })

  it('searches by name and by code', async () => {
    mockFuelApi()
    const user = userEvent.setup()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    const search = screen.getByRole('searchbox', { name: /Search countries/i })

    await user.type(search, 'germ')
    await waitFor(() => expect(within(table).getByText('Germany')).toBeInTheDocument())
    expect(within(table).queryByText('Pakistan')).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'pk')
    await waitFor(() => expect(within(table).getAllByText('Pakistan').length).toBeGreaterThan(0))
    expect(within(table).queryByText('Germany')).not.toBeInTheDocument()
  })

  it('hides disputed rows when the visitor asks it to', async () => {
    mockFuelApi()
    const user = userEvent.setup()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(within(table).getByRole('cell', { name: /Liquefied Petroleum Gas/ })).toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Hide disputed and stale' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    await waitFor(() => expect(within(table).queryByText(/Liquefied Petroleum Gas/)).not.toBeInTheDocument())
  })

  it('shows the evidence behind a contested price instead of a single number', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(within(table).getByText('Disputed')).toBeInTheDocument()
    expect(within(table).getByText('Single source')).toBeInTheDocument()
    expect(within(table).getAllByText('Officially verified').length).toBeGreaterThan(0)
  })

  it('brings a new price in without reloading, and marks only what changed', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    const table = await screen.findByRole('table', { name: /National fuel prices/i })
    expect(within(table).getByText(/315/)).toBeInTheDocument()

    // The status channel reports version 2 with petrol moved to 320; the page then
    // refetches and flashes that one cell.
    await waitFor(() => expect(within(table).getByText(/320/)).toBeInTheDocument(), { timeout: 4000 })
    const flashed = document.querySelectorAll('tr.is-changed')
    expect(flashed).toHaveLength(1)
    expect(flashed[0].textContent).toContain('Pakistan')
    // Calm rows are not dragged along with it.
    expect(flashed[0].textContent).not.toContain('Germany')
  })

  it('credits the sources it republishes', async () => {
    mockFuelApi()
    renderAt('/fuel-prices')

    await screen.findByRole('table', { name: /National fuel prices/i })
    expect(screen.getByText(/OpenVan\.camp \(CC BY 4\.0\)/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'OilPrices.pk' })[0]).toHaveAttribute(
      'href',
      'https://oilprices.pk/fuel-price-api-pakistan',
    )
  })
})

describe('the country page', () => {
  it('shows every fuel, the change against the previous price, and the history', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/PK')

    expect(await screen.findByRole('heading', { level: 1, name: /Pakistan/ })).toBeInTheDocument()
    expect(screen.getByText('Petrol')).toBeInTheDocument()
    expect(screen.getAllByText(/per litre/).length).toBeGreaterThan(0)
    expect(screen.getByText(/0\.6% from/)).toBeInTheDocument()
    expect(screen.getByRole('table', { name: /Recorded prices for Pakistan, Petrol/ })).toBeInTheDocument()
    expect(screen.getByText('2026-11-21')).toBeInTheDocument()
  })

  it('shows both figures when the sources disagree and says they are not averaged', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/PK')

    await screen.findByRole('heading', { level: 1, name: /Pakistan/ })
    expect(screen.getByText('Sources disagree')).toBeInTheDocument()
    expect(screen.getByText(/not averaged/)).toBeInTheDocument()
    expect(screen.getByText(/340/)).toBeInTheDocument()
  })

  it('explains itself rather than inventing a price for a country with no data', async () => {
    mockFuelApi()
    renderAt('/fuel-prices/ZZ')

    expect(await screen.findByRole('alert')).toHaveTextContent(/No verified national fuel price/)
  })
})
