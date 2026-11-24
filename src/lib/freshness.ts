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
