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
