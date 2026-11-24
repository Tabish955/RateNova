import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchLatestRates } from '../lib/api'
import { utcToday } from '../lib/clock'
import { mockApi } from './fixtures'

function reply(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as unknown as Response
}

const file = (date: string, pkr = 275.5) => ({ date, usd: { pkr, eur: 0.9 } })

function stub(handler: (url: string) => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => handler(String(input)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const host = (url: string) => (url.includes('jsdelivr') ? 'jsdelivr' : 'pages')

/** The public mirrors, without our own endpoint, which is asked as well. */
const mirrorUrls = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.map((call) => String(call[0])).filter((url) => !url.startsWith('/api/rates'))

const ownEndpoint = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.map((call) => String(call[0])).filter((url) => url.startsWith('/api/rates'))

describe('asking for the newest published day', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("asks every mirror for the day’s own file, never the alias, when it exists", async () => {
    const fetchMock = mockApi()
    await fetchLatestRates('usd')

    const urls = mirrorUrls(fetchMock as unknown as ReturnType<typeof stub>)
    expect(urls).toHaveLength(3)
    expect(urls.every((url) => url.includes(`@${utcToday()}`) || url.includes(`/${utcToday()}.`))).toBe(true)
    expect(urls.some((url) => url.includes('latest'))).toBe(false)
  })

  it('asks our own endpoint as well, in the same breath', async () => {
    const fetchMock = mockApi()
    await fetchLatestRates('usd')

    expect(ownEndpoint(fetchMock as unknown as ReturnType<typeof stub>)).toEqual(['/api/rates?base=usd'])
  })

  it('takes the newer mirror, not the first one to answer', async () => {
    // The reported bug: one mirror still hands back yesterday's file.
    const yesterday = '2026-11-22'
    stub((url) =>
      url.startsWith('/api/rates')
        ? reply({ error: 'down' }, 404)
        : host(url) === 'jsdelivr'
          ? reply(file(yesterday, 999))
          : reply(file(utcToday(), 275.5)),
    )

    const result = await fetchLatestRates('usd')
    expect(result.date).toBe(utcToday())
    expect(result.rates.pkr).toBeCloseTo(275.5, 6)
  })

  it('falls back to the aliases when no mirror has today yet, and still takes the newer one', async () => {
    const fetchMock = stub((url) => {
      if (url.startsWith('/api/rates')) return reply({ error: 'down' }, 404)
      if (url.includes(`@${utcToday()}`) || url.includes(`/${utcToday()}.`)) {
        return reply({ error: 'not published yet' }, 404)
      }
      return host(url) === 'jsdelivr' ? reply(file('2026-11-21', 900)) : reply(file('2026-11-23', 275.5))
    })

    const result = await fetchLatestRates('usd')
    expect(result.date).toBe('2026-11-23')
    expect(result.rates.pkr).toBeCloseTo(275.5, 6)

    const aliases = mirrorUrls(fetchMock).filter((url) => url.includes('latest'))
    expect(aliases).toHaveLength(3)
    // Scoped to the day, so a cached alias reply from yesterday cannot answer today.
    expect(aliases.every((url) => url.includes(`?d=${utcToday()}`))).toBe(true)
  })

  it('adds a cache buster on a forced refresh, and asks the endpoint to look again too', async () => {
    const fetchMock = mockApi()
    await fetchLatestRates('usd', undefined, { fresh: true })

    const urls = mirrorUrls(fetchMock as unknown as ReturnType<typeof stub>)
    expect(urls.every((url) => url.includes('?cb='))).toBe(true)
    expect(ownEndpoint(fetchMock as unknown as ReturnType<typeof stub>)).toEqual([
      '/api/rates?base=usd&fresh=1',
    ])
  })

  it('reports the failure when nothing answers', async () => {
    stub(() => reply({ error: 'down' }, 503))
    await expect(fetchLatestRates('usd')).rejects.toThrow(/Request failed with status 503/)
  })
})

describe('our own endpoint and the mirrors, side by side', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('takes the endpoint’s file when it is newer than the mirrors', async () => {
    stub((url) =>
      url.startsWith('/api/rates')
        ? reply({ date: utcToday(), source: 'unpkg', rates: { pkr: 277.039652 }, mirrors: [] })
        : reply(file('2026-11-22', 900)),
    )

    const result = await fetchLatestRates('usd')
    expect(result.date).toBe(utcToday())
    expect(result.rates.pkr).toBeCloseTo(277.039652, 6)
    expect(result.source).toBe('unpkg')
  })

  it('takes a mirror’s file when the endpoint answers with an older day', async () => {
    stub((url) =>
      url.startsWith('/api/rates')
        ? reply({ date: '2026-11-22', source: 'jsDelivr', rates: { pkr: 261.4 } })
        : reply(file(utcToday(), 277.039652)),
    )

    const result = await fetchLatestRates('usd')
    expect(result.date).toBe(utcToday())
    expect(result.rates.pkr).toBeCloseTo(277.039652, 6)
  })

  it('still converts when the endpoint is missing entirely', async () => {
    stub((url) => (url.startsWith('/api/rates') ? reply({ error: 'Not found' }, 404) : reply(file(utcToday(), 277.039652))))

    const result = await fetchLatestRates('usd')
    expect(result.rates.pkr).toBeCloseTo(277.039652, 6)
    expect(result.date).toBe(utcToday())
  })

  it('keeps the provenance of whichever answer won', async () => {
    stub((url) =>
      url.startsWith('/api/rates')
        ? reply({ date: utcToday(), source: 'unpkg', rates: { pkr: 277.039652 }, mirrors: [] })
        : reply(file(utcToday(), 277.039652)),
    )

    // Same day from both paths: the endpoint wins, because it carries the record.
    const result = await fetchLatestRates('usd')
    expect(result.source).toBe('unpkg')
  })
})
