import { useEffect, useRef, useState } from 'react'
import { readLocal, writeLocal } from '../lib/store'
import { utcToday } from '../lib/clock'

export type ReturnRate = {
  pair: string
  rate: number
  date: string
  at: number
  delta: number
}

type Seen = { rate: number; date: string }

/**
 * How far a pair has moved since this browser last looked at it.
 *
 * A reference tool that remembers your last visit can tell you what changed while
 * you were away, which a live ticker cannot. Stored per pair, written once per
 * visit so a refresh does not erase the comparison.
 */
export function useReturnRate(from: string, to: string, rate: number | null, date: string | null): ReturnRate | null {
  const pair = `${from}-${to}`
  const [previous, setPrevious] = useState<ReturnRate | null>(null)
  const written = useRef<string | null>(null)

  useEffect(() => {
    if (rate == null || rate <= 0) return
    if (written.current === pair) return

    const stored = readLocal<Seen>(`seen.${pair}`)
    if (stored && Number.isFinite(stored.value.rate) && stored.value.rate > 0) {
      setPrevious({
        pair,
        rate: stored.value.rate,
        date: stored.value.date,
        at: stored.savedAt,
        delta: ((rate - stored.value.rate) / stored.value.rate) * 100,
      })
    } else {
      setPrevious(null)
    }

    // The stored date is the one the rate belongs to; when the caller has none,
    // the corrected clock decides the day rather than the device.
    writeLocal(`seen.${pair}`, { rate, date: date ?? utcToday() })
    written.current = pair
  }, [pair, rate, date])

  return previous && previous.pair === pair ? previous : null
}
