import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, DownloadIcon, StarIcon } from './icons'
import { CurrencyPicker } from './CurrencyPicker'
import { kindFor, nameFor, type Currency, type CurrencyKind } from '../lib/currencies'
import { UNIT_TAG } from '../lib/units'
import { CurrencyMark } from './CurrencyMark'
import { formatRate } from '../lib/format'
import type { RatesSnapshot } from '../lib/store'
import type { Status } from '../hooks/data'

type Props = {
  base: string
  snapshot: RatesSnapshot | null
  status: Status
  error?: string | null
  onRetry?: () => void
  currencies: Currency[] | null
  watchlist: string[]
  onToggleWatch: (code: string) => void
  onChangeBase?: (code: string) => void
  limit?: number
  showTools?: boolean
}

type SortKey = 'code' | 'rate'
type Row = { code: string; name: string; rate: number; kind: CurrencyKind }

export function RateTable({
  base,
  snapshot,
  status,
  error,
  onRetry,
  currencies,
  watchlist,
  onToggleWatch,
  onChangeBase,
  limit,
  showTools = false,
}: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'code', dir: 'asc' })
  const [pickerOpen, setPickerOpen] = useState(false)

  const rows = useMemo<Row[]>(() => {
    if (!snapshot) return []
    return Object.entries(snapshot.rates)
      .map(([code, rate]) => ({
        code: code.toUpperCase(),
        name: nameFor(currencies, code) ?? code.toUpperCase(),
        rate,
        kind: kindFor(currencies, code),
      }))
      .filter((row) => {
        if (!query.trim()) return true
        const needle = query.trim().toLowerCase()
        return row.code.toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle)
      })
      .sort((a, b) => {
        const direction = sort.dir === 'asc' ? 1 : -1
        if (sort.key === 'rate') return (a.rate - b.rate) * direction
        return a.code.localeCompare(b.code) * direction
      })
  }, [snapshot, currencies, query, sort])

  const visible = limit ? rows.slice(0, limit) : rows

  const toggleSort = (key: SortKey) => {
    setSort((current) =>
      current.key === key ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    )
  }

  const downloadCsv = () => {
    if (!snapshot) return
    const header = ['code', 'name', `1 ${base} equals`, `1 unit in ${base}`]
    const body = rows.map((row) => [
      row.code,
      `"${row.name.replace(/"/g, '""')}"`,
      row.rate,
      (1 / row.rate).toPrecision(8),
    ])
    const csv = [header.join(','), ...body.map((line) => line.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `rate-sheet-${base.toLowerCase()}-${snapshot.date || 'latest'}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="rate-table">
      {showTools ? (
        <div className="sheet-tools">
          <div className="base-picker">
            <span className="label" id="base-label">
              Base
            </span>
            <button
              type="button"
              className="ccy-trigger ccy-trigger-wide"
              onClick={() => setPickerOpen(true)}
              aria-haspopup="dialog"
              aria-labelledby="base-label"
            >
              <span className="ccy-code">{base}</span>
              <ChevronDown />
              <span className="visually-hidden">Change the base currency</span>
            </button>
          </div>

          <div className="sheet-search">
            <label htmlFor="sheet-search" className="label">
              Search
            </label>
            <input
              id="sheet-search"
              type="search"
              className="text-input"
              value={query}
              placeholder="Code or name"
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <button type="button" className="btn-quiet btn-compact sheet-download" onClick={downloadCsv} disabled={!snapshot}>
            <DownloadIcon />
            <span>Download CSV</span>
          </button>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="state-note" role="alert">
          <span>{error ?? 'Rates could not be loaded.'}</span>
          {onRetry && (
            <button type="button" className="link-button" onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      ) : !snapshot ? (
        <div className="sheet-skeleton" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <span key={row} className="skeleton-line" />
          ))}
          <span className="visually-hidden" role="status">
            Loading rates
          </span>
        </div>
      ) : (
        <>
          <table className="sheet">
            <caption className="visually-hidden">
              Reference rates for one {base}, published {snapshot.date || 'today'}
            </caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={sort.key === 'code' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('code')}>
                    Code and name
                  </button>
                </th>
                <th
                  scope="col"
                  className="num"
                  aria-sort={sort.key === 'rate' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" className="sort-btn" onClick={() => toggleSort('rate')}>
                    1 {base} equals
                  </button>
                </th>
                <th scope="col" className="num col-inverse">
                  1 unit in {base}
                </th>
                <th scope="col" className="col-watch">
                  <span className="visually-hidden">Pinned</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <p className="state-note">No code matches "{query}".</p>
                  </td>
                </tr>
              ) : (
                visible.map((row) => {
                  const watched = watchlist.includes(row.code)
                  return (
                    <tr key={row.code}>
                      <th scope="row" className="row-name">
                        <Link to={`/convert/${base.toLowerCase()}-to-${row.code.toLowerCase()}`} className="sheet-link">
                          <CurrencyMark code={row.code} size="sm" />
                          <span className="sheet-code">{row.code}</span>
                          <span className="sheet-name">{row.name}</span>
                        </Link>
                        {UNIT_TAG[row.kind] && <span className="sheet-tag">{UNIT_TAG[row.kind]}</span>}
                      </th>
                      <td className="num">{formatRate(row.rate)}</td>
                      <td className="num col-inverse">{formatRate(1 / row.rate)}</td>
                      <td className="col-watch">
                        <button
                          type="button"
                          className="star-btn"
                          aria-pressed={watched}
                          aria-label={`${watched ? 'Unpin' : 'Pin'} ${row.code}`}
                          onClick={() => onToggleWatch(row.code)}
                        >
                          <StarIcon filled={watched} />
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
          {limit && rows.length > limit ? (
            <p className="sheet-more">
              Showing {limit} of {rows.length}. Open the full sheet to sort, search and download every code.
            </p>
          ) : null}
        </>
      )}

      {onChangeBase && (
        <CurrencyPicker
          open={pickerOpen}
          title="Base currency"
          selected={base}
          onSelect={(code) => onChangeBase(code)}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  )
}
