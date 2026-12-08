import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler, { resetCollections } from '../../api/rates'
import pairHandler, { resetCollections as resetPairCollections } from '../../api/rate'

/** The endpoint dates its reply from the real clock, so the suite does the same. */
const utcToday = () => new Date().toISOString().slice(0, 10)

type Sent = {
  status: number
  headers: Record<string, string>
  body: Record<string, unknown>
}

function call(
  request: { method?: string; url?: string; query?: Record<string, string> } = {},
  endpoint: typeof handler = handler,
) {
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

  return Promise.resolve(endpoint({ method: 'GET', ...request }, response)).then(() => sent)
}

function reply(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as unknown as Response
}

const file = (date: string, pkr: number) => ({ date, usd: { pkr, eur: 0.909029 } })

function stubUpstreams(handlerFor: (url: string) => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => handlerFor(String(input)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('/api/rates', () => {
  // The endpoint shares one upstream collection per minute per instance, which is the
  // point of it; each case starts from a clean slate so it reads its own stub.
  beforeEach(() => {
    resetCollections()
    resetPairCollections()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('answers with the figure, its day, its source and a sentence a person can read', async () => {
    // One mirror is a day behind; the other has today's file, and wins on the date inside it.
    stubUpstreams((url) => (url.includes('unpkg') ? reply(file(utcToday(), 277.039652)) : reply(file('2026-11-22', 276.382289))))

    const sent = await call({ url: '/?base=USD&target=PKR' })

    expect(sent.status).toBe(200)
    // Shared, bounded: the mirrors were read once and the answer may be reused.
    expect(sent.headers['Cache-Control']).toBe('public, max-age=0, s-maxage=120, stale-while-revalidate=3600')
    expect(sent.body.date).toBe(utcToday())
    expect(sent.body.rate).toBeCloseTo(277.039652, 6)
    expect(sent.body.source).toBe('unpkg')
    expect(sent.body.behind).toBe(false)
    expect(sent.body.base).toBe('usd')
    expect(sent.body.target).toBe('pkr')
    expect(`${sent.body.note}`).toContain('USD → PKR = 277.039652')
    expect(`${sent.body.note}`).toMatch(/file dated \d{4}-\d{2}-\d{2}/)
  })

  it('lists what every mirror said, so the check can be read rather than trusted', async () => {
    stubUpstreams((url) => (url.includes('jsdelivr') ? reply({ error: 'nope' }, 404) : reply(file(utcToday(), 277.039652))))

    const sent = await call({ url: '/?base=USD' })
    const mirrors = sent.body.mirrors as Array<Record<string, unknown>>

    // Three dated asks. No alias ask follows, because two mirrors did have today's file.
    expect(mirrors).toHaveLength(3)
    expect(mirrors.every((row) => row.phase === 'dated')).toBe(true)
    expect(mirrors.find((row) => row.mirror === 'jsDelivr')).toMatchObject({ ok: false, status: 404 })
    expect(mirrors.find((row) => row.mirror === 'unpkg')).toMatchObject({ ok: true, date: utcToday() })
  })

  it('says when the newest published day is behind today, without calling it an error', async () => {
    stubUpstreams((url) =>
      url.includes('latest') ? reply(file('2026-11-20', 260.1)) : reply({ error: 'not yet' }, 404),
    )

    const sent = await call({ url: '/?base=USD&target=PKR' })
    expect(sent.status).toBe(200)
    expect(sent.body.date).toBe('2026-11-20')
    expect(sent.body.behind).toBe(true)
    expect(`${sent.body.note}`).toMatch(/not published yet/)
  })

  it('reports a total failure as a failure, with the attempts attached', async () => {
    stubUpstreams(() => reply({ error: 'down' }, 503))

    const sent = await call({ url: '/?base=USD' })
    expect(sent.status).toBe(502)
    expect(sent.body.ok).toBe(false)
    expect(`${sent.body.note}`).toContain('No mirror answered')
    expect((sent.body.mirrors as unknown[]).length).toBe(6)
  })

  it('takes the query from Vercel’s parsed object as well as the URL', async () => {
    stubUpstreams(() => reply(file(utcToday(), 277.039652)))

    const parsed = await call({ url: '/', query: { base: 'USD', target: 'PKR', fresh: '1' } })
    expect(parsed.status).toBe(200)
    expect(parsed.body.target).toBe('pkr')
  })

  it('refuses a bad code and anything that is not a read', async () => {
    stubUpstreams(() => reply(file(utcToday(), 277.039652)))

    const bad = await call({ url: '/?base=<script>' })
    expect(bad.status).toBe(400)

    const post = await call({ method: 'POST', url: '/' })
    expect(post.status).toBe(405)
  })

  it('asks the mirrors once for a crowd, and marks the answer reusable', async () => {
    const upstreams = stubUpstreams(() => reply(file(utcToday(), 277.039652)))

    const first = await call({ url: '/?base=USD&target=PKR' })
    const second = await call({ url: '/?base=USD&target=PKR' })

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(second.body.rate).toBe(first.body.rate)
    // The second visitor waited on the first one's promise: no extra upstream reads.
    const asked = upstreams.mock.calls.length
    expect(asked).toBeGreaterThan(0)
    // The answer says when the mirrors were read, not when it was written.
    expect(second.body.checkedAt).toBe(first.body.checkedAt)

    // A caller that genuinely needs the files re-read asks for it, and gets a reply
    // nobody is allowed to keep.
    const fresh = await call({ url: '/?base=USD&target=PKR&fresh=1' })
    expect(upstreams.mock.calls.length).toBe(asked * 2)
    expect(fresh.headers['Cache-Control']).toBe('no-store, max-age=0')
    expect(Date.parse(`${fresh.body.checkedAt}`)).toBeGreaterThanOrEqual(Date.parse(`${first.body.checkedAt}`))
  })

  it('defaults to USD when no base is given', async () => {
    stubUpstreams(() => reply(file(utcToday(), 277.039652)))

    const sent = await call({ url: '/' })
    expect(sent.body.base).toBe('usd')
    expect(sent.body.rate).toBeNull()
  })
})

describe('/api/rate, the one-pair twin', () => {
  beforeEach(() => {
    resetCollections()
    resetPairCollections()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('answers with the five fields another service can be compared against', async () => {
    stubUpstreams((url) =>
      url.includes('unpkg') ? reply(file(utcToday(), 277.039652)) : reply(file('2026-11-22', 276.382289)),
    )

    const sent = await call({ url: '/?from=USD&to=PKR' }, pairHandler as unknown as typeof handler)

    expect(sent.status).toBe(200)
    // Shared, bounded: the mirrors were read once and the answer may be reused.
    expect(sent.headers['Cache-Control']).toBe('public, max-age=0, s-maxage=120, stale-while-revalidate=3600')
    expect(sent.body).toMatchObject({
      date: utcToday(),
      rate: 277.039652,
      source: 'unpkg',
      from: 'usd',
      to: 'pkr',
      behind: false,
    })
    expect(`${sent.body.upstreamUrl}`).toContain('unpkg')
    expect(`${sent.body.upstreamUrl}`).toContain(utcToday())
    expect(`${sent.body.fetchedAt}`).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('accepts the base/target spelling as well, so both endpoints agree', async () => {
    stubUpstreams(() => reply(file(utcToday(), 277.039652)))

    const sent = await call({ url: '/?base=USD&target=PKR' }, pairHandler as unknown as typeof handler)
    expect(sent.status).toBe(200)
    expect(sent.body.rate).toBeCloseTo(277.039652, 6)
  })

  it('refuses a missing pair, a bad code and anything that is not a read', async () => {
    stubUpstreams(() => reply(file(utcToday(), 277.039652)))

    const missing = await call({ url: '/?from=USD' }, pairHandler as unknown as typeof handler)
    expect(missing.status).toBe(400)

    const bad = await call({ url: '/?from=USD&to=<b>' }, pairHandler as unknown as typeof handler)
    expect(bad.status).toBe(400)

    const post = await call({ method: 'POST', url: '/?from=USD&to=PKR' }, pairHandler as unknown as typeof handler)
    expect(post.status).toBe(405)
  })

  it('says so plainly when no mirror answered, rather than inventing a figure', async () => {
    stubUpstreams(() => reply({ error: 'down' }, 503))

    const sent = await call({ url: '/?from=USD&to=PKR' }, pairHandler as unknown as typeof handler)
    expect(sent.status).toBe(502)
    expect(sent.body).toMatchObject({ date: null, rate: null, source: null })
    expect((sent.body.mirrors as unknown[]).length).toBe(6)
  })
})
