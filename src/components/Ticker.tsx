import { useEffect, useState } from 'react'
import { loadRates, type RatesSnapshot } from '../lib/store'
import { formatDateLong, formatRate } from '../lib/format'
import { PairMark } from './CurrencyMark'

const PAIRS = [
  { label: 'EUR/USD', base: 'eur', target: 'usd' },
  { label: 'GBP/USD', base: 'gbp', target: 'usd' },
  { label: 'USD/JPY', base: 'usd', target: 'jpy' },
  { label: 'USD/PKR', base: 'usd', target: 'pkr' },
  { label: 'USD/INR', base: 'usd', target: 'inr' },
  { label: 'USD/CHF', base: 'usd', target: 'chf' },
] as const

type Snapshots = Partial<Record<'usd' | 'eur' | 'gbp', RatesSnapshot>>

export function Ticker() {
  const [snapshots, setSnapshots] = useState<Snapshots>({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.allSettled([loadRates('usd'), loadRates('eur'), loadRates('gbp')]).then((results) => {
      if (!alive) return
      const next: Snapshots = {}
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          const key = (['usd', 'eur', 'gbp'] as const)[index]
          next[key] = result.value.snapshot
        }
      })
      setSnapshots(next)
      setFailed(results.every((result) => result.status === 'rejected'))
    })
    return () => {
      alive = false
    }
  }, [])

  const date = snapshots.usd?.date

  return (
    <div className="ticker" role="region" aria-label="Reference rates for major pairs" tabIndex={0}>
      <div className="shell ticker-inner">
        <p className="ticker-stamp label">
          {failed ? 'Rates unavailable' : date ? `Reference, ${formatDateLong(date)}` : 'Reference rates'}
        </p>
        <ul className="ticker-list">
          {PAIRS.map((pair) => {
            const snapshot = snapshots[pair.base]
            const rate = snapshot?.rates[pair.target]
            return (
              <li key={pair.label} className="tick">
                <PairMark from={pair.base} to={pair.target} />
                <span className="tick-pair">{pair.label}</span>
                <span className="tick-rate num">{rate ? formatRate(rate) : 'n/a'}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
