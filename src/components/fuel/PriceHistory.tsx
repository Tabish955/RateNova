import { useId, useState } from 'react'
import type { HistoryPoint } from '../../lib/fuel/client'
import { localPrice, unitText } from '../../lib/fuel/client'

const DAY = 24 * 60 * 60 * 1000

const RANGES = [
  { key: '30', days: 30, label: '30 days' },
  { key: '90', days: 90, label: '90 days' },
  { key: 'all', days: 0, label: 'All' },
] as const

type RangeKey = (typeof RANGES)[number]['key']

/** How many rows the accessible table shows before it says how many it held back. */
const TABLE_ROWS = 18

/**
 * A price's own history, drawn as it happened.
 *
 * Few points, unevenly spaced in time, and sometimes only two: a chart that pretends
 * otherwise (smoothing, interpolation, a filled area implying continuity) would be
 * inventing data. So the points are placed by date, joined by straight segments, and
 * the caption states how many changes it is based on.
 *
 * The range buttons are the question visitors actually ask ("what has it done lately"),
 * and the window is measured from today rather than from the newest point, so a price
 * that has not moved in a year does not look busy just because the axis stretches. When
 * a range opens with no change inside it, the price in force before the window is
 * carried in so the line has a level to start from, and the caption says so.
 *
 * The table underneath is not decoration. It is the accessible version, and for a
 * regulator's notification it is also the more useful one: the exact date each price
 * took effect.
 */
export function PriceHistory({
  points,
  currency,
  unit,
  label,
}: {
  points: HistoryPoint[]
  currency: string
  unit: string
  label: string
}) {
  const gradient = useId().replace(/:/g, '')
  const [range, setRange] = useState<RangeKey>('90')
  const everything = [...points].sort((a, b) => a.date.localeCompare(b.date))

  const controls = (
    <div className="fuel-history-range" role="group" aria-label={`History range for ${label}`}>
      {RANGES.map((entry) => (
        <button
          key={entry.key}
          type="button"
          className="fuel-range-btn"
          aria-pressed={range === entry.key}
          onClick={() => setRange(entry.key)}
        >
          {entry.label}
        </button>
      ))}
    </div>
  )

  if (everything.length < 2) {
    return (
      <div className="fuel-history">
        {controls}
        <p className="fuel-history-empty">
          {everything.length === 1
            ? 'One price on record. The history starts the next time this price changes.'
            : 'No stored history for this fuel yet.'}
        </p>
      </div>
    )
  }

  const days = RANGES.find((entry) => entry.key === range)?.days ?? 0
  const cutoff = days ? Date.now() - days * DAY : Number.NEGATIVE_INFINITY
  const series = everything.filter((point) => Date.parse(point.date) >= cutoff)

  // A range with fewer than two changes is not a trend, and stretching two points over
  // it or inventing a level inside it would be. Say what is in force instead.
  if (series.length < 2) {
    const inForce = series.length === 1 ? series[0] : everything[everything.length - 1]
    return (
      <div className="fuel-history">
        {controls}
        <p className="fuel-history-empty">
          {series.length === 1
            ? `Only one price in the last ${days} days: ${localPrice(inForce.price, currency)} per ${unitText(unit)}, in force since ${inForce.date}.`
            : `No change in the last ${days} days. The price in force took effect ${inForce.date}.`}
        </p>
      </div>
    )
  }

  const prices = series.map((point) => point.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const span = max - min || Math.max(max * 0.04, 0.01)
  const floor = min - span * 0.12
  const ceiling = max + span * 0.12

  const times = series.map((point) => Date.parse(point.date)).filter((value) => Number.isFinite(value))
  const first = Math.min(...times)
  const last = Math.max(...times)
  const spread = last - first || 1

  const width = 640
  const height = 180
  const padX = 8
  const padY = 14
  const x = (date: string) => {
    const time = Date.parse(date)
    const ratio = Number.isFinite(time) ? (time - first) / spread : 0
    return padX + ratio * (width - padX * 2)
  }
  const y = (price: number) => height - padY - ((price - floor) / (ceiling - floor)) * (height - padY * 2)

  const path = series.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.date).toFixed(1)},${y(point.price).toFixed(1)}`).join(' ')
  const latest = series[series.length - 1]
  const earliest = series[0]
  const shown = [...series].reverse()
  const hidden = shown.length - TABLE_ROWS

  return (
    <figure className="fuel-history">
      {controls}

      <svg
        className="fuel-history-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${label}: ${series.length} recorded prices, from ${localPrice(earliest.price, currency)} to ${localPrice(latest.price, currency)} per ${unitText(unit)}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={padX} y1={y(max)} x2={width - padX} y2={y(max)} className="fuel-history-rule" />
        <line x1={padX} y1={y(min)} x2={width - padX} y2={y(min)} className="fuel-history-rule" />
        <path d={`${path} L${x(latest.date)},${height - padY} L${x(earliest.date)},${height - padY} Z`} fill={`url(#${gradient})`} stroke="none" />
        <path d={path} className="fuel-history-line" />
        {series.map((point) => (
          <circle key={`${point.date}-${point.price}`} cx={x(point.date)} cy={y(point.price)} r={2.6} className="fuel-history-dot" />
        ))}
        <circle cx={x(latest.date)} cy={y(latest.price)} r={4.2} className="fuel-history-dot is-latest" />
      </svg>

      <figcaption className="fuel-history-legend">
        <span>
          Low <strong className="num">{localPrice(min, currency)}</strong>
        </span>
        <span>
          High <strong className="num">{localPrice(max, currency)}</strong>
        </span>
        <span>
          {series.length} {series.length === 1 ? 'price' : 'prices'} on record, newest {latest.date}
        </span>
      </figcaption>

      <table className="fuel-history-table">
        <caption className="visually-hidden">
          Recorded prices for {label}, {range === 'all' ? 'all dates' : `last ${days} days`}, newest first
        </caption>
        <thead>
          <tr>
            <th scope="col">Took effect</th>
            <th scope="col" className="num">
              Price per {unitText(unit)}
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.slice(0, TABLE_ROWS).map((point) => (
            <tr key={`${point.date}-${point.price}-row`}>
              <th scope="row">{point.date}</th>
              <td className="num">{localPrice(point.price, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 ? (
        <p className="fuel-history-more">
          {hidden} earlier {hidden === 1 ? 'change' : 'changes'} in this range are not listed here. The full series is
          in the history API for this country.
        </p>
      ) : null}
    </figure>
  )
}
