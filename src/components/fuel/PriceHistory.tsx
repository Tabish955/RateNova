import { useId } from 'react'
import type { HistoryPoint } from '../../lib/fuel/client'
import { localPrice, unitText } from '../../lib/fuel/client'

/**
 * A price's own history, drawn as it happened.
 *
 * Few points, unevenly spaced in time, and sometimes only two: a chart that pretends
 * otherwise (smoothing, interpolation, a filled area implying continuity) would be
 * inventing data. So the points are placed by date, joined by straight segments, and
 * the caption states how many changes it is based on.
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
  const series = [...points].sort((a, b) => a.date.localeCompare(b.date))

  if (series.length < 2) {
    return (
      <p className="fuel-history-empty">
        {series.length === 1
          ? 'One price on record. The history starts the next time this price changes.'
          : 'No stored history for this fuel yet.'}
      </p>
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

  return (
    <figure className="fuel-history">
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
          {series.length} change{series.length === 1 ? '' : 's'} on record, newest {latest.date}
        </span>
      </figcaption>

      <table className="fuel-history-table">
        <caption className="visually-hidden">Recorded prices for {label}, newest first</caption>
        <thead>
          <tr>
            <th scope="col">Took effect</th>
            <th scope="col" className="num">
              Price per {unitText(unit)}
            </th>
          </tr>
        </thead>
        <tbody>
          {[...series].reverse().map((point) => (
            <tr key={`${point.date}-${point.price}-row`}>
              <th scope="row">{point.date}</th>
              <td className="num">{localPrice(point.price, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
