import { formatRate } from './format'
import { insightStats, localInsight, type SeriesPoint } from './insight-core'

export type InsightSource = 'ai' | 'local'

export type Insight = {
  text: string
  source: InsightSource
  /** Present when the endpoint answered without a model, e.g. no key configured. */
  reason?: string
}

type Request = {
  from: string
  to: string
  range: string
  points: SeriesPoint[]
  /** Ask the endpoint to skip its own cache, used by the regenerate control. */
  fresh?: boolean
  /** Rotates the shape of the readout; a new one is sent on every regenerate. */
  variant?: number
}

const TIMEOUT = 20000

/**
 * Ask the server for a written readout. The endpoint calls a language model when
 * one is configured and otherwise answers with the arithmetic readout, so this
 * promise always resolves with something true about the pair. Nothing is cached
 * in the browser: a reload or a new pair always asks again.
 */
export async function requestInsight(input: Request): Promise<Insight | null> {
  const stats = insightStats(input.points)
  if (!stats) return null

  const local = (reason?: string): Insight => ({
    text: localInsight(stats, input.from, input.to, formatRate, {
      variant: input.variant ?? 0,
      points: input.points,
    }),
    source: 'local',
    reason,
  })

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT)

  try {
    const response = await fetch('/api/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base: input.from,
        target: input.to,
        range: input.range,
        points: input.points,
        fresh: input.fresh === true,
        variant: input.variant ?? 0,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      // A rate-limited caller still gets a true readout; the reason says why.
      const reason =
        response.status === 429
          ? 'Too many requests for a written readout just now.'
          : 'The insights endpoint did not answer.'
      return local(reason)
    }

    const data = (await response.json()) as Partial<Insight>
    if (typeof data.text !== 'string' || data.text.trim() === '') return local('The insights endpoint sent no text.')

    return {
      text: data.text.trim(),
      source: data.source === 'ai' ? 'ai' : 'local',
      reason: typeof data.reason === 'string' ? data.reason : undefined,
    }
  } catch {
    // No endpoint (local dev), blocked network or a timeout: the computed
    // readout is still correct, so show that instead of an error.
    return local('The insights endpoint was unreachable.')
  } finally {
    window.clearTimeout(timer)
  }
}
