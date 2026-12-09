import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import listHandler from '../../api/v1/fuel-prices/index'
import countriesHandler from '../../api/v1/fuel-prices/countries'
import typesHandler from '../../api/v1/fuel-prices/types'
import statusHandler from '../../api/v1/fuel-prices/status'
import syncHandler from '../../api/v1/fuel-prices/sync'
import countryHandler from '../../api/v1/fuel-prices/country/[code]'
import historyHandler from '../../api/v1/fuel-prices/history/[code]'
import { createMemoryStore } from '../lib/fuel/store/memory'
import { setStore } from '../lib/fuel/store'
import { resetQueryCache } from '../lib/fuel/query'
import { resetSyncState, usdConverter } from '../lib/fuel/sync'
import type { SourceObservation } from '../lib/fuel/types'

/**
 * The public API, called the way a server calls it.
 *
 * The providers are switched off for the whole file (`FUEL_PROVIDERS=none`), so
 * nothing here touches a network: the store is seeded with the same figures the
 * live endpoints published on 8 December 2026, and the handlers are asked what they
 * make of them.
 */

const RETRIEVED = '2026-12-09T06:00:00Z'
const CONVERT = () => ({ rate: 280, date: '2026-12-09', fetchedAt: '2026-12-09T05:40:00Z' })

type Call = { status: number; body: any; headers: Record<string, string> }

async function call(handler: any, options: { url?: string; method?: string; headers?: Record<string, string>; query?: Record<string, string> } = {}): Promise<Call> {
  const url = options.url ?? '/api/v1/fuel-prices'
  // Vercel merges the URL's query with the dynamic segment; so does this.
  const query = { ...Object.fromEntries(new URL(url, 'http://localhost').searchParams), ...(options.query ?? {}) }
  const headers: Record<string, string> = { ...options.headers }
  const body = { status: 0, payload: null as any, headers: {} as Record<string, string> }
  const res = {
    statusCode: 200,
    status(code: number) {
      this.statusCode = code
      body.status = code
      return this
    },
    setHeader(name: string, value: string) {
      body.headers[name.toLowerCase()] = value
    },
    hasHeader() {
      return false
    },
    json(value: any) {
      body.payload = value
    },
  }
  await handler({ method: options.method ?? 'GET', url, headers, query, body: '' }, res)
  if (!body.status) body.status = res.statusCode
  return { status: body.status, body: body.payload, headers: body.headers }
}

function observation(over: Partial<SourceObservation> = {}): SourceObservation {
  return {
    country: 'PK',
    countryName: 'Pakistan',
    fuel: 'petrol_regular',
    grade: 'Motor Spirit (Petrol)',
    price: 315,
    currency: 'PKR',
    unit: 'litre',
    pricePerLitre: 315,
    definition: 'regulated',
    source: 'oilprices-pk',
    sourceUrl: 'https://oilprices.pk/api/latest',
    observedAt: null,
    effectiveDate: '2026-12-08',
    retrievedAt: RETRIEVED,
    official: true,
    ...over,
  }
}

async function seeded() {
  const store = createMemoryStore()
  await store.apply(
    'oilprices-pk',
    [
      observation(),
      observation({ fuel: 'diesel', grade: 'High Speed Diesel (HSD)', price: 341, pricePerLitre: 341 }),
      observation({ fuel: 'lpg', grade: 'Liquefied Petroleum Gas (LPG)', price: 294.08, pricePerLitre: null, unit: 'kg' }),
    ],
    CONVERT,
  )
  await store.apply(
    'autoones-pk',
    [observation({ source: 'autoones-pk', price: 340, pricePerLitre: 340, observedAt: '2026-12-02T19:00:00Z' })],
    CONVERT,
  )
  await store.apply(
    'openvan',
    [
      observation({
        country: 'DE',
        countryName: 'Germany',
        currency: 'EUR',
        price: 1.72,
        pricePerLitre: 1.72,
        source: 'openvan',
        definition: 'market_reported',
        official: false,
        effectiveDate: null,
        observedAt: '2026-12-08T04:00:00Z',
      }),
    ],
    CONVERT,
  )
  setStore(store)
  resetQueryCache()
  return store
}

