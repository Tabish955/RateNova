import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchLatestRates } from '../lib/api'
import { utcToday } from '../lib/clock'
import { mockApi } from './fixtures'

function reply(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as unknown as Response
}

describe('asking for the newest published day', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks for the day\u2019s own file before the moving alias', async () => {
    const fetchMock = mockApi()
    await fetchLatestRates('usd')

    const first = String(fetchMock.mock.calls[0][0])
    expect(first).toContain(`@${utcToday()}/v1/currencies/usd.json`)
    expect(first).not.toContain('@latest')
  })

  it('falls back to the alias while the day\u2019s file is not published yet', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes(`@${utcToday()}`)) return reply({ error: 'not published yet' }, 404)
      return reply({ date: '2026-11-22', usd: { pkr: 275.5, eur: 0.9 } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const file = await fetchLatestRates('usd')
    expect(file.date).toBe('2026-11-22')
    expect(file.rates.pkr).toBeCloseTo(275.5, 6)

    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls[0]).toContain(`@${utcToday()}`)
    expect(urls[1]).toContain('@latest')
  })
})
