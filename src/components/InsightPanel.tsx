import { useEffect, useId, useState } from 'react'
import { formatRate } from '../lib/format'
import { requestInsight, type Insight } from '../lib/insight'
import { insightStats, localInsight } from '../lib/insight-core'
import type { SeriesPoint } from '../lib/insight-core'
import { SparkIcon } from './icons'

type Props = {
  from: string
  to: string
  range: string
  points: SeriesPoint[]
}

/**
 * The readout under the chart: what the window did, in sentences.
 *
 * The arithmetic version is on screen immediately. If the insights endpoint has
 * a model behind it, the written version replaces it and says so; if it does not,
 * the tag stays honest and nothing is lost.
 */
export function InsightPanel({ from, to, range, points }: Props) {
  const titleId = useId()
  const stats = insightStats(points)
  const last = points[points.length - 1]
  const signature = `${from}-${to}-${range}-${points.length}-${last?.date ?? ''}-${last?.rate ?? ''}`
  const [insight, setInsight] = useState<Insight | null>(null)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    if (!stats) return undefined
    let alive = true
    setAsking(true)
    setInsight(null)
    requestInsight({ from, to, range, points })
      .then((result) => {
        if (alive) setInsight(result)
      })
      .finally(() => {
        if (alive) setAsking(false)
      })
    return () => {
      alive = false
    }
    // The signature captures every input that changes the answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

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
          The readout
        </h3>
        <span className={`readout-tag readout-tag-${source}`}>
          {source === 'ai' ? (
            <>
              <SparkIcon /> Written by the model
            </>
          ) : (
            'From the rate file'
          )}
        </span>
      </div>

      <p className="readout-text" aria-live="polite">
        {text}
        {asking && <span className="readout-working"> · writing</span>}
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
