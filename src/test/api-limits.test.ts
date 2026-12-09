import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ratesHandler, { resetCollections } from '../../api/rates'
import pairHandler from '../../api/rate'
import { allow, clientKey, resetLimits } from '../lib/insight-guard'
import { guard as fuelApiGuard } from '../../api/v1/fuel-prices/_shared'

/**
 * The ceilings in front of the read-only endpoints.
 *
 * Currency endpoints have a modest per-instance caller cap plus a tighter cap on
 * `fresh=1`, which bypasses shared caching and fans out to upstream mirrors. These
 * tests pin the refusal boundaries and Retry-After response so they cannot be
 * quietly raised or lost in a refactor.
 */

const IP = '203.0.113.9'

function call(
  headers: Record<string, string> = { 'x-real-ip': IP },
  query: Record<string, string> = {},
  endpoint: typeof ratesHandler | typeof pairHandler = ratesHandler,
  url = '/api/rates',
) {
  const sent = { status: 0, headers: {} as Record<string, string>, body: {} as Record<string, unknown> }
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
  return Promise.resolve(endpoint({ method: 'GET', url, headers, query }, response)).then(() => sent)
}

function reply(data: unknown) {
  return { ok: true, status: 200, json: async () => data } as unknown as Response
}

describe('clientKey', () => {
  it('believes the proxy, not the caller', () => {
    // The left-most X-Forwarded-For entry is whatever the caller typed. The last
    // hop is the one Vercel appended, and that is the only one worth counting.
    const spoofed = { 'x-forwarded-for': '1.2.3.4, 203.0.113.9' }
    expect(clientKey(spoofed)).toBe('203.0.113.9')
  })

  it('prefers x-real-ip and falls back to a single bucket', () => {
    expect(clientKey({ 'x-real-ip': '198.51.100.7', 'x-forwarded-for': '1.2.3.4' })).toBe('198.51.100.7')
    expect(clientKey({})).toBe('unknown')
  })
})

describe('fuel API request identity', () => {
  it('does not let a caller rotate the left-most forwarded address to evade the per-IP limit', () => {
    const trustedIp = '198.51.100.77'
    const response = {
      setHeader: vi.fn(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    }

    for (let index = 0; index < 120; index += 1) {
      expect(
        fuelApiGuard(
          {
            method: 'GET',
            headers: {
              'x-real-ip': trustedIp,
              'x-forwarded-for': `spoof-${index}, ${trustedIp}`,
            },
          },
          response,
        ),
      ).toBe(true)
    }

    expect(
      fuelApiGuard(
        {
          method: 'GET',
          headers: {
            'x-real-ip': trustedIp,
            'x-forwarded-for': `another-spoof, ${trustedIp}`,
          },
        },
        response,
      ),
    ).toBe(false)
    expect(response.status).toHaveBeenCalledWith(429)
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String))
  })
})

describe('allow', () => {
  beforeEach(() => resetLimits())

  it('refuses past the burst and says when to come back', () => {
    const policy = { burst: 3, burstMs: 60_000, day: 10, dayMs: 86_400_000 }
    const start = 1_700_000_000_000
    expect(allow('a', policy, start).ok).toBe(true)
    expect(allow('a', policy, start + 1).ok).toBe(true)
    expect(allow('a', policy, start + 2).ok).toBe(true)
    const refused = allow('a', policy, start + 3)
    expect(refused.ok).toBe(false)
    if (!refused.ok) expect(refused.retryAfter).toBeGreaterThan(0)
    // Another address has its own allowance.
    expect(allow('b', policy, start + 3).ok).toBe(true)
  })

  it('holds the daily ceiling after the burst window has passed', () => {
    const policy = { burst: 1, burstMs: 1_000, day: 3, dayMs: 86_400_000 }
    const start = 1_700_000_000_000
    // One an hour apart: never in burst, so only the daily ceiling can refuse.
    for (const offset of [0, 3_600_000, 7_200_000]) expect(allow('c', policy, start + offset).ok).toBe(true)
    expect(allow('c', policy, start + 10_800_000).ok).toBe(false)
  })
})

describe('/api/rates allowance', () => {
  beforeEach(() => {
    resetCollections()
    resetLimits()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply({ date: new Date().toISOString().slice(0, 10), usd: { pkr: 281.42 } })),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resetLimits()
  })

  it('allows 30 requests per minute, then returns 429 with Retry-After', async () => {
    let last = await call()
    for (let i = 0; i < 29; i += 1) last = await call()
    expect(last.status).toBe(200)

    const refused = await call()
    expect(refused.status).toBe(429)
    expect(Number(refused.headers['Retry-After'])).toBeGreaterThan(0)
    expect(String(refused.body.error)).toMatch(/retry after/i)
  })

  it('applies the standard cap to the compact single-pair endpoint too', async () => {
    let last = { status: 0, headers: {}, body: {} } as Awaited<ReturnType<typeof call>>
    for (let i = 0; i < 30; i += 1) last = await call({ 'x-real-ip': IP }, { from: 'usd', to: 'pkr' }, pairHandler, '/api/rate')
    expect(last.status).toBe(200)
    const refused = await call({ 'x-real-ip': IP }, { from: 'usd', to: 'pkr' }, pairHandler, '/api/rate')
    expect(refused.status).toBe(429)
    expect(Number(refused.headers['Retry-After'])).toBeGreaterThan(0)
  })

  it('limits uncached fresh mirror checks to five per minute', async () => {
    let last = { status: 0, headers: {}, body: {} } as Awaited<ReturnType<typeof call>>
    for (let i = 0; i < 5; i += 1) last = await call({ 'x-real-ip': IP }, { fresh: '1' })
    expect(last.status).toBe(200)
    const refused = await call({ 'x-real-ip': IP }, { fresh: '1' })
    expect(refused.status).toBe(429)
    expect(Number(refused.headers['Retry-After'])).toBeGreaterThan(0)
    expect(String(refused.body.error)).toMatch(/5 per minute/)
  })
})
