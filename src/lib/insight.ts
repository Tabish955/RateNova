import { formatRate } from './format'
import { insightStats, localInsight, type InsightStats, type SeriesPoint } from './insight-core'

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
}

const CACHE_PREFIX = 'rn.insight.v1.'
const CACHE_TTL = 6 * 60 * 60 * 1000
const TIMEOUT = 15000

function cacheKey(input: Request, stats: InsightStats): string {
  // The model output only changes when the data does, so the key carries the
  // pair, the window size and the last published rate.
  return `${CACHE_PREFIX}${input.from}-${input.to}-${input.range}-${stats.window}-${stats.last.date}-${stats.last.rate.toFixed(6)}`
}

function readCache(key: string): Insight | null {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { insight: Insight; at: number }
    if (!parsed?.insight?.text || Date.now() - parsed.at > CACHE_TTL) return null
    return parsed.insight
  } catch {
    return null
  }
}

function writeCache(key: string, insight: Insight): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ insight, at: Date.now() }))
  } catch {
    // Session storage can be full or blocked; the readout still renders.
  }
}

/**
 * Ask the server for a written readout. The endpoint calls a language model when
 * one is configured and otherwise answers with the arithmetic readout, so this
 * promise always resolves with something true about the pair.
 */
export async function requestInsight(input: Request): Promise<Insight | null> {
  const stats = insightStats(input.points)
  if (!stats) return null

  const key = cacheKey(input, stats)
  const cached = readCache(key)
  if (cached) return cached

  const local = (reason?: string): Insight => ({
    text: localInsight(stats, input.from, input.to, formatRate),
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
      }),
      signal: controller.signal,
    })

    if (!response.ok) return local('The insights endpoint did not answer.')

    const data = (await response.json()) as Partial<Insight>
    if (typeof data.text !== 'string' || data.text.trim() === '') return local('The insights endpoint sent no text.')

    const insight: Insight = {
      text: data.text.trim(),
      source: data.source === 'ai' ? 'ai' : 'local',
      reason: typeof data.reason === 'string' ? data.reason : undefined,
    }
    writeCache(key, insight)
    return insight
  } catch {
    // No endpoint (local dev), blocked network or a timeout: the computed
    // readout is still correct, so show that instead of an error.
    return local('The insights endpoint was unreachable.')
  } finally {
    window.clearTimeout(timer)
  }
}
