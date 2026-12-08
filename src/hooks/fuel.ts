import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchCountries,
  fetchCountry,
  fetchPrices,
  fetchStatus,
  type CountryPayload,
  type CountryRow,
  type FuelFilters,
  type FuelRow,
  type StatusPayload,
} from '../lib/fuel/client'

type State<T> = { data: T | null; status: 'loading' | 'ready' | 'error'; error: string | null }

/**
 * The list, refetched when a filter changes and again whenever the stored version
 * moves. Prices are compared with the previous answer so the table can flash only
 * the cells that actually changed; a whole-table flash on every poll would teach a
 * visitor to ignore it.
 */
export function useFuelPrices(filters: FuelFilters) {
  const [state, setState] = useState<State<FuelRow[]>>({ data: null, status: 'loading', error: null })
  const [changed, setChanged] = useState<Map<string, number>>(new Map())
  const previous = useRef<Map<string, number>>(new Map())
  const [nonce, setNonce] = useState(0)
  const key = JSON.stringify(filters)

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    setState((current) => ({ ...current, status: current.data ? current.status : 'loading' }))

    fetchPrices(filters, controller.signal)
      .then((rows) => {
        if (!alive) return
        const next = new Map<string, number>()
        const flashed = new Map<string, number>()
        for (const row of rows) {
          const id = `${row.country}:${row.fuel}`
          next.set(id, row.price)
          const before = previous.current.get(id)
          if (before !== undefined && before !== row.price) flashed.set(id, row.price)
        }
        previous.current = next
        if (flashed.size) setChanged(flashed)
        setState({ data: rows, status: 'ready', error: null })
      })
      .catch((error: unknown) => {
        if (!alive || controller.signal.aborted) return
        setState((current) => ({
          data: current.data,
          status: current.data ? 'ready' : 'error',
          error: error instanceof Error ? error.message : 'The price list was unavailable.',
        }))
      })

    return () => {
      alive = false
      controller.abort()
    }
    // `key` stands for the filters; comparing the object itself would refetch on
    // every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce])

  // Clear the flash after a few seconds so the highlight means "just now".
  useEffect(() => {
    if (!changed.size) return
    const timer = setTimeout(() => setChanged(new Map()), 6000)
    return () => clearTimeout(timer)
  }, [changed])

  const retry = useCallback(() => setNonce((value) => value + 1), [])
  return { ...state, changed, retry }
}

/**
 * The grouped list: one row per country, fetched once.
 *
 * Filtering happens in the browser because the whole answer is a couple of hundred
 * rows that never change shape: a keystroke in the search box must not cost a
 * function invocation, and a list that answers instantly is also a list that survives
 * a crowd. `changed` holds the country codes whose prices moved since the previous
 * answer, so the row that changed is the row that is marked.
 */
export function useFuelCountries() {
  const [state, setState] = useState<State<CountryRow[]>>({ data: null, status: 'loading', error: null })
  const [changed, setChanged] = useState<Map<string, number>>(new Map())
  const previous = useRef<Map<string, string>>(new Map())
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    setState((current) => ({ ...current, status: current.data ? current.status : 'loading' }))

    fetchCountries(controller.signal)
      .then((rows) => {
        if (!alive) return
        const next = new Map<string, string>()
        const flashed = new Map<string, number>()
        for (const row of rows) {
          const signature = row.headline.map((price) => `${price.fuel}=${price.price}`).join('|')
          next.set(row.code, signature)
          const before = previous.current.get(row.code)
          if (before !== undefined && before !== signature) flashed.set(row.code, Date.now())
        }
        previous.current = next
        if (flashed.size) setChanged(flashed)
        setState({ data: rows, status: 'ready', error: null })
      })
      .catch((error: unknown) => {
        if (!alive || controller.signal.aborted) return
        setState((current) => ({
          data: current.data,
          status: current.data ? 'ready' : 'error',
          error: error instanceof Error ? error.message : 'The country list was unavailable.',
        }))
      })

    return () => {
      alive = false
      controller.abort()
    }
  }, [nonce])

  useEffect(() => {
    if (!changed.size) return
    const timer = setTimeout(() => setChanged(new Map()), 6000)
    return () => clearTimeout(timer)
  }, [changed])

  const retry = useCallback(() => setNonce((value) => value + 1), [])
  return { ...state, changed, retry }
}

export function useFuelCountry(code: string) {
  const [state, setState] = useState<State<CountryPayload>>({ data: null, status: 'loading', error: null })
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    // Kept across refetches so a live update does not blank the page.
    setState((current) => ({ ...current, status: current.data ? current.status : 'loading' }))

    fetchCountry(code, controller.signal)
      .then((payload) => {
        if (alive) setState({ data: payload, status: 'ready', error: null })
      })
      .catch((error: unknown) => {
        if (!alive || controller.signal.aborted) return
        setState((current) => ({
          data: current.data,
          status: current.data ? 'ready' : 'error',
          error: error instanceof Error ? error.message : 'This country could not be read.',
        }))
      })

    return () => {
      alive = false
      controller.abort()
    }
  }, [code, nonce])

  const retry = useCallback(() => setNonce((value) => value + 1), [])
  return { ...state, retry }
}

/**
 * The status card and the live channel, in one loop.
 *
 * `onChange` fires only when the stored version moves, which happens when a price
 * actually changed — not when a provider was re-read and said the same thing. The
 * loop stops when the last listener leaves, and backs off on a network error instead
 * of spinning.
 */
export function useFuelStatus(onChange?: () => void) {
  const [data, setData] = useState<StatusPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const listener = useRef(onChange)
  listener.current = onChange

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    let version = -1
    let failures = 0

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

    const loop = async () => {
      while (alive && !controller.signal.aborted) {
        try {
          const payload = await fetchStatus({ since: version, wait: 8 }, controller.signal)
          if (!alive || controller.signal.aborted) return
          const moved = version >= 0 && payload.version !== version
          const first = version < 0
          version = payload.version
          setData(payload)
          setError(null)
          failures = 0
          if (moved && !first) listener.current?.()
          if (first) continue
        } catch (cause) {
          if (!alive || controller.signal.aborted) return
          failures += 1
          setError(cause instanceof Error ? cause.message : 'The status feed is unavailable.')
          await sleep(Math.min(2000 * failures, 15000))
        }
      }
    }

    void loop()
    return () => {
      alive = false
      controller.abort()
    }
  }, [])

  return { status: data, error }
}
