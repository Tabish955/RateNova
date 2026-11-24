/**
 * Client side of the live watch.
 *
 * One held request to `/api/watch` instead of a poll every second: the server
 * keeps it open, asks for the next day's file four times a second, and answers
 * the moment it exists. The reply carries the whole table, so applying it costs
 * no second request.
 */

import { readRatesTable } from './rate-source'

export type LiveFile = {
  base: string
  date: string
  rates: Record<string, number>
  source?: string
}

/** The server caps this at twenty seconds; the browser simply asks again. */
const WAIT_SECONDS = 20

/** The endpoint is missing (an older deploy, or a static preview): stop asking. */
export class WatchUnavailable extends Error {
  constructor(message = 'Live updates are not available from this deployment') {
    super(message)
    this.name = 'WatchUnavailable'
  }
}

export async function watchForNewer(
  base: string,
  since: string,
  signal?: AbortSignal,
): Promise<LiveFile | null> {
  const params = new URLSearchParams({ base, since, wait: String(WAIT_SECONDS) })
  const response = await fetch(`/api/watch?${params.toString()}`, {
    signal,
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })

  if (response.status === 404 || response.status === 405 || response.status === 501) {
    throw new WatchUnavailable()
  }
  if (!response.ok) throw new Error(`Watch failed with status ${response.status}`)

  const raw = (await response.json()) as Record<string, unknown>
  if (raw.changed !== true) return null

  const date = typeof raw.date === 'string' ? raw.date : ''
  const rates = readRatesTable(raw.rates)
  // A reply is only an update if it is genuinely later than what is on screen.
  if (!date || date <= since || !rates) return null

  return {
    base,
    date,
    rates,
    source: typeof raw.source === 'string' ? raw.source : undefined,
  }
}
