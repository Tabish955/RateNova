import { useEffect, useState } from 'react'
import { clockSource, ensureClock, localToday } from '../lib/clock'

/**
 * The visitor's calendar day, taken from the corrected clock.
 *
 * Null until the server has confirmed the time: without that, a device clock a
 * day out would produce a confident sentence that is wrong, and no sentence is
 * better than a wrong one.
 */
export function useToday(): string | null {
  const [today, setToday] = useState<string | null>(() =>
    clockSource() === 'server' ? localToday() : null,
  )

  useEffect(() => {
    if (clockSource() === 'server') {
      setToday(localToday())
      return
    }
    let alive = true
    void ensureClock().then((source) => {
      if (alive && source === 'server') setToday(localToday())
    })
    return () => {
      alive = false
    }
  }, [])

  return today
}
