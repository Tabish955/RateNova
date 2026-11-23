import { useState } from 'react'
import { formatAmount } from '../lib/format'
import { nameFor, type Currency } from '../lib/currencies'
import type { Status } from '../hooks/data'
import { CurrencyMark } from './CurrencyMark'
import { CurrencyPicker } from './CurrencyPicker'
import { StarIcon } from './icons'

type Props = {
  base: string
  amount: number
  watchlist: string[]
  rates: Record<string, number> | null
  status: Status
  currencies: Currency[] | null
  onAdd: (code: string) => void
  onRemove: (code: string) => void
}

export function CompareList({
  base,
  amount,
  watchlist,
  rates,
  status,
  currencies,
  onAdd,
  onRemove,
}: Props) {
  const [pickerOpen, setPickerOpen] = useState(false)

  return (
    <section className="compare" aria-labelledby="compare-title">
      <div className="compare-head">
        <h2 id="compare-title" className="compare-title">
          At this amount
        </h2>
        <button type="button" className="link-button" onClick={() => setPickerOpen(true)}>
          Add a currency
        </button>
      </div>

      <p className="compare-sub">
        {formatAmount(amount, base)} {base} is about
      </p>

      {watchlist.length === 0 ? (
        <div className="state-note">
          Nothing pinned yet. Pin a currency to see the same amount in several places.
        </div>
      ) : (
        <ul className="compare-list">
          {watchlist.map((code) => {
            const rate = rates?.[code.toLowerCase()]
            const name = nameFor(currencies, code)
            return (
              <li key={code} className="compare-row">
                <CurrencyMark code={code} size="sm" />
                <span className="compare-code">{code}</span>
                <span className="compare-name">{name ?? 'Currency'}</span>
                <span className="compare-value num">
                  {status === 'error' ? 'n/a' : rate ? formatAmount(amount * rate, code) : '...'}
                </span>
                <button
                  type="button"
                  className="star-btn"
                  aria-pressed="true"
                  aria-label={`Unpin ${code}`}
                  onClick={() => onRemove(code)}
                >
                  <StarIcon filled />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="compare-foot">
        Reference values, before any fees. {status === 'error' ? 'The last request failed; try refreshing above.' : ''}
      </p>

      <CurrencyPicker
        open={pickerOpen}
        title="Pin a currency"
        selected={watchlist[0] ?? base}
        onSelect={(code) => onAdd(code)}
        onClose={() => setPickerOpen(false)}
      />
    </section>
  )
}
