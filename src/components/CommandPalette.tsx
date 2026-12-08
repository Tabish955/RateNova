import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCurrencies } from '../hooks/data'
import { readPrefs } from '../lib/store'
import { CurrencyMark } from './CurrencyMark'
import { SearchIcon } from './icons'

export const PALETTE_EVENT = 'rn:palette'

type Result =
  | { kind: 'page'; id: string; title: string; hint: string; path: string }
  | { kind: 'currency'; id: string; code: string; name: string; path: string }

type PageResult = Extract<Result, { kind: 'page' }>

const PAGES: PageResult[] = [
  { kind: 'page', id: 'page-convert', title: 'Convert', hint: 'The converter', path: '/' },
  { kind: 'page', id: 'page-rates', title: 'Rates', hint: 'Every code in the sheet', path: '/rates' },
  { kind: 'page', id: 'page-fuel', title: 'Fuel prices', hint: 'National petrol and diesel, with sources', path: '/fuel-prices' },
  { kind: 'page', id: 'page-method', title: 'Method', hint: 'How the numbers are read', path: '/method' },
  { kind: 'page', id: 'page-privacy', title: 'Privacy', hint: 'What this site stores and sends', path: '/privacy' },
]

/**
 * Command palette: one keystroke from anywhere to any code.
 *
 * Type a code, a name, or a pair. Enter opens it. This is the fast path a rate
 * desk would want, and the reason the site never needs a search page.
 */
export function CommandPalette() {
  const navigate = useNavigate()
  const { currencies } = useCurrencies()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const prefs = useMemo(() => readPrefs(), [])

  /** Pair a picked code against the other side of the current pair, never itself. */
  const pairWith = (code: string) => {
    if (code !== prefs.to) return prefs.to
    if (code !== prefs.from) return prefs.from
    return code === 'USD' ? 'EUR' : 'USD'
  }

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const isShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable === true
      const isSlash = event.key === '/' && !typing
      if (!isShortcut && !isSlash) return
      event.preventDefault()
      setOpen(true)
    }
    const onRequest = () => setOpen(true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener(PALETTE_EVENT, onRequest)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener(PALETTE_EVENT, onRequest)
    }
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      setQuery('')
      setActive(0)
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
      const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
      return () => window.clearTimeout(timer)
    }
    if (typeof dialog.close === 'function' && dialog.open) dialog.close()
    else dialog.removeAttribute('open')
    return undefined
  }, [open])

  const results = useMemo<Result[]>(() => {
    const needle = query.trim().toLowerCase()
    const pairMatch = /^([a-z0-9]{2,12})\s*(?:-|to|\/)?\s*([a-z0-9]{2,12})$/.exec(needle)

    const pages = PAGES.filter((page) => !needle || page.title.toLowerCase().includes(needle))
    const list: Result[] = []

    if (pairMatch && pairMatch[1] !== pairMatch[2]) {
      const [from, to] = [pairMatch[1].toUpperCase(), pairMatch[2].toUpperCase()]
      list.push({
        kind: 'page',
        id: `pair-${from}-${to}`,
        title: `${from} to ${to}`,
        hint: 'Open this pair',
        path: `/convert/${from.toLowerCase()}-to-${to.toLowerCase()}`,
      })
    }

    const matches = (currencies ?? [])
      .filter((currency) => {
        if (!needle) return false
        return (
          currency.code.toLowerCase().includes(needle) ||
          currency.name.toLowerCase().includes(needle)
        )
      })
      .slice(0, 8)

    for (const currency of matches) {
      list.push({
        kind: 'currency',
        id: `currency-${currency.code}`,
        code: currency.code,
        name: currency.name,
        path: `/convert/${currency.code.toLowerCase()}-to-${pairWith(currency.code).toLowerCase()}`,
      })
    }

    return [...list, ...pages]
  }, [currencies, query, prefs])

  useEffect(() => {
    setActive((current) => Math.min(current, Math.max(0, results.length - 1)))
  }, [results.length])

  const run = (result: Result | undefined) => {
    if (!result) return
    setOpen(false)
    navigate(result.path)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((current) => Math.min(current + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(results[active])
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="palette"
      aria-label="Search codes and pages"
      onClose={() => setOpen(false)}
      onCancel={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === dialogRef.current) setOpen(false)
      }}
    >
      {open ? (
        <div className="palette-panel" onKeyDown={handleKeyDown}>
          <div className="palette-field">
            <SearchIcon />
            <input
              ref={inputRef}
              type="text"
              className="palette-input"
              value={query}
              placeholder="Search a code, a currency, or a pair such as usd-pkr"
              autoComplete="off"
              spellCheck={false}
              aria-label="Search codes and pages"
              onChange={(event) => {
                setQuery(event.target.value)
                setActive(0)
              }}
            />
            <span className="palette-esc">Esc</span>
          </div>

          <ul className="palette-list" role="listbox" aria-label="Results">
            {results.length === 0 ? (
              <li className="palette-empty">
                Nothing matches “{query}”. Try a three-letter code such as PKR, or a name such as dirham.
              </li>
            ) : (
              results.map((result, index) => (
                <li key={result.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    className="palette-row"
                    onMouseEnter={() => setActive(index)}
                    onClick={() => run(result)}
                  >
                    {result.kind === 'currency' ? (
                      <>
                        <CurrencyMark code={result.code} size="sm" />
                        <span className="palette-code">{result.code}</span>
                        <span className="palette-name">{result.name}</span>
                        <span className="palette-hint">Convert from</span>
                      </>
                    ) : (
                      <>
                        <span className="palette-page-mark" aria-hidden="true" />
                        <span className="palette-code">{result.title}</span>
                        <span className="palette-name">{result.hint}</span>
                        <span className="palette-hint">Open</span>
                      </>
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>

          <p className="palette-foot">
            <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close
          </p>
        </div>
      ) : null}
    </dialog>
  )
}
