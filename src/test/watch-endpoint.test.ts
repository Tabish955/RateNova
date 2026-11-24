import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../../api/watch'
import { nextDay } from '../lib/format'

const TODAY = new Date().toISOString().slice(0, 10)
const TOMORROW = nextDay(TODAY)

type Sent = { status: number; headers: Record<string, string>; body: Record<string, unknown> }

function call(request: { method?: string; url?: string } = {}) {
  const sent: Sent = { status: 0, headers: {}, body: {} }
  const response = {
    status(code: number) {
      sent.status = code
      return response
    },
    setHeader(name: string, value: string) {
      sent.headers[name] = value
    },
    json(body: unknown) {
      sent.body = body as Record<string, unknown>
    },
  }

  return Promise.resolve(handler({ method: 'GET', ...request }, response)).then(() => sent)
}

function reply(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as unknown as Response
}

function stubUpstreams(handlerFor: (url: string) => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => handlerFor(String(input)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('/api/watch', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks for the day after the one on screen, busted so a cached 404 cannot hide it', async () => {
    const fetchMock = stubUpstreams(() => reply({ error: 'not published' }, 404))

    const sent = await call({ url: `/?base=USD&since=${TODAY}&wait=2` })

    const urls = fetchMock.mock.calls.map((row) => String(row[0]))
    // The fast probes all target the day after `since`, and each carries a buster
    // so an edge holding yesterday's 404 cannot hide the publish.
    const busted = urls.filter((url) => url.includes(TOMORROW) && url.includes('?cb='))
    expect(urls.length).toBeGreaterThan(1)
    expect(busted.length).toBeGreaterThanOrEqual(4)
    expect(busted.every((url) => !url.includes('unpkg'))).toBe(true)
    expect(sent.status).toBe(200)
    expect(sent.body.changed).toBe(false)
    expect(Number(sent.body.probes)).toBeGreaterThan(1)
  })

  it('answers as soon as one mirror has the next day, with the whole table', async () => {
    stubUpstreams((url) =>
      url.includes('pages.dev')
        ? reply({ date: TOMORROW, usd: { pkr: 278.5, eur: 0.92 } })
        : reply({ error: 'not yet' }, 404),
    )

    const sent = await call({ url: `/?base=USD&since=${TODAY}&wait=20` })

    expect(sent.status).toBe(200)
    expect(sent.body).toMatchObject({ changed: true, date: TOMORROW, source: 'probe', base: 'usd' })
    expect((sent.body.rates as Record<string, number>).pkr).toBeCloseTo(278.5, 6)
    // It came back well inside the twenty seconds it was allowed to hold.
    expect(Number(sent.body.waitedMs)).toBeLessThan(2_000)
  })

  it('does not answer with a file that is not later than the day on screen', async () => {
    stubUpstreams(() => reply({ date: TODAY, usd: { pkr: 277.04 } }))

    const sent = await call({ url: `/?base=USD&since=${TODAY}&wait=2` })
    expect(sent.body.changed).toBe(false)
  })

  it('refuses a bad code, a missing date and anything that is not a read', async () => {
    stubUpstreams(() => reply({ error: 'not yet' }, 404))

    expect((await call({ url: '/?base=USD' })).status).toBe(400)
    expect((await call({ url: `/?base=<x>&since=${TODAY}` })).status).toBe(400)
    expect((await call({ url: `/since=${TODAY}` })).status).toBe(400)
    expect((await call({ method: 'POST', url: `/?since=${TODAY}` })).status).toBe(405)
  })

  it('never caches its answer', async () => {
    stubUpstreams(() => reply({ error: 'not yet' }, 404))
    const sent = await call({ url: `/?since=${TODAY}&wait=2` })
    expect(sent.headers['Cache-Control']).toBe('no-store, max-age=0')
  })
})
