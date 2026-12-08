import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryStore } from '../lib/fuel/store/memory'
import { setStore } from '../lib/fuel/store'
import { providerState, resetSyncState, runSync, usdConverter } from '../lib/fuel/sync'
import { OILPRICES_META, oilpricesFromPayload } from '../lib/fuel/providers/oilprices-pk'
import { AUTOONES_META, autoonesFromPayload } from '../lib/fuel/providers/autoones-pk'
import { OPENVAN_META, openvanFromPayload } from '../lib/fuel/providers/openvan'
import { resolvedPrices } from '../lib/fuel/query'
import type { Provider } from '../lib/fuel/providers/types'

/**
 * The providers, the sweep and the store, without a network.
 *
 * The fixtures below are the shapes the live endpoints actually returned when they
 * were verified, so a provider changing its JSON is caught here rather than on the
 * page.
 */

const NOW = Date.parse('2026-12-09T06:00:00Z')
const RETRIEVED = new Date(NOW).toISOString()

const OILPRICES_PAYLOAD = {
  effectiveDate: '2026-12-08',
  products: [
    { product: 'Petrol (Motor Spirit)', pricePkr: 315, unit: 'litre' },
    { product: 'High Speed Diesel (HSD)', pricePkr: 341, unit: 'litre' },
    { product: 'Superior Kerosene Oil (SKO)', pricePkr: 260, unit: 'litre' },
    { product: 'Liquefied Petroleum Gas (LPG)', pricePkr: 294.08, unit: 'kg' },
  ],
}

const AUTOONES_PAYLOAD = {
  prices: [
    { fuel: 'Petrol', slug: 'petrol', price_pkr: 312, effective_date: '2026-12-08', price_updated_at: '2026-12-03 00:00:08' },
    { fuel: 'Diesel', slug: 'diesel', price_pkr: 340, effective_date: '2026-12-08', price_updated_at: '2026-12-02 00:00:08' },
  ],
}

const OPENVAN_PAYLOAD = {
  success: true,
  data: {
    DE: {
      country_code: 'DE',
      country_name: 'Germany',
      currency: 'EUR',
      unit: 'liter',
      prices: { gasoline: 1.72, gasoline_regular: 1.7, diesel: 1.65, lpg: 0.95 },
      fetched_at: '2026-12-08T04:00:00Z',
    },
    US: {
      country_code: 'US',
      country_name: 'United States',
      currency: 'USD',
      unit: 'gallon',
      prices: { gasoline: 3.15, diesel: 3.65, jet_fuel: 99 },
      fetched_at: '2026-12-08T04:00:00Z',
    },
  },
  meta: { total_countries: 2, updated_at: '2026-12-08T04:10:00Z', cache_ttl_hours: 6 },
}

const RATE_FILE = { date: '2026-12-09', usd: { pkr: 280, eur: 0.92 } }

/** A getJson that answers by URL: rate files and provider payloads. */
function fakeGetJson(overrides: Record<string, unknown> = {}) {
  return async (url: string) => {
    for (const [fragment, payload] of Object.entries(overrides)) {
      if (url.includes(fragment)) {
        if (payload instanceof Error) throw payload
        return payload
      }
    }
    if (url.includes('oilprices')) return OILPRICES_PAYLOAD
    if (url.includes('autoones')) return AUTOONES_PAYLOAD
    if (url.includes('openvan')) return OPENVAN_PAYLOAD
    return RATE_FILE
  }
}

const oilprices: Provider = {
  meta: OILPRICES_META,
  fetchAll: async (ctx) => oilpricesFromPayload(await ctx.getJson('https://oilprices.pk/api/latest'), RETRIEVED),
}

const autoones: Provider = {
  meta: AUTOONES_META,
  fetchAll: async (ctx) => autoonesFromPayload(await ctx.getJson('https://api2.autoones.com/api/fuel-prices'), RETRIEVED),
}

const openvan: Provider = {
  meta: OPENVAN_META,
  fetchAll: async (ctx) => openvanFromPayload(await ctx.getJson('https://openvan.camp/api/fuel/prices'), RETRIEVED),
}

beforeEach(() => {
  resetSyncState()
  setStore(null)
})

afterEach(() => {
  resetSyncState()
  setStore(null)
})

