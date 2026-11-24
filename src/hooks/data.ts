import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCurrencies } from '../lib/api'
import { buildCurrencyList, type Currency } from '../lib/currencies'
import {
  applyRates,
  loadHistory,
  loadRates,
  RANGES,
  type HistorySnapshot,
  type RangeKey,
  type RatesSnapshot,
} from '../lib/store'
import { subscribeLive } from '../lib/live'

export type Status = 'loading' | 'ready' | 'error'

let currencyPromise: Promise<Currency[]> | null = null

function loadCurrenciesOnce(): Promise<Currency[]> {
  if (!currencyPromise) {
    currencyPromise = fetchCurrencies()
      .then(buildCurrencyList)
      .catch((error: unknown) => {
        currencyPromise = null
        throw error
      })
  }
  return currencyPromise
}

export function useCurrencies() {
  const [status, setStatus] = useState<Status>('loading')
  const [currencies, setCurrencies] = useState<Currency[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let alive = true
    setStatus((current) => (currencies ? current : 'loading'))
    setError(null)
    loadCurrenciesOnce()
      .then((list) => {
        if (!alive) return
        setCurrencies(list)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!alive) return
        setStatus('error')
        setError(cause instanceof Error ? cause.message : 'Currency list was unavailable')
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce])

  const retry = useCallback(() => {
    currencyPromise = null
    setNonce((value) => value + 1)
  }, [])

  return { status, currencies, error, retry }
}

export type RatesState = {
  status: Status
  snapshot: RatesSnapshot | null
  stale: boolean
  error: string | null
  retry: () => void
  refreshing: boolean
}

const VISIBLE_REFRESH_MS = 5 * 60 * 1000

export function useRates(base: string): RatesState {
  const [snapshot, setSnapshot] = useState<RatesSnapshot | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [stale, setStale] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    let alive = true
    setStatus('loading')
    setError(null)
    setRefreshing(true)

    // The request is shared with the ticker and the compare list, so it is not
    // aborted on unmount: another consumer may still be waiting on it.
    loadRates(base, { force: nonce > 0 })
      .then((result) => {
        if (!alive) return
        setSnapshot(result.snapshot)
        setStale(result.stale)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!alive) return
        setStatus('error')
        setError(cause instanceof Error ? cause.message : 'Rates were unavailable')
      })
      .finally(() => {
        if (alive) setRefreshing(false)
      })

    return () => {
      alive = false
    }
  }, [base, nonce])

  const retry = useCallback(() => setNonce((value) => value + 1), [])

  // Coming back to the tab counts as opening the site: fetch again if the copy
  // in memory has had time to age.
  const latest = useRef<RatesSnapshot | null>(null)
  latest.current = snapshot

  useEffect(() => {
    const refreshIfStale = () => {
      if (document.visibilityState === 'hidden') return
      const current = latest.current
      if (current && current.base === base.toLowerCase() && Date.now() - current.fetchedAt < VISIBLE_REFRESH_MS) {
        return
      }
      setNonce((value) => value + 1)
    }
    // Back and forward navigation can restore the page from the bfcache without
    // running any JavaScript, so that path asks again too.
    const refreshOnRestore = (event: PageTransitionEvent) => {
      if (event.persisted) refreshIfStale()
    }
    document.addEventListener('visibilitychange', refreshIfStale)
    window.addEventListener('focus', refreshIfStale)
    window.addEventListener('pageshow', refreshOnRestore)
    return () => {
      document.removeEventListener('visibilitychange', refreshIfStale)
      window.removeEventListener('focus', refreshIfStale)
      window.removeEventListener('pageshow', refreshOnRestore)
    }
  }, [base])

  // Live updates. While the page is visible, one held request watches for the day
  // after the one on screen; the moment the publisher writes it, the whole table
  // arrives and is applied here, with no reload and no waiting for a refresh.
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  )
  useEffect(() => {
    const onVisibility = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const shownDate = snapshot && snapshot.base === base.toLowerCase() ? snapshot.date : null

  useEffect(() => {
    if (!visible || !shownDate) return
    return subscribeLive(base, shownDate, (file) => {
      const applied = applyRates(file)
      setSnapshot(applied)
      setStale(false)
      setStatus('ready')
      setError(null)
    })
  }, [base, shownDate, visible])

  // A base switch leaves the previous table in state for a moment. Never let a
  // consumer price one currency with another currency's table.
  const current = snapshot && snapshot.base === base.toLowerCase() ? snapshot : null

  return { status, snapshot: current, stale, error, retry, refreshing }
}

export type HistoryState = {
  status: Status
  snapshot: HistorySnapshot | null
  error: string | null
  progress: { done: number; total: number } | null
  retry: () => void
}

export function useHistory(base: string, target: string, range: RangeKey): HistoryState {
  const [snapshot, setSnapshot] = useState<HistorySnapshot | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [nonce, setNonce] = useState(0)
  const requestId = useRef(0)

  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    const id = requestId.current + 1
    requestId.current = id

    setStatus('loading')
    setError(null)
    setSnapshot(null)
    setProgress({ done: 0, total: Math.ceil(RANGES[range].days / RANGES[range].step) + 1 })

    loadHistory({
      base,
      target,
      range,
      force: nonce > 0,
      signal: controller.signal,
      onProgress: (done, total) => {
        if (alive && requestId.current === id) setProgress({ done, total })
      },
    })
      .then((result) => {
        if (!alive || requestId.current !== id) return
        setSnapshot(result.snapshot)
        setStatus('ready')
        setProgress(null)
      })
      .catch((cause: unknown) => {
        if (!alive || controller.signal.aborted) return
        setStatus('error')
        setError(cause instanceof Error ? cause.message : 'History was unavailable')
        setProgress(null)
      })

    return () => {
      alive = false
      controller.abort()
    }
  }, [base, target, range, nonce])

  const retry = useCallback(() => setNonce((value) => value + 1), [])

  return { status, snapshot, error, progress, retry }
}