beforeEach(() => {
  // No provider is enabled in this file, so no handler can reach a network.
  vi.stubEnv('FUEL_PROVIDERS', 'none')
  vi.stubEnv('FUEL_SYNC_TOKEN', '')
  resetSyncState()
  resetQueryCache()
})

afterEach(() => {
  setStore(null)
  resetQueryCache()
  vi.unstubAllEnvs()
})

describe('GET /api/v1/fuel-prices', () => {
  it('publishes the official figure with its source, unit and dollar equivalent', async () => {
    await seeded()
    const { status, body, headers } = await call(listHandler, { url: '/api/v1/fuel-prices?country=PK&fuel=petrol_regular' })

    expect(status).toBe(200)
    expect(headers['access-control-allow-origin']).toBe('*')
    expect(body.data).toHaveLength(1)
    const row = body.data[0]
    expect(row.price).toBe(315)
    expect(row.currency).toBe('PKR')
    expect(row.unit).toBe('litre')
    expect(row.priceUsd).toBeCloseTo(315 / 280, 4)
    expect(row.status).toBe('disputed') // AutoOnes says 340 for the same date
    expect(row.disputed).toBe(true)
    expect(row.source.name).toBe('OilPrices.pk')
    expect(row.evidence).toHaveLength(2)
    expect(body.meta.store).toContain('memory')
    expect(body.meta.persistent).toBe(false)
  })

  it('never shows a kilogram price as if it were a litre', async () => {
    await seeded()
    const { body } = await call(listHandler, { url: '/api/v1/fuel-prices?country=PK&fuel=lpg' })
    const lpg = body.data[0]
    expect(lpg.unit).toBe('kg')
    expect(lpg.pricePerLitre).toBeNull()
  })

  it('filters by a search term that matches a name or a code', async () => {
    await seeded()
    const byName = await call(listHandler, { url: '/api/v1/fuel-prices?q=pak' })
    expect(byName.body.data.every((row: any) => row.country === 'PK')).toBe(true)

    const byCode = await call(listHandler, { url: '/api/v1/fuel-prices?q=de' })
    expect(byCode.body.data.some((row: any) => row.country === 'DE')).toBe(true)
  })

  it('can hide disputed and stale rows when asked', async () => {
    await seeded()
    const all = await call(listHandler, { url: '/api/v1/fuel-prices?country=PK' })
    const verified = await call(listHandler, { url: '/api/v1/fuel-prices?country=PK&availability=verified' })
    expect(all.body.data.length).toBe(3)
    expect(verified.body.data.length).toBe(2)
    expect(verified.body.data.some((row: any) => row.status === 'disputed')).toBe(false)
  })

  it('rejects a fuel or a country it does not know, and says which', async () => {
    await seeded()
    const fuel = await call(listHandler, { url: '/api/v1/fuel-prices?fuel=jetfuel' })
    expect(fuel.status).toBe(400)
    expect(fuel.body.ok).toBe(false)

    const country = await call(listHandler, { url: '/api/v1/fuel-prices?country=PAK' })
    expect(country.status).toBe(400)
    expect(country.body.error).toContain('alpha-2')
  })
})

