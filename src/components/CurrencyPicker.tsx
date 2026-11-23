import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useCurrencies } from '../hooks/data'
import { isPopular, sortByPopularity, type Currency } from '../lib/currencies'
import { UNIT_TAG } from '../lib/units'
import { CurrencyMark } from './CurrencyMark'
import { CloseIcon } from './icons'

type Filter = 'all' | 'fiat' | 'crypto' | 'metal' | 'unit'

const FILTERS: ReadonlyArray<readonly [Filter, string]> = [
  ['all', 'All'],
  ['fiat', 'Currencies'],
  ['crypto', 'Crypto'],
  ['metal', 'Metals'],
  ['unit', 'Units'],
]

const GROUP_TITLES: Record<Exclude<Filter, 'all'>, string> = {
  fiat: 'Currencies',
  crypto: 'Digital assets',
  metal: 'Metals',
  unit: 'Units of account',
}

type Props = {
  open: boolean
  title: string
  selected: string
  /** Keep the list open after a pick, for adding several currencies at once. */
  multiple?: boolean
  /** Codes already added, marked in the list so the reader can see what is on the slip. */
  chosen?: string[]
  onSelect: (code: string) => void
  onClose: () => void
}

function matches(currency: Currency, query: string): boolean {
  if (!query) return true
  const needle = query.trim().toLowerCase()
  return currency.code.toLowerCase().includes(needle) || currency.name.toLowerCase().includes(needle)
}

export function CurrencyPicker({
  open,
  title,
  selected,
  multiple = false,
  chosen,
  onSelect,
  onClose,
}: Props) {
  const { status, currencies, error, retry } = useCurrencies()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const optionRefs = useRef(new Map<string, HTMLButtonElement>())
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [activeCode, setActiveCode] = useState<string | null>(null)

  const baseId = useId()
  const searchId = `${baseId}-search`

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      setQuery('')
      setFilter('all')
      setActiveCode(null)
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
      const timer = window.setTimeout(() => searchRef.current?.focus(), 0)
      return () => window.clearTimeout(timer)
    }
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close()
    } else {
      dialog.removeAttribute('open')
    }
    return undefined
  }, [open])

  const groups = useMemo(() => {
    const list = (currencies ?? []).filter((currency) => matches(currency, query))
    if (filter !== 'all') {
      return [{ title: GROUP_TITLES[filter], items: list.filter((currency) => currency.kind === filter) }]
    }
    const popular = sortByPopularity(list.filter((currency) => isPopular(currency.code)))
    const rest = list.filter((currency) => !isPopular(currency.code))
    return [
      { title: 'Popular', items: popular },
      { title: 'All currencies and assets', items: rest },
    ]
  }, [currencies, query, filter])

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups])
  const unavailable = !currencies && (status === 'error' || error)

  const focusOption = (code: string | undefined) => {
    if (!code) return
    optionRefs.current.get(code)?.focus()
  }

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && flat.length > 0) {
      event.preventDefault()
      focusOption(flat[0].code)
    }
  }

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (flat.length === 0) return
    const index = flat.findIndex((currency) => currency.code === activeCode)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusOption(flat[Math.min(index + 1, flat.length - 1)]?.code ?? flat[0].code)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (index <= 0) {
        searchRef.current?.focus()
      } else {
        focusOption(flat[index - 1].code)
      }
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusOption(flat[0].code)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusOption(flat[flat.length - 1].code)
    }
  }

  const choose = (code: string) => {
    onSelect(code)
    if (!multiple) {
      onClose()
      return
    }
    // Adding several in a row: clear the search so the next pick starts fresh.
    setQuery('')
    setActiveCode(null)
    searchRef.current?.focus()
  }

  return (
    <dialog
      ref={dialogRef}
      className="picker"
      aria-label={title}
      onClose={onClose}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose()
      }}
    >
      {open ? (
        <div className="picker-panel">
          <div className="picker-head">
            <h2 className="picker-title">{title}</h2>
            <button type="button" className="btn-quiet btn-compact" onClick={onClose} aria-label="Close currency list">
              <CloseIcon />
              <span>Close</span>
            </button>
          </div>

          <div className="picker-search">
            <label htmlFor={searchId} className="label">
              Search
            </label>
            <input
              id={searchId}
              ref={searchRef}
              type="search"
              className="text-input"
              value={query}
              placeholder="USD, rupee, bitcoin"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setQuery(event.target.value)
                setActiveCode(null)
              }}
              onKeyDown={handleSearchKeyDown}
            />
          </div>

          <div className="picker-filters" role="group" aria-label="Filter the list">
            {FILTERS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="chip"
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value)
                  setActiveCode(null)
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="picker-list" onKeyDown={handleListKeyDown} role="group" aria-label="Currency list">
            {unavailable ? (
              <div className="state-note picker-state" role="alert">
                <span>{error ?? 'The list of codes could not be read.'}</span>
                <button type="button" className="link-button" onClick={retry}>
                  Try again
                </button>
              </div>
            ) : status === 'loading' && !currencies ? (
              <div className="picker-skeleton" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((row) => (
                  <span key={row} className="skeleton-line" />
                ))}
                <span className="visually-hidden" role="status">
                  Loading the list of codes
                </span>
              </div>
            ) : flat.length === 0 ? (
              <p className="picker-empty">
                Nothing matches "{query}". Try a three letter code such as PKR, or a name such as dirham.
              </p>
            ) : (
              groups.map((group) =>
                group.items.length === 0 ? null : (
                  <div key={group.title} className="picker-group">
                    <p className="label picker-group-title">{group.title}</p>
                    {group.items.map((currency) => (
                      <button
                        key={currency.code}
                        type="button"
                        className="picker-option"
                        ref={(node) => {
                          if (node) optionRefs.current.set(currency.code, node)
                          else optionRefs.current.delete(currency.code)
                        }}
                        tabIndex={activeCode === currency.code ? 0 : -1}
                        aria-current={selected === currency.code ? 'true' : undefined}
                        onFocus={() => setActiveCode(currency.code)}
                        onClick={() => choose(currency.code)}
                      >
                        <CurrencyMark code={currency.code} size="md" />
                        <span className="picker-code">{currency.code}</span>
                        <span className="picker-name">{currency.name}</span>
                        {UNIT_TAG[currency.kind] && <span className="picker-tag">{UNIT_TAG[currency.kind]}</span>}
                        {selected === currency.code && <span className="picker-selected">Selected</span>}
                        {chosen?.includes(currency.code) && (
                          <span className="picker-selected">On the slip</span>
                        )}
                      </button>
                    ))}
                  </div>
                ),
              )
            )}
          </div>

          <p className="picker-foot">
            {multiple && chosen
              ? `${chosen.length} on the slip, six at most. `
              : ''}
            {currencies
              ? `${currencies.length} codes today. Names and codes are listed as they are.`
              : 'Names and codes are listed as they are.'}
          </p>
        </div>
      ) : null}
    </dialog>
  )
}
