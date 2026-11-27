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
import { PUBLISH_UTC, arrivalNote, checkedLabel, dayGap, nextArrival, rateAgeNote } from '../lib/freshness'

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

/**
 * The arrival line is the one place where three separate things can be wrong at
 * once: the wrong instant, the right instant in the wrong zone, or a confident
 * answer built on an untrusted clock. Each is checked here, and the zones are
 * compared against the same formatter rather than against a string that depends
 * on which ICU data this machine has.
 */
describe('when the next rate file is due', () => {
  const local = (at: number, timeZone: string) =>
    new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    }).format(new Date(at))

  it('opens a quarter of the way in, names the median, and closes at nine in ten', () => {
    const arrival = nextArrival('2026-11-25', Date.parse('2026-11-25T04:00:00Z'))
    expect(arrival).not.toBeNull()
    expect(arrival?.from).toBe(Date.parse('2026-11-25T05:03:00Z'))
    expect(arrival?.usual).toBe(Date.parse('2026-11-25T05:32:00Z'))
    expect(arrival?.by).toBe(Date.parse('2026-11-25T07:02:00Z'))
    expect(PUBLISH_UTC.from).toBeLessThan(PUBLISH_UTC.usual)
    expect(PUBLISH_UTC.usual).toBeLessThan(PUBLISH_UTC.by)
  })

  it('knows whether the window has opened, is open, or has passed', () => {
    expect(nextArrival('2026-11-25', Date.parse('2026-11-25T05:02:00Z'))?.state).toBe('later')
    expect(nextArrival('2026-11-25', Date.parse('2026-11-25T05:03:00Z'))?.state).toBe('now')
    expect(nextArrival('2026-11-25', Date.parse('2026-11-25T07:02:00Z'))?.state).toBe('now')
    expect(nextArrival('2026-11-25', Date.parse('2026-11-25T07:03:00Z'))?.state).toBe('late')
  })

  it('says nothing when there is nothing to wait for, or no trusted today', () => {
    const now = Date.parse('2026-11-25T04:00:00Z')
    expect(arrivalNote('2026-11-25', '2026-11-25', now)).toBeNull()
    expect(arrivalNote('2026-11-24', null, now)).toBeNull()
    expect(arrivalNote('2026-11-24', '2026-11-25', Number.NaN)).toBeNull()
  })

  it('names the missing file and the window in the reader’s own zone', () => {
    // 25 Nov in Karachi is 24 Nov, 19:00 UTC: the window is still ahead.
    const now = Date.parse('2026-11-24T19:00:00Z')
    const note = arrivalNote('2026-11-24', '2026-11-25', now, 'Asia/Karachi')

    expect(note).toContain('The 25 Nov file')
    expect(note).toContain('due between')
    expect(note).toContain('your time')
    expect(note).toContain('usually around')
    expect(note).toContain(local(Date.parse('2026-11-25T05:03:00Z'), 'Asia/Karachi'))
    expect(note).toContain(local(Date.parse('2026-11-25T07:02:00Z'), 'Asia/Karachi'))
    expect(note).toContain(local(Date.parse('2026-11-25T05:32:00Z'), 'Asia/Karachi'))
  })

  it('reads the same instants differently in different zones', () => {
    const now = Date.parse('2026-11-24T19:00:00Z')
    const karachi = arrivalNote('2026-11-24', '2026-11-25', now, 'Asia/Karachi')
    const utc = arrivalNote('2026-11-24', '2026-11-25', now, 'UTC')
    const newYork = arrivalNote('2026-11-24', '2026-11-25', now, 'America/New_York')

    expect(karachi).not.toBe(utc)
    expect(utc).not.toBe(newYork)
    // Pakistan has no daylight saving: the window is 10:03–12:02 on the clock.
    expect(karachi).toContain(local(Date.parse('2026-11-25T05:03:00Z'), 'Asia/Karachi'))
    expect(utc).toContain(local(Date.parse('2026-11-25T05:03:00Z'), 'UTC'))
    expect(newYork).toContain(local(Date.parse('2026-11-25T05:03:00Z'), 'America/New_York'))
  })

  it('says the file is due any moment, then that it is late', () => {
    const inside = arrivalNote('2026-11-24', '2026-11-25', Date.parse('2026-11-25T06:00:00Z'), 'Asia/Karachi')
    expect(inside).toContain('due any moment')
    expect(inside).toContain('usually around')

    const late = arrivalNote('2026-11-24', '2026-11-25', Date.parse('2026-11-25T09:00:00Z'), 'Asia/Karachi')
    expect(late).toContain('is late')
    expect(late).toContain('listening')
    // A late file is still given its window: the reader wants the usual time, not blame.
    expect(late).toContain(local(Date.parse('2026-11-25T05:03:00Z'), 'Asia/Karachi'))
    expect(late).toContain(local(Date.parse('2026-11-25T07:02:00Z'), 'Asia/Karachi'))
  })

  it('waits for the window that is still coming when the reader’s day runs ahead of UTC', () => {
    // 03:00 on 25 Nov in Karachi is 22:00 on 24 Nov in UTC. The 25 Nov file is the
    // one being waited for, and its window has not opened yet — even though the
    // 24 Nov window is long gone.
    const note = arrivalNote('2026-11-24', '2026-11-25', Date.parse('2026-11-24T22:00:00Z'), 'Asia/Karachi')
    expect(note).toContain('due between')
    expect(note).not.toContain('is late')
    expect(note).toContain(local(Date.parse('2026-11-25T05:03:00Z'), 'Asia/Karachi'))
  })
})
