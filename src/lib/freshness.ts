/**
 * How old the newest published rate is.
 *
 * The daily files are dated. On a Tuesday morning the newest one may still be
 * Monday's, because that is what has been published — and a page that shows
 * "Reference rate for 23 Nov" on the 24th looks broken even when it is right.
 * This turns the two dates into a short line that says which is which, and
 * returns nothing when the page cannot trust its own idea of today.
 */

import { formatDateShort } from './format'

const DAY_MS = 24 * 60 * 60 * 1000

/** Whole days from `earlierIso` to `laterIso`, or null if either is not a date. */
export function dayGap(earlierIso: string, laterIso: string): number | null {
  const earlier = Date.parse(`${earlierIso}T00:00:00Z`)
  const later = Date.parse(`${laterIso}T00:00:00Z`)
  if (!Number.isFinite(earlier) || !Number.isFinite(later)) return null
  return Math.round((later - earlier) / DAY_MS)
}

export function rateAgeNote(rateDate: string, today: string | null): string | null {
  if (!today) return null
  const gap = dayGap(rateDate, today)
  if (gap === null || gap <= 0) return null
  if (gap === 1) return `newest published day; today is ${formatDateShort(today)}`
  return `newest published day, ${gap} days behind today (${formatDateShort(today)})`
}

/**
 * How long ago the page last asked for a rate file. Short and literal: it is the
 * only visible proof that the site went and looked, which matters when a visitor
 * suspects it is showing something old.
 */
export function checkedLabel(checkedAt: number | undefined, now: number): string | null {
  if (!checkedAt || !Number.isFinite(checkedAt)) return null
  const seconds = Math.max(0, (now - checkedAt) / 1000)
  if (seconds < 90) return 'checked just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `checked ${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `checked ${hours} h ago`
  return 'checked more than a day ago'
}

/**
 * When the next daily file is expected — said in the reader's own time.
 *
 * A page that shows yesterday's rate on a day when that is simply what has been
 * published looks broken, however right it is. "Newest published day" explains
 * why the date is old; this says when it will stop being old.
 *
 * The schedule is measured, not assumed. Every one of these files is published to
 * npm by the same job, so the last sixty days of that package's publish history
 * give the real spread of the day's arrival (UTC):
 *
 *   earliest tenth 04:08   a quarter 05:03   median 05:32
 *   three quarters 06:05   nine in ten 07:02   worst 09:23
 *
 * So a window from a quarter to nine-in-ten (05:03–07:02 UTC) is what the page
 * promises, with the median named as the usual time. In Pakistan (UTC+5, no
 * daylight saving) that is 10:03–12:02, usually about 10:32; in New York it is
 * 00:03–02:02. The window is the same three instants on the clock; only the
 * reading of them changes, which is why they are formatted here rather than
 * written into the copy.
 *
 * `now` is the corrected clock from `/api/clock`, never the device's: a phone a
 * day out would otherwise be told the file is due on the wrong day, or that it is
 * late when it has not been tried yet.
 */

/** Minutes after midnight UTC: a quarter, the median and nine-in-ten of the last 60 days. */
export const PUBLISH_UTC = { from: 5 * 60 + 3, usual: 5 * 60 + 32, by: 7 * 60 + 2 }

export type Arrival = {
  /** The instants the window opens, is usually reached, and has closed. */
  from: number
  usual: number
  by: number
  /** Before the window, inside it, or past it. */
  state: 'later' | 'now' | 'late'
}

/**
 * The window for the file named for `day` (a calendar date the page is waiting
 * on), read against `now`. The day is the one the visitor is waiting for, so a
 * clock an evening ahead of UTC is still told about the window that is coming,
 * not the one that has gone.
 */
export function nextArrival(day: string, now: number): Arrival | null {
  const midnight = Date.parse(`${day}T00:00:00Z`)
  if (!Number.isFinite(midnight) || !Number.isFinite(now)) return null
  const from = midnight + PUBLISH_UTC.from * 60_000
  const usual = midnight + PUBLISH_UTC.usual * 60_000
  const by = midnight + PUBLISH_UTC.by * 60_000
  const state = now < from ? 'later' : now <= by ? 'now' : 'late'
  return { from, usual, by, state }
}

/** "10:32 am", in the reader's zone unless one is named. */
function clockTime(at: number, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    }).format(new Date(at))
  } catch {
    return new Date(at).toISOString().slice(11, 16)
  }
}

/** "PKT", "GMT+5", "EST" — whatever this reader's browser calls their zone. */
function zoneName(at: number, timeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      timeZone,
      timeZoneName: 'short',
    }).formatToParts(new Date(at))
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
  } catch {
    return ''
  }
}

/**
 * One line under the rate date: which file is missing and when it is due, as a
 * time the reader can act on. Null when the page cannot trust its own today, or
 * when the rate is already the newest published day.
 */
export function arrivalNote(
  rateDate: string,
  today: string | null,
  now: number,
  timeZone?: string,
): string | null {
  if (!today || !Number.isFinite(now)) return null
  const gap = dayGap(rateDate, today)
  if (gap === null || gap <= 0) return null
  const arrival = nextArrival(today, now)
  if (!arrival) return null

  const file = `The ${formatDateShort(today)} file`
  const zone = zoneName(arrival.by, timeZone)
  const span = `between ${clockTime(arrival.from, timeZone)} and ${clockTime(arrival.by, timeZone)} your time${
    zone ? ` (${zone})` : ''
  }`
  const usual = clockTime(arrival.usual, timeZone)

  if (arrival.state === 'later') return `${file}: due ${span} — usually around ${usual}.`
  if (arrival.state === 'now') return `${file} is due any moment: it lands ${span}, usually around ${usual}.`
  return `${file} is late — it usually lands ${span}. This page is listening and will switch over on its own.`
}