describe('provider adapters', () => {
  it('reads the OGRA-derived products with their notified names and units', () => {
    const rows = oilpricesFromPayload(OILPRICES_PAYLOAD, RETRIEVED)
    expect(rows.map((row) => row.fuel).sort()).toEqual(['diesel', 'kerosene', 'lpg', 'petrol_regular'])
    const lpg = rows.find((row) => row.fuel === 'lpg')!
    expect(lpg.unit).toBe('kg')
    expect(lpg.pricePerLitre).toBeNull()
    expect(lpg.grade).toBe('Liquefied Petroleum Gas (LPG)')
    expect(rows.every((row) => row.currency === 'PKR' && row.definition === 'regulated' && row.effectiveDate === '2026-12-08')).toBe(true)
  })

  it('reads Pakistan time in AutoOnes stamps as UTC+5', () => {
    const rows = autoonesFromPayload(AUTOONES_PAYLOAD, RETRIEVED)
    const petrol = rows.find((row) => row.fuel === 'petrol_regular')!
    expect(petrol.price).toBe(312)
    // "2026-12-03 00:00:08" in Pakistan is the evening of the 2nd in UTC.
    expect(petrol.observedAt).toBe('2026-12-02T19:00:08.000Z')
    expect(petrol.effectiveDate).toBe('2026-12-08')
  })

  it('keeps the more specific OpenVan grade and normalises gallons', () => {
    const rows = openvanFromPayload(OPENVAN_PAYLOAD, RETRIEVED)
    const germany = rows.filter((row) => row.country === 'DE')
    expect(germany.find((row) => row.fuel === 'petrol_regular')?.price).toBe(1.7)
    const usa = rows.find((row) => row.country === 'US' && row.fuel === 'petrol_regular')!
    // The source unit is kept as the source sells it, and the litre figure beside it
    // is the exact conversion rather than a replacement for the gallon price.
    expect(usa.unit).toBe('gallon')
    expect(usa.price).toBe(3.15)
    expect(usa.pricePerLitre).toBeCloseTo(3.15 / 3.785411784, 3)
    // A grade we have no mapping for is dropped, never guessed into a category.
    expect(rows.some((row) => row.grade === 'jet_fuel')).toBe(false)
    expect(rows.every((row) => row.definition === 'market_reported' && row.effectiveDate === null)).toBe(true)
  })
})

