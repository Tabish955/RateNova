import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useHistory } from '../hooks/data'
import { formatDateShort, formatPercent, formatRate } from '../lib/format'
import { RANGES, type RangeKey } from '../lib/store'
import { DirectionCaret } from './icons'
import { InsightPanel } from './InsightPanel'

type Props = {
  from: string
  to: string
}

const RANGE_KEYS = Object.keys(RANGES) as RangeKey[]
const RANGE_HINT: Partial<Record<RangeKey, string>> = {
  '7D': 'Last 7 days',
  '30D': 'Last 30 days',
}

/**
 * Catmull-Rom through the points, converted to cubic beziers. It reads as a
 * shape without inventing extremes: the tension is below the overshoot threshold,
 * so the curve never rises above the printed high or below the printed low.
 */
function smoothPath(coords: { x: number; y: number }[]): string {
  if (coords.length < 2) return ''
  const tension = 1 / 6
  const parts = [`M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`]
  for (let index = 0; index < coords.length - 1; index += 1) {
    const p0 = coords[index - 1] ?? coords[index]
    const p1 = coords[index]
    const p2 = coords[index + 1]
    const p3 = coords[index + 2] ?? p2
    const c1x = p1.x + (p2.x - p0.x) * tension
    const c1y = p1.y + (p2.y - p0.y) * tension
    const c2x = p2.x - (p3.x - p1.x) * tension
    const c2y = p2.y - (p3.y - p1.y) * tension
    parts.push(
      `C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    )
  }
  return parts.join(' ')
}

export function PairChart({ from, to }: Props) {
  const gradientId = `rate-fill-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const [range, setRange] = useState<RangeKey>('30D')
  const history = useHistory(from, to, range)
  const [hover, setHover] = useState<number | null>(null)
  const plotRef = useRef<HTMLDivElement>(null)

  const points = history.snapshot?.points ?? []

  const model = useMemo(() => {
    if (points.length < 2) return null
    const rates = points.map((point) => point.rate)
    const first = points[0]
    const last = points[points.length - 1]
    const high = Math.max(...rates)
    const low = Math.min(...rates)
    const spread = high - low || high * 0.01 || 1
    const top = high + spread * 0.12
    const bottom = Math.max(0, low - spread * 0.12)
    const span = top - bottom || 1

    const coords = points.map((point, index) => ({
      x: (index / (points.length - 1)) * 100,
      y: 100 - ((point.rate - bottom) / span) * 100,
    }))

    const line = smoothPath(coords)
    const area = `${line} L 100 100 L 0 100 Z`

    const moves = points.slice(1).map((point, index) => {
      const before = points[index].rate
      return before === 0 ? 0 : ((point.rate - before) / before) * 100
    })
    const biggestMove = Math.max(...moves.map((move) => Math.abs(move)), 0.0001)

    const daily = moves.length
      ? moves.reduce((sum, move) => sum + Math.abs(move), 0) / moves.length
      : 0

    return {
      first,
      last,
      high,
      low,
      change: first.rate !== 0 ? ((last.rate - first.rate) / first.rate) * 100 : 0,
      coords,
      line,
      area,
      moves,
      biggestMove,
      daily,
      lastCoord: coords[coords.length - 1],
    }
  }, [points])

  const direction = model ? (model.change > 0.005 ? 'up' : model.change < -0.005 ? 'down' : 'flat') : 'flat'
  const hovered = hover != null ? points[hover] : null
  const hoveredCoord = hover != null && model ? model.coords[hover] : null

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!model || points.length < 2) return
    const rect = plotRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    const ratio = (event.clientX - rect.left) / rect.width
    const index = Math.round(Math.min(1, Math.max(0, ratio)) * (points.length - 1))
    setHover(index)
  }

  /**
   * The same scrub the pointer gives, for a keyboard: arrows walk one day at a time,
   * Home and End jump to the ends of the range, Escape puts the ruler away. The
   * tooltip is the pointer's; a reader hears the same value through a live region.
   */
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!model || points.length < 2) return
    const last = points.length - 1
    const move = (index: number) => {
      event.preventDefault()
      setHover(Math.min(last, Math.max(0, index)))
    }
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        move((hover ?? -1) + 1)
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        move(hover == null ? last : hover - 1)
        break
      case 'Home':
        move(0)
        break
      case 'End':
        move(last)
        break
      case 'Escape':
        setHover(null)
        break
      default:
        break
    }
  }

  const summary =
    model && history.status === 'ready'
      ? `${from} to ${to} moved ${formatPercent(model.change)} over ${RANGES[range].label}, from ${formatRate(
          model.first.rate,
        )} on ${formatDateShort(model.first.date)} to ${formatRate(model.last.rate)} on ${formatDateShort(
          model.last.date,
        )}. The high was ${formatRate(model.high)}, the low was ${formatRate(model.low)}, and the average daily move was ${model.daily.toFixed(2)}%.`
      : `History of ${from} to ${to} is not available yet.`

  return (
    <div className="chart-column">
      <figure className="chart">
      <div className="chart-head">
        <div>
          <p className="label">The pair, over time</p>
          <h2 className="chart-title">
            {from} to {to}
          </h2>
        </div>
        <div className="range-tabs" role="group" aria-label="Chart range">
          {RANGE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className="range-tab"
              aria-pressed={range === key}
              title={RANGE_HINT[key]}
              onClick={() => {
                setRange(key)
                setHover(null)
              }}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {history.status === 'ready' && model ? (
        <div className="chart-stats">
          <span className={`change change-${direction}`}>
            <DirectionCaret direction={direction} />
            {formatPercent(model.change)}
            <span className="change-window"> over {RANGES[range].label}</span>
          </span>
          <span className="chart-stat">
            <span className="label">High</span> {formatRate(model.high)}
          </span>
          <span className="chart-stat">
            <span className="label">Low</span> {formatRate(model.low)}
          </span>
          <span className="chart-stat">
            <span className="label">Daily move</span> {model.daily.toFixed(2)}%
          </span>
        </div>
      ) : null}

      <div className="chart-body">
        {history.status === 'loading' && (
          <div className="chart-loading" style={{ minHeight: '260px' }}>
            <div className="chart-skeleton" aria-hidden="true" />
            <p className="state-note" role="status">
              Loading {RANGES[range].label} of daily rates
              {history.progress ? `: ${history.progress.done} of ${history.progress.total} days` : ''}
            </p>
          </div>
        )}

        {history.status === 'error' && (
          <div className="state-note" role="alert">
            <span>{history.error ?? 'History could not be loaded.'}</span>
            <button type="button" className="link-button" onClick={history.retry}>
              Try again
            </button>
          </div>
        )}

        {history.status === 'ready' && !model && (
          <div className="state-note">History is not available for this pair yet. Try a longer range later.</div>
        )}

        {history.status === 'ready' && model && (
          <div
            className="chart-plot"
            ref={plotRef}
            onPointerMove={handlePointer}
            onPointerLeave={() => setHover(null)}
            onKeyDown={handleKeyDown}
            onFocus={() => setHover((current) => current ?? points.length - 1)}
            onBlur={() => setHover(null)}
            tabIndex={0}
            role="img"
            aria-label={`${summary} Focus the chart and use the left and right arrow keys to read it day by day.`}
          >
            <svg className="chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
                  <stop offset="70%" stopColor="var(--accent)" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                </linearGradient>
              </defs>
              <g className="chart-grid">
                {[20, 40, 60, 80].map((y) => (
                  <line key={y} x1="0" y1={y} x2="100" y2={y} vectorEffect="non-scaling-stroke" />
                ))}
              </g>
              <path className="chart-area" d={model.area} fill={`url(#${gradientId})`} />
              <path className="chart-line-halo" d={model.line} vectorEffect="non-scaling-stroke" />
              <path className="chart-line" d={model.line} pathLength={1} vectorEffect="non-scaling-stroke" />
            </svg>

            <span
              className="chart-latest"
              style={{ left: `${model.lastCoord.x}%`, top: `${model.lastCoord.y}%` }}
              aria-hidden="true"
            />

            {hovered && (
              <span className="visually-hidden" aria-live="polite">
                {formatRate(hovered.rate)} on {formatDateShort(hovered.date)}
              </span>
            )}

            {hoveredCoord && (
              <>
                <span className="chart-crosshair" style={{ left: `${hoveredCoord.x}%` }} aria-hidden="true" />
                <span
                  className="chart-dot"
                  style={{ left: `${hoveredCoord.x}%`, top: `${hoveredCoord.y}%` }}
                  aria-hidden="true"
                />
                {hovered && (
                  <span
                    className="chart-tip"
                    style={{ left: `clamp(66px, ${hoveredCoord.x}%, calc(100% - 66px))` }}
                    role="presentation"
                  >
                    <span className="chart-tip-rate">{formatRate(hovered.rate)}</span>
                    <span className="chart-tip-date">{formatDateShort(hovered.date)}</span>
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {history.status === 'ready' && model && (
        <div className="chart-x" aria-hidden="true">
          <span>{formatDateShort(model.first.date)}</span>
          <span>{formatDateShort(model.last.date)}</span>
        </div>
      )}

      {history.status === 'ready' && model && model.moves.length > 0 && (
        <div className="chart-moves-wrap">
          <span className="label chart-moves-label">Daily moves, {RANGES[range].label}</span>
          <div className="chart-moves" aria-hidden="true">
            {model.moves.map((move, index) => {
              const height = Math.max(4, (Math.abs(move) / model.biggestMove) * 100)
              return (
                <span key={index} className={`chart-move chart-move-${move >= 0 ? 'up' : 'down'}`}>
                  <span style={{ height: `${height}%` }} />
                </span>
              )
            })}
          </div>
        </div>
      )}

      <figcaption className="chart-caption">
        {history.status === 'ready' && history.snapshot ? (
          <>
            Each point is one day's reference rate
            {history.snapshot.step > 1 ? `, sampled every ${history.snapshot.step} days in this view` : ''}. Latest
            point: {formatDateShort(points[points.length - 1]?.date ?? '')}.
          </>
        ) : (
          'One point per day, dated.'
        )}
      </figcaption>
      </figure>

      {history.status === 'ready' && model ? (
        <InsightPanel from={from} to={to} range={RANGES[range].label} points={points} />
      ) : null}
    </div>
  )
}