describe('GET /api/v1/fuel-prices/country and /history', () => {
  it('returns every fuel for one country with the previous price and history', async () => {
    await seeded()
    const { status, body } = await call(countryHandler, {
      url: '/api/v1/fuel-prices/country/PK',
      query: { code: 'PK' },
    })
    expect(status).toBe(200)
    expect(body.data.country).toBe('PK')
    expect(body.data.prices.map((price: any) => price.fuel).sort()).toEqual(['diesel', 'lpg', 'petrol_regular'])
    const petrol = body.data.prices.find((price: any) => price.fuel === 'petrol_regular')
    expect(petrol.previous).toBeNull() // one record so far, nothing to compare with
    // No rate file has been read in this instance, so the block is absent rather than
    // present and empty.
    expect(body.data.exchange).toBeNull()
    expect(body.data.sources.map((source: any) => source.id)).toContain('oilprices-pk')
  })

  it('says which rate file the dollar figures came from, once one has been read', async () => {
    await seeded()
    await usdConverter(async () => ({ date: '2026-12-09', usd: { pkr: 280 } }) as never, Date.now())
    const { body } = await call(countryHandler, {
      url: '/api/v1/fuel-prices/country/PK',
      query: { code: 'PK' },
    })
    expect(body.data.exchange.base).toBe('USD')
    expect(body.data.exchange.date).toBe('2026-12-09')
    expect(body.data.exchange.fetchedAt).toBeTruthy()
  })

  it('answers 404, not an empty table, for a country with nothing published', async () => {
    await seeded()
    const { status, body } = await call(countryHandler, { url: '/api/v1/fuel-prices/country/ZZ', query: { code: 'ZZ' } })
    expect(status).toBe(404)
    expect(body.ok).toBe(false)
    expect(body.error).toContain('No verified national fuel price')
  })

  it('serves history newest first and rejects an unknown fuel', async () => {
    await seeded()
    const { status, body } = await call(historyHandler, {
      url: '/api/v1/fuel-prices/history/PK?fuel=petrol_regular',
      query: { code: 'PK' },
    })
    expect(status).toBe(200)
    expect(body.data.points.length).toBeGreaterThanOrEqual(1)
    expect(body.data.points[0].price).toBe(315)

    const bad = await call(historyHandler, { url: '/api/v1/fuel-prices/history/PK?fuel=jetfuel', query: { code: 'PK' } })
    expect(bad.status).toBe(400)
  })
})

describe('GET /api/v1/fuel-prices/countries, /types and /status', () => {
  it('summarises one row per country with its strongest status', async () => {
    await seeded()
    const { body } = await call(countriesHandler, { url: '/api/v1/fuel-prices/countries' })
    const pk = body.data.find((row: any) => row.code === 'PK')
    expect(pk.name).toBe('Pakistan')
    expect(pk.fuels).toBe(3)
    // The strongest status the country holds: diesel is official even though petrol
    // is disputed, and the summary says the best of them rather than the worst.
    expect(pk.best).toBe('official')
  })

  it('publishes the catalogue and the licence of every provider', async () => {
    const { body } = await call(typesHandler, { url: '/api/v1/fuel-prices/types' })
    expect(body.data.fuels).toHaveLength(11)
    // Order is the order of authority: a government file, then its national
    // corroborators, then the worldwide aggregator that covers everything else.
    expect(body.data.providers.map((provider: any) => provider.id)).toEqual([
      'ec-oil-bulletin',
      'eia-us',
      'my-data-gov',
      'nz-comcom',
      'oilprices-pk',
      'autoones-pk',
      'openvan',
    ])
    // Every admitted source states its category, and a country-specific one says which
    // country it covers, so the site can show who is behind a figure.
    for (const provider of body.data.providers as Array<{ category?: string; covers?: unknown }>) {
      expect(['A', 'B', 'C', 'D', 'E']).toContain(provider.category)
      expect(provider.covers === 'world' || Array.isArray(provider.covers)).toBe(true)
    }
    expect(body.data.providers.every((provider: any) => provider.licence && provider.home)).toBe(true)
    expect(body.data.statuses.disputed).toContain('disagree')
  })

  it('reports the store, the version and the provider ledger', async () => {
    await seeded()
    const { body } = await call(statusHandler, { url: '/api/v1/fuel-prices/status' })
    expect(body.data.version).toBeGreaterThan(0)
    expect(body.data.persistent).toBe(false)
    expect(body.data.countries.monitored).toBe(2)
    // The EIA catalogue entry is visible but not active until EIA_API_KEY is supplied.
    expect(body.data.providers).toHaveLength(7)
    expect(body.data.providers.find((provider: any) => provider.id === 'eia-us').enabled).toBe(false)
    expect(body.data.providers.every((provider: any) => typeof provider.enabled === 'boolean')).toBe(true)
  })

  it('holds the status request open until the version moves', async () => {
    const store = await seeded()
    const started = Date.now()
    const pending = call(statusHandler, { url: `/api/v1/fuel-prices/status?since=${await store.version()}&wait=2` })
    setTimeout(() => {
      void store.apply('oilprices-pk', [observation({ price: 320, effectiveDate: '2026-12-15' })], CONVERT)
    }, 150)
    const { body } = await pending
    expect(body.meta.changed).toBe(true)
    expect(Date.now() - started).toBeLessThan(1900)
  })
})