describe('one sweep', () => {
  it('stores a price once and adds no history when nothing changed', async () => {
    const store = createMemoryStore()
    await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: fakeGetJson() })
    const first = await store.version()
    expect(first).toBeGreaterThan(0)

    await runSync({ store, providers: [oilprices], now: NOW + 900_000, force: true, getJson: fakeGetJson() })
    expect(await store.version()).toBe(first)
    expect(store._rows()).toHaveLength(4)
  })

  it('keeps the old row as history when a price actually moves', async () => {
    const store = createMemoryStore()
    await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: fakeGetJson() })
    const firstVersion = await store.version()

    const moved = { effectiveDate: '2026-12-15', products: [{ product: 'Petrol (Motor Spirit)', pricePkr: 320, unit: 'litre' }] }
    const stamp = new Date(NOW + 7 * 86_400_000).toISOString()
    const provider: Provider = {
      meta: OILPRICES_META,
      fetchAll: async () => oilpricesFromPayload(moved, stamp),
    }
    await runSync({ store, providers: [provider], now: NOW + 7 * 86_400_000, force: true, getJson: fakeGetJson() })

    const petrolRows = store._rows().filter((row) => row.fuel === 'petrol_regular')
    expect(petrolRows).toHaveLength(2)
    expect(petrolRows.filter((row) => row.current)).toHaveLength(1)
    expect(petrolRows.find((row) => row.current)?.price).toBe(320)
    expect(await store.version()).toBe(firstVersion + 1)

    // The previous figure survives in the history the chart reads.
    const history = await store.history('PK', 'petrol_regular')
    expect(history.map((row) => row.price)).toEqual([320, 315])
  })

  it('converts to USD with the daily rate file and refuses to guess without one', async () => {
    const store = createMemoryStore()
    const convert = await usdConverter(fakeGetJson() as never, NOW)
    expect(convert('PKR').rate).toBe(280)
    expect(convert('USD').rate).toBe(1)
    expect(convert('XYZ').rate).toBeNull()

    await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: fakeGetJson() })
    const petrol = (await store.current('PK')).find((row) => row.fuel === 'petrol_regular')!
    expect(petrol.priceUsd).toBeCloseTo(315 / 280, 4)
    expect(petrol.usdRateDate).toBe('2026-12-09')
  })

  it('leaves the dollar figure empty when the rate is missing, and keeps the local price', async () => {
    resetSyncState()
    const store = createMemoryStore()
    const noRates = async (url: string) =>
      url.includes('oilprices') ? OILPRICES_PAYLOAD : { date: '2026-12-09', usd: {} }
    await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: noRates as never })
    const petrol = (await store.current('PK')).find((row) => row.fuel === 'petrol_regular')!
    expect(petrol.price).toBe(315)
    expect(petrol.priceUsd).toBeNull()
  })

  it('keeps one provider failure away from the others', async () => {
    const store = createMemoryStore()
    const broken: Provider = {
      meta: OPENVAN_META,
      fetchAll: async () => {
        throw new Error('the provider answered 503')
      },
    }

    const outcome = await runSync({ store, providers: [broken, oilprices], now: NOW, force: true, getJson: fakeGetJson() })

    const failed = outcome.runs.find((run) => run.source === OPENVAN_META.id)!
    const worked = outcome.runs.find((run) => run.source === OILPRICES_META.id)!
    expect(failed.ok).toBe(false)
    expect(failed.error).toContain('503')
    expect(worked.ok).toBe(true)
    expect(await store.current('PK')).not.toHaveLength(0)
  })

  it('backs a failing provider off instead of asking again straight away', async () => {
    const store = createMemoryStore()
    let calls = 0
    const broken: Provider = {
      meta: OPENVAN_META,
      fetchAll: async () => {
        calls += 1
        throw new Error('rate limited')
      },
    }

    await runSync({ store, providers: [broken], now: NOW, force: true, getJson: fakeGetJson() })
    expect(providerState(OPENVAN_META.id).backoffUntil).not.toBeNull()

    const second = await runSync({ store, providers: [broken], now: NOW + 1_000, force: false, getJson: fakeGetJson() })
    expect(second.ran).toBe(false)
    expect(calls).toBe(1)
  })

  it('starts one sweep at a time, whoever asked for it', async () => {
    const store = createMemoryStore()
    const hold = await store.lock('fuel-sync', 'someone-else', 60_000)
    expect(hold).not.toBeNull()

    const outcome = await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: fakeGetJson() })
    expect(outcome.ran).toBe(false)
    expect(outcome.reason).toContain('lock')
    expect(store._rows()).toHaveLength(0)

    await hold?.()
    const after = await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: fakeGetJson() })
    expect(after.ran).toBe(true)
  })

  it('does not re-ask a provider that is inside its own interval', async () => {
    const store = createMemoryStore()
    await runSync({ store, providers: [oilprices], now: NOW, force: true, getJson: fakeGetJson() })

    const soon = await runSync({ store, providers: [oilprices], now: NOW + 60_000, force: false, getJson: fakeGetJson() })
    expect(soon.ran).toBe(false)
  })

  it('publishes an official figure for Pakistan and a corroborated one where a second source agrees', async () => {
    const store = createMemoryStore()
    await runSync({ store, providers: [oilprices, autoones, openvan], now: NOW, force: true, getJson: fakeGetJson() })
    setStore(store)

    const prices = await resolvedPrices(store, NOW)
    const pkPetrol = prices.find((row) => row.country === 'PK' && row.fuel === 'petrol_regular')!
    expect(pkPetrol.status).toBe('official')
    expect(pkPetrol.price).toBe(315)
    // Two sources for the same regulated quantity, both kept as evidence.
    expect(pkPetrol.evidence.length).toBe(2)
    expect(pkPetrol.disputed).toBe(false)

    const dePetrol = prices.find((row) => row.country === 'DE' && row.fuel === 'petrol_regular')!
    expect(dePetrol.currency).toBe('EUR')
    expect(dePetrol.status).toBe('single')
  })
})

describe('the store', () => {
  it('records a run per provider with counts and timing', async () => {
    const store = createMemoryStore()
    await runSync({ store, providers: [oilprices, openvan], now: NOW, force: true, getJson: fakeGetJson() })
    const runs = store._runs()
    expect(runs).toHaveLength(2)
    expect(runs.every((run) => run.ok && run.records > 0 && run.ms >= 0)).toBe(true)
    expect(runs.find((run) => run.source === OPENVAN_META.id)?.countries).toBe(2)
  })

  it('lets an expired lock be taken over, so a dead sweep cannot wedge the system', async () => {
    const store = createMemoryStore()
    const first = await store.lock('fuel-sync', 'dead-instance', 10)
    expect(first).not.toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 25))
    const second = await store.lock('fuel-sync', 'live-instance', 10_000)
    expect(second).not.toBeNull()
  })
})
