import { vi } from 'vitest'

export const CURRENCIES: Record<string, string> = {
  usd: 'US Dollar',
  eur: 'Euro',
  gbp: 'British Pound',
  pkr: 'Pakistani Rupee',
  inr: 'Indian Rupee',
  aed: 'Emirati Dirham',
  sar: 'Saudi Riyal',
  jpy: 'Japanese Yen',
  chf: 'Swiss Franc',
  btc: 'Bitcoin',
}

export const USD_TABLE: Record<string, number> = {
  usd: 1,
  eur: 0.90902884,
  gbp: 0.76168922,
  pkr: 276.38228878,
  inr: 92.80660333,
  aed: 3.6725,
  sar: 3.75,
  jpy: 158.96367154,
  chf: 0.8842,
  btc: 0.0000104,
}

const EUR_TABLE = { eur: 1, usd: 1.1001, gbp: 0.8378, pkr: 304.02 }
const GBP_TABLE = { gbp: 1, usd: 1.3128, eur: 1.1935, pkr: 362.9 }
const PKR_TABLE = { pkr: 1, usd: 0.003618, eur: 0.003289, gbp: 0.002755 }

const BY_BASE: Record<string, Record<string, number>> = {
  usd: USD_TABLE,
  eur: EUR_TABLE,
  gbp: GBP_TABLE,
  pkr: PKR_TABLE,
}

function tableFor(base: string, date?: string): Record<string, number> {
  const baseTable = BY_BASE[base] ?? USD_TABLE
  if (!date) return baseTable
  const day = Number(date.slice(8, 10))
  const drift = ((day % 5) - 2) * 0.6
  const next: Record<string, number> = { ...baseTable }
  next.pkr = (baseTable.pkr ?? 276.38) + drift
  return next
}

function json(data: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => data,
  } as unknown as Response
}

/** The day the fixtures describe. Every test runs on it, whatever the machine says. */
export const TEST_NOW = Date.parse('2026-11-23T09:30:00Z')
export const TEST_TODAY = '2026-11-23'

export type MockOptions = { failRates?: boolean }

export function mockApi(options: MockOptions = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)

    // The page checks the server's clock before naming a day; answer with the
    // suite's fixed date so the rate file it asks for is predictable.
    if (url.includes('/api/clock')) return json({ now: new Date(TEST_NOW).toISOString(), date: TEST_TODAY })

    if (url.includes('currencies.json')) return json(CURRENCIES)

    const code = url.match(/currencies\/([a-z0-9]+)\.json/)?.[1] ?? 'usd'
    const date = url.match(/(\d{4}-\d{2}-\d{2})/)?.[1]

    if (options.failRates && code === 'usd') {
      throw new Error('network unavailable')
    }

    // Drift exists to make a series vary day to day; today's own file is exact,
    // which is what the desk prints.
    const table = tableFor(code, date === TEST_TODAY ? undefined : date)
    return json({ date: date ?? TEST_TODAY, [code]: table })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
