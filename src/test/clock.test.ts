import { describe, expect, it, vi } from 'vitest'
import {
  clockSource,
  ensureClock,
  localToday,
  resetClock,
  serverNow,
  setServerTime,
  syncClock,
  utcToday,
} from '../lib/clock'
import { checkedLabel, dayGap, rateAgeNote } from '../lib/freshness'

const SERVER_NOW = '2026-11-24T09:15:00.000Z'

describe('the corrected clock', () => {
  it('starts on the device clock', () => {
    resetClock()
    expect(clockSource()).toBe('device')
    expect(Math.abs(serverNow() - Date.now())).toBeLessThan(10)
  })

  it('takes the server’s reading, not the device’s', () => {
    resetClock()
    // The device is three days fast; the reply arrived when it said 27 Nov.
    const deviceSays = Date.parse('2026-11-27T09:15:00.000Z')
    vi.spyOn(Date, 'now').mockReturnValue(deviceSays)

    setServerTime(SERVER_NOW, deviceSays)
    expect(clockSource()).toBe('server')
    expect(utcToday()).toBe('2026-11-24')
    expect(new Date(serverNow()).toISOString()).toBe(SERVER_NOW)

    // Ten minutes later on the device, still the server's day plus ten minutes.
    vi.spyOn(Date, 'now').mockReturnValue(deviceSays + 10 * 60 * 1000)
    expect(new Date(serverNow()).toISOString()).toBe('2026-11-24T09:25:00.000Z')
    vi.restoreAllMocks()
  })

  it('refuses a reply that is not a date', () => {
    resetClock()
    expect(setServerTime('not a date')).toBe(false)
    expect(clockSource()).toBe('device')
  })

  it('reads the calendar day in UTC and where the visitor is', () => {
    // 21:30 UTC on the 24th is already the 25th in Karachi and still the 24th in London.
    const now = Date.parse('2026-11-24T21:30:00.000Z')
    expect(utcToday(now)).toBe('2026-11-24')
    expect(localToday(now)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Math.abs(dayGap(utcToday(now), localToday(now)) ?? 0)).toBeLessThanOrEqual(1)
  })

  it('falls back to the device clock when the endpoint cannot answer', async () => {
    resetClock()
    const failing = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    const source = await syncClock(failing)
    expect(source).toBe('device')
    expect(clockSource()).toBe('device')
  })

  it('asks once and shares the answer', async () => {
    resetClock()
    const ok = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ now: SERVER_NOW, date: '2026-11-24' }),
    })) as unknown as typeof fetch

    const [first, second] = await Promise.all([syncClock(ok), ensureClock()])
    expect(first).toBe('server')
    expect(second).toBe('server')
    expect(utcToday()).toBe('2026-11-24')
  })
})

describe('how old the newest rate is', () => {
  it('counts whole days between two dates', () => {
    expect(dayGap('2026-11-23', '2026-11-24')).toBe(1)
    expect(dayGap('2026-11-20', '2026-11-24')).toBe(4)
    expect(dayGap('2026-11-24', '2026-11-24')).toBe(0)
    expect(dayGap('nonsense', '2026-11-24')).toBeNull()
  })

  it('says nothing when the rate is today’s, or when today is not trusted', () => {
    expect(rateAgeNote('2026-11-24', '2026-11-24')).toBeNull()
    expect(rateAgeNote('2026-11-23', null)).toBeNull()
  })

  it('reads off how long ago the page asked', () => {
    const now = Date.parse('2026-11-24T10:00:00Z')

    expect(checkedLabel(now - 5_000, now)).toBe('checked just now')
    expect(checkedLabel(now - 8 * 60_000, now)).toBe('checked 8 min ago')
    expect(checkedLabel(now - 3 * 3_600_000, now)).toBe('checked 3 h ago')
    expect(checkedLabel(now - 30 * 3_600_000, now)).toBe('checked more than a day ago')
    // A stored copy from before this feature has no stamp, so nothing is claimed.
    expect(checkedLabel(undefined, now)).toBeNull()
  })

  it('explains a rate that is behind, in the visitor’s day', () => {
    expect(rateAgeNote('2026-11-23', '2026-11-24')).toBe('newest published day; today is 24 Nov')
    expect(rateAgeNote('2026-11-20', '2026-11-24')).toBe(
      'newest published day, 4 days behind today (24 Nov)',
    )
  })
})