describe('POST /api/v1/fuel-prices/sync', () => {
  it('is closed when no token is configured, rather than open to everyone', async () => {
    await seeded()
    const { status, body } = await call(syncHandler, { url: '/api/v1/fuel-prices/sync', method: 'POST' })
    expect(status).toBe(503)
    expect(body.error).toContain('FUEL_SYNC_TOKEN')
  })

  it('rejects a wrong token and a missing one', async () => {
    vi.stubEnv('FUEL_SYNC_TOKEN', 'the-right-one')
    await seeded()

    const missing = await call(syncHandler, { url: '/api/v1/fuel-prices/sync', method: 'POST' })
    expect(missing.status).toBe(401)

    const wrong = await call(syncHandler, {
      url: '/api/v1/fuel-prices/sync',
      method: 'POST',
      headers: { authorization: 'Bearer the-wrong-one' },
    })
    expect(wrong.status).toBe(401)

    const viaQuery = await call(syncHandler, { url: '/api/v1/fuel-prices/sync?token=the-wrong-one', method: 'POST' })
    expect(viaQuery.status).toBe(401)

    const validTokenInQuery = await call(syncHandler, {
      url: '/api/v1/fuel-prices/sync?token=the-right-one',
      method: 'POST',
    })
    expect(validTokenInQuery.status).toBe(401)

    const getWithBearer = await call(syncHandler, {
      url: '/api/v1/fuel-prices/sync',
      method: 'GET',
      headers: { authorization: 'Bearer the-right-one' },
    })
    expect(getWithBearer.status).toBe(405)
  })

  it('runs a sweep for the right token and reports what happened', async () => {
    vi.stubEnv('FUEL_SYNC_TOKEN', 'the-right-one')
    await seeded()
    const { status, body } = await call(syncHandler, {
      url: '/api/v1/fuel-prices/sync',
      method: 'POST',
      headers: { authorization: 'Bearer the-right-one' },
    })
    expect(status).toBe(200)
    expect(body.ok).toBe(true)
    // No provider is enabled in this file, so the sweep has nothing to do and says so.
    expect(body.data.ran).toBe(false)
    expect(body.data.reason).toBeTruthy()
  })

  it('refuses an unknown provider and a malformed country code', async () => {
    vi.stubEnv('FUEL_SYNC_TOKEN', 'the-right-one')
    await seeded()
    const unknown = await call(syncHandler, {
      url: '/api/v1/fuel-prices/sync?only=not-a-provider',
      method: 'POST',
      headers: { authorization: 'Bearer the-right-one' },
    })
    expect(unknown.status).toBe(400)

    const country = await call(syncHandler, {
      url: '/api/v1/fuel-prices/sync?country=PAKISTAN',
      method: 'POST',
      headers: { authorization: 'Bearer the-right-one' },
    })
    expect(country.status).toBe(400)

    vi.stubEnv('FUEL_SYNC_TOKEN', '')
  })
})
