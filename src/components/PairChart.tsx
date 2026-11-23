import { useMemo, useRef, useState, type PointerEvent } from 'react'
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

export function PairChart({ from, to }: Props) {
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

    const line = coords
      .map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(3)} ${coord.y.toFixed(3)}`)
      .join(' ')
    const area = `${line} L 100 100 L 0 100 Z`

    return {
      first,
      last,
      high,
      low,
      change: first.rate !== 0 ? ((last.rate - first.rate) / first.rate) * 100 : 0,
      coords,
      line,
      area,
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

  const summary =
    model && history.status === 'ready'
      ? `${from} to ${to} moved ${formatPercent(model.change)} over ${RANGES[range].label}, from ${formatRate(
          model.first.rate,
        )} on ${formatDateShort(model.first.date)} to ${formatRate(model.last.rate)} on ${formatDateShort(
          model.last.date,
        )}. The high was ${formatRate(model.high)} and the low was ${formatRate(model.low)}.`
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
        </div>
      ) : null}

      <div className="chart-body">
        {history.status === 'loading' && (
          <div className="chart-loading" style={{ minHeight: '260px' }}>
            <div className="chart-skeleton" aria-hidden="true" />
            <p className="state-note" role="status">
              Loading {RANGES[range].label} of published rates
              {history.progress ? `: ${history.progress.done} of ${history.progress.total} files` : ''}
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
          <div className="state-note">History is not published for this pair yet. Try a longer range later.</div>
        )}

        {history.status === 'ready' && model && (
          <div
            className="chart-plot"
            ref={plotRef}
            onPointerMove={handlePointer}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label={summary}
          >
            <svg className="chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <g className="chart-grid">
                {[20, 40, 60, 80].map((y) => (
                  <line key={y} x1="0" y1={y} x2="100" y2={y} vectorEffect="non-scaling-stroke" />
                ))}
              </g>
              <path className="chart-area" d={model.area} />
              <path className="chart-line" d={model.line} pathLength={1} vectorEffect="non-scaling-stroke" />
            </svg>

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

      <figcaption className="chart-caption">
        {history.status === 'ready' && history.snapshot ? (
          <>
            Each point is a published daily rate
            {history.snapshot.step > 1 ? `, sampled every ${history.snapshot.step} days in this view` : ''}. Latest
            published file: {formatDateShort(points[points.length - 1]?.date ?? '')}.
          </>
        ) : (
          'Daily files from the same source as the converter.'
        )}
      </figcaption>
      </figure>

      {history.status === 'ready' && model ? (
        <InsightPanel from={from} to={to} range={RANGES[range].label} points={points} />
      ) : null}
    </div>
  )
}
