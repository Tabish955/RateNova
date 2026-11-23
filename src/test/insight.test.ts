import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestInsight } from '../lib/insight'
import { insightStats, localInsight } from '../lib/insight-core'

const POINTS = [
  { date: '2026-10-24', rate: 100 },
  { date: '2026-11-01', rate: 98 },
  { date: '2026-11-15', rate: 104 },
  { date: '2026-11-23', rate: 110 },
]

describe('insight maths', () => {
  it('reads the window off the points', () => {
    const stats = insightStats(POINTS)
    expect(stats).not.toBeNull()
    expect(stats?.window).toBe(4)
    expect(stats?.change).toBeCloseTo(10, 5)
    expect(stats?.high).toBe(110)
    expect(stats?.low).toBe(98)
  })

  it('ignores unusable points and needs two of them', () => {
    expect(insightStats([{ date: '2026-11-01', rate: 0 }])).toBeNull()
    expect(
      insightStats([
        { date: '2026-11-01', rate: 5 },
        { date: '2026-11-02', rate: Number.NaN },
        { date: '2026-11-03', rate: 6 },
      ])?.window,
    ).toBe(2)
  })

  it('writes a readout from the numbers alone', () => {
    const stats = insightStats(POINTS)!
    const text = localInsight(stats, 'USD', 'PKR', (value) => value.toFixed(2))
    expect(text).toContain('USD to PKR rose 10.00%')
    expect(text).toContain('between 98.00 and 110.00')
    expect(text).toContain('not a forecast')
  })
})

describe('insight request', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.sessionStorage.clear()
  })

  it('falls back to the computed readout when the endpoint is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline')
    }))
    const result = await requestInsight({ from: 'USD', to: 'PKR', range: '30D', points: POINTS })
    expect(result?.source).toBe('local')
    expect(result?.text).toContain('USD to PKR')
  })

  it('keeps an answer from the endpoint and caches it', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ text: 'The pair firmed through the month.', source: 'ai' }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const first = await requestInsight({ from: 'USD', to: 'PKR', range: '30D', points: POINTS })
    expect(first).toEqual({ text: 'The pair firmed through the month.', source: 'ai' })

    const second = await requestInsight({ from: 'USD', to: 'PKR', range: '30D', points: POINTS })
    expect(second?.source).toBe('ai')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
