import { beforeEach, describe, expect, it } from 'vitest'
import countries from '../../api/v1/fuel-prices/countries'
import { createMemoryStore } from '../lib/fuel/store/memory'
import { setStore } from '../lib/fuel/store'
import { resetQueryCache } from '../lib/fuel/query'
import { resetSyncState } from '../lib/fuel/sync'
import type { SourceObservation } from '../lib/fuel/types'

/**
 * The sitemap is generated, not written down, because the pages that matter are the
 * countries and a country exists only while a provider publishes a price for it.
 */

const RETRIEVED = '2026-12-09T06:00:00Z'
const CONVERT = () => ({ rate: 280, date: '2026-12-09', fetchedAt: '2026-12-09T05:40:00Z' })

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

async function call(): Promise<{ status: number; body: string; headers: Record<string, string> }> {
  const out = { status: 0, body: '', headers: {} as Record<string, string> }
  const res = {
    statusCode: 200,
    status(code: number) {
      this.statusCode = code
      out.status = code
      return this
    },
    setHeader(name: string, value: string) {
      out.headers[name.toLowerCase()] = value
    },
    end(body: string) {
      out.body = body
    },
  }
  await (countries as any)({ method: 'GET', url: '/api/v1/fuel-prices/countries?sitemap=1', headers: {}, query: { sitemap: '1' } }, res)
  if (!out.status) out.status = res.statusCode
  return out
}

describe('GET /sitemap.xml', () => {
  beforeEach(() => {
    resetSyncState()
    resetQueryCache()
    setStore(createMemoryStore())
  })

  it('lists the fixed pages and every country that has a price', async () => {
    const store = createMemoryStore()
    setStore(store)
    await store.apply('oilprices-pk', [observation()], CONVERT)
    await store.apply(
      'openvan',
      [observation({
        country: 'IN',
        countryName: 'India',
        currency: 'INR',
        price: 105.5,
        pricePerLitre: 105.5,
        source: 'openvan',
        official: false,
      })],
      CONVERT,
    )

    const { status, body, headers } = await call()

    expect(status).toBe(200)
    expect(headers['content-type']).toMatch(/application\/xml/)
    expect(headers['cache-control']).toMatch(/s-maxage=3600/)
    expect(body.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(body).toContain('<loc>https://ratenova.vercel.app/fuel-prices</loc>')
    // Every page a reader can reach without JavaScript's help is listed by hand, and the
    // countries arrive from the store.
    expect(body).toContain('<loc>https://ratenova.vercel.app/api</loc>')
    expect(body).toContain('<loc>https://ratenova.vercel.app/faq</loc>')
    expect(body).toContain('<loc>https://ratenova.vercel.app/terms</loc>')
    expect(body).toContain('<loc>https://ratenova.vercel.app/privacy</loc>')
    expect(body).toContain('<loc>https://ratenova.vercel.app/fuel-prices/PK</loc>')
    expect(body).toContain('<loc>https://ratenova.vercel.app/fuel-prices/IN</loc>')
    // The country rows carry the day their price was verified; the fixed pages carry the
    // day the sitemap was generated, which is the wall clock and therefore not asserted
    // to a literal date here.
    expect(body).toMatch(/<loc>https:\/\/ratenova\.vercel\.app\/fuel-prices\/PK<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/)
    expect(body.trimEnd().endsWith('</urlset>')).toBe(true)
  })

  it('still serves the fixed pages when the store cannot be read', async () => {
    setStore({
      describe: () => 'broken',
      current: async () => {
        throw new Error('down')
      },
    } as any)

    const { status, body } = await call()

    expect(status).toBe(200)
    expect(body).toContain('<loc>https://ratenova.vercel.app/rates</loc>')
    expect(body).not.toContain('/fuel-prices/PK')
  })
})
