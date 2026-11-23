import { insightStats, localInsight, type InsightStats, type SeriesPoint } from '../src/lib/insight-core'
import { buildPrompt, buildRetryPrompt, cleanInsight, insightProblem, windowFacts } from '../src/lib/insight-prompt'

/**
 * The AI insights endpoint.
 *
 * A Vercel function so the model key never reaches the browser. It takes the
 * pair and the daily points, validates them, computes the window statistics
 * itself, and then asks Groq for two sentences built only from those numbers.
 * The answer is checked before it is shown — if it drifts off the pair, skips
 * the figures or slips into boilerplate, it is asked once more, and after that
 * the arithmetic readout is returned instead. The page therefore always has
 * something true to print, whether or not a model answers.
 *
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │  PASTE YOUR GROQ KEY IN THE LINE BELOW                               │
 * │  It stays on the server: this file is never bundled into the page.   │
 * │  On Vercel the environment variable GROQ_API_KEY is used instead.    │
 * └──────────────────────────────────────────────────────────────────────┘
 */

const GROQ_KEY_PASTED = ''

/** Everything below is a switch you can leave alone. */
const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions'
const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'
const KEY = (GROQ_KEY_PASTED || process.env.GROQ_API_KEY || '').trim()
const TIMEOUT = 12000
const CACHE_TTL = 10 * 60 * 1000
const CACHE_LIMIT = 300

type ApiRequest = { method?: string; body?: unknown }
type ApiResponse = {
  status(code: number): ApiResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

type Payload = {
  base: string
  target: string
  range: string
  points: SeriesPoint[]
  fresh: boolean
}

type Attempt = { ok: true; text: string } | { ok: false; reason: string }

const CODE = /^[a-z0-9]{2,12}$/i
const cache = new Map<string, { text: string; at: number }>()

const FORMATTER = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 })

function formatForNote(value: number): string {
  return FORMATTER.format(value)
}

function parseBody(raw: unknown): Payload | null {
  let body: unknown = raw
  if (typeof raw === 'string') {
    try {
      body = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!body || typeof body !== 'object') return null
  const candidate = body as Record<string, unknown>
  const base = typeof candidate.base === 'string' ? candidate.base.trim() : ''
  const target = typeof candidate.target === 'string' ? candidate.target.trim() : ''
  const range = typeof candidate.range === 'string' ? candidate.range.slice(0, 24) : ''
  const fresh = candidate.fresh === true
  const points = Array.isArray(candidate.points) ? candidate.points : null

  if (!CODE.test(base) || !CODE.test(target) || !points) return null
  if (points.length < 2 || points.length > 400) return null

  const clean: SeriesPoint[] = []
  for (const point of points) {
    if (!point || typeof point !== 'object') return null
    const { date, rate } = point as Record<string, unknown>
    if (typeof date !== 'string' || date.length < 4 || date.length > 20) return null
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return null
    clean.push({ date, rate })
  }

  return { base: base.toUpperCase(), target: target.toUpperCase(), range, points: clean, fresh }
}

function remember(key: string, text: string): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
    if (oldest) cache.delete(oldest[0])
  }
  cache.set(key, { text, at: Date.now() })
}

/** One call to Groq's OpenAI-compatible chat endpoint. Never throws. */
async function askGroq(system: string, user: string): Promise<Attempt> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT)
  try {
    const response = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KEY}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.35,
        top_p: 0.9,
        max_tokens: 260,
        stream: false,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return { ok: false, reason: 'The model key was rejected.' }
      if (response.status === 429) return { ok: false, reason: 'The model was busy; try again shortly.' }
      return { ok: false, reason: `The model returned ${response.status}.` }
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> }
    const raw = data.choices?.[0]?.message?.content
    if (typeof raw !== 'string') return { ok: false, reason: 'The model sent no text.' }

    const text = cleanInsight(raw)
    if (!text) return { ok: false, reason: 'The model sent no text.' }
    return { ok: true, text }
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError'
    return { ok: false, reason: aborted ? 'The model took too long.' : 'The model could not be reached.' }
  } finally {
    clearTimeout(timer)
  }
}

function cacheKey(payload: Payload, stats: InsightStats): string {
  return [payload.base, payload.target, payload.range, stats.last.date, stats.last.rate.toFixed(6), MODEL].join('|')
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')

  // A quick way to check a deployment without spending a token.
  if (req.method === 'GET') {
    res.status(200).json({
      provider: 'groq',
      model: MODEL,
      configured: KEY.length > 0,
      hint: KEY.length > 0 ? 'POST a pair and its points.' : 'Set GROQ_API_KEY or paste the key into api/insights.ts.',
    })
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST with a pair and its daily points.' })
    return
  }

  const payload = parseBody(req.body)
  if (!payload) {
    res.status(400).json({ error: 'Send base, target, range and at least two daily points.' })
    return
  }

  const stats = insightStats(payload.points)
  if (!stats) {
    res.status(422).json({ error: 'Those points do not describe a usable window.' })
    return
  }

  const local = localInsight(stats, payload.base, payload.target, formatForNote)
  const facts = windowFacts(payload.points, stats)
  const context = { base: payload.base, target: payload.target }

  if (!KEY) {
    res.status(200).json({ text: local, source: 'local', reason: 'No model key is configured.' })
    return
  }

  const key = cacheKey(payload, stats)
  const hit = payload.fresh ? undefined : cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    res.status(200).json({ text: hit.text, source: 'ai' })
    return
  }

  const brief = buildPrompt({ ...payload, stats })
  const first = await askGroq(brief.system, brief.user)
  if (!first.ok) {
    res.status(200).json({ text: local, source: 'local', reason: first.reason })
    return
  }

  const problem = insightProblem(first.text, context)
  if (!problem) {
    remember(key, first.text)
    res.status(200).json({ text: first.text, source: 'ai', focus: facts.headline })
    return
  }

  const retry = buildRetryPrompt(payload.base, payload.target, problem)
  const second = await askGroq(retry.system, `${brief.user}\n\n${retry.user}`)
  if (second.ok && !insightProblem(second.text, context)) {
    remember(key, second.text)
    res.status(200).json({ text: second.text, source: 'ai', focus: facts.headline })
    return
  }

  res.status(200).json({
    text: local,
    source: 'local',
    reason: `The model answer was not used: ${problem}.`,
  })
}
