import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { formatRate } from '../lib/format'
import { requestInsight, type Insight } from '../lib/insight'
import { insightStats, localInsight, type SeriesPoint } from '../lib/insight-core'
import { RefreshIcon, SparkIcon } from './icons'

type Props = {
  from: string
  to: string
  range: string
  points: SeriesPoint[]
}

/**
 * AI insights under the chart.
 *
 * Every mount, pair change and range change asks again, and the regenerate
 * control asks again immediately. The arithmetic version is on screen from the
 * first render so the panel is never empty; when the endpoint has a model behind
 * it, the written version replaces it and the tag says so.
 */
export function InsightPanel({ from, to, range, points }: Props) {
  const titleId = useId()
  const stats = insightStats(points)
  const last = points[points.length - 1]
  const signature = `${from}-${to}-${range}-${points.length}-${last?.date ?? ''}-${last?.rate ?? ''}`
  const [insight, setInsight] = useState<Insight | null>(null)
  const [asking, setAsking] = useState(false)
  const requestId = useRef(0)

  const ask = useCallback(
    (fresh: boolean) => {
      const id = requestId.current + 1
      requestId.current = id
      setAsking(true)
      requestInsight({ from, to, range, points, fresh })
        .then((result) => {
          if (requestId.current === id) setInsight(result)
        })
        .finally(() => {
          if (requestId.current === id) setAsking(false)
        })
      // The signature captures every input that changes the answer.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [signature],
  )

  useEffect(() => {
    ask(false)
  }, [ask])

  if (!stats) return null

  const fallback = localInsight(stats, from, to, formatRate)
  const text = insight?.text ?? fallback
  const source = insight?.source ?? 'local'

  const change = stats.change
  const direction = change > 0.05 ? 'up' : change < -0.05 ? 'down' : 'flat'

  return (
    <section className="readout" aria-labelledby={titleId}>
      <div className="readout-head">
        <h3 className="label readout-title" id={titleId}>
          <SparkIcon /> AI insights
        </h3>
        <div className="readout-tools">
          <span
            className={`readout-tag readout-tag-${source}`}
            title={insight?.reason ?? (source === 'ai' ? 'Written by the model from this window of rates.' : undefined)}
          >
            {source === 'ai' ? 'Written for this pair' : 'Computed from the window'}
          </span>
          <button
            type="button"
            className="readout-refresh"
            onClick={() => ask(true)}
            disabled={asking}
            aria-label="Regenerate the AI insight for this pair"
          >
            <RefreshIcon className={asking ? 'spin' : undefined} />
            <span>{asking ? 'Writing' : 'Regenerate'}</span>
          </button>
        </div>
      </div>

      <p className="readout-text" aria-live="polite">
        {text}
      </p>

      <dl className="readout-facts">
        <div>
          <dt>Change</dt>
          <dd className={`change change-${direction}`}>
            {change > 0 ? '+' : ''}
            {change.toFixed(2)}%
          </dd>
        </div>
        <div>
          <dt>Range</dt>
          <dd className="num">
            {formatRate(stats.low)}–{formatRate(stats.high)}
          </dd>
        </div>
        <div>
          <dt>Average daily move</dt>
          <dd className="num">{stats.dailyMove.toFixed(2)}%</dd>
        </div>
      </dl>
    </section>
  )
}
