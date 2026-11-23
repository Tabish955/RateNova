import { insightStats, localInsight, type InsightStats, type SeriesPoint } from '../src/lib/insight-core'
import { buildPrompt, buildRetryPrompt, cleanInsight, insightProblem, sameOpening } from '../src/lib/insight-prompt'
import { MAX_POINTS, clientKey, isCalendarDate, takeToken } from '../src/lib/insight-guard'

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
 * The key is read from the environment and nothing else: GROQ_API_KEY is set
 * in Vercel (Settings → Environment Variables, Production and Preview) and in a
 * local .env file for `npm run dev`. No key is ever written into this file, so
 * nothing secret can be committed, pushed or copied out of the repository.
 */

/** Everything below is a switch you can leave alone. */
const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions'
const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'
const KEY = (process.env.GROQ_API_KEY || '').trim()
const TIMEOUT = 12000
const CACHE_TTL = 10 * 60 * 1000
const CACHE_LIMIT = 300

type ApiRequest = {
  method?: string
  body?: unknown
  headers?: Record<string, string | string[] | undefined>
}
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
  /** Rotates the shape of the readout. Regenerate sends a new one. */
  variant: number
}

type Attempt = { ok: true; text: string } | { ok: false; reason: string }

const CODE = /^[a-z0-9]{2,12}$/i
const cache = new Map<string, { text: string; at: number }>()
/** The last readout written for a pair and window, so a repeat can be caught. */
const recent = new Map<string, string>()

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
  const rawVariant = typeof candidate.variant === 'number' ? candidate.variant : Number(candidate.variant)
  const points = Array.isArray(candidate.points) ? candidate.points : null

  if (!CODE.test(base) || !CODE.test(target) || !points) return null
  if (points.length < 2 || points.length > MAX_POINTS) return null

  const clean: SeriesPoint[] = []
  for (const point of points) {
    if (!point || typeof point !== 'object') return null
    const { date, rate } = point as Record<string, unknown>
    if (typeof date !== 'string' || !isCalendarDate(date)) return null
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return null
    if (rate > 1e12) return null
    clean.push({ date, rate })
  }

  const variant = Number.isFinite(rawVariant) ? Math.abs(Math.trunc(rawVariant)) % 1000 : 0

  return { base: base.toUpperCase(), target: target.toUpperCase(), range, points: clean, fresh, variant }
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
        // Higher than a facts-only brief would need: the shape has to move, not
        // just the numbers. The checks below the call are what make this safe.
        temperature: 0.85,
        top_p: 0.95,
        presence_penalty: 0.4,
        frequency_penalty: 0.3,
        max_tokens: 300,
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
  return [
    payload.base,
    payload.target,
    payload.range,
    stats.last.date,
    stats.last.rate.toFixed(6),
    MODEL,
    payload.variant,
  ].join('|')
}

function windowKey(payload: Payload, stats: InsightStats): string {
  return [payload.base, payload.target, payload.range, stats.last.date, stats.last.rate.toFixed(6)].join('|')
}

function noteAnswer(key: string, text: string): void {
  if (recent.size >= CACHE_LIMIT) {
    const oldest = recent.keys().next().value
    if (oldest) recent.delete(oldest)
  }
  recent.set(key, text)
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')

  // A deployment can be checked without spending a token, and without telling a
  // stranger which model or account sits behind the panel.
  if (req.method === 'GET') {
    res.status(200).json({ configured: KEY.length > 0 })
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST with a pair and its daily points.' })
    return
  }

  // Limits come before any work: a rejected caller costs nothing but a header.
  const caller = clientKey(req.headers ?? {})
  const quota = takeToken(caller)
  if (!quota.ok) {
    res.setHeader('Retry-After', String(quota.retryAfter))
    res.status(429).json({ error: 'Too many insights requested. Try again later.' })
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

  const local = localInsight(stats, payload.base, payload.target, formatForNote, {
    variant: payload.variant,
    points: payload.points,
  })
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

  const window = windowKey(payload, stats)
  const previous = recent.get(window)
  const judge = (text: string): string | null => {
    const problem = insightProblem(text, context)
    if (problem) return problem
    // Same opening as the last one shown for this pair: the reader would think
    // Regenerate did nothing, so treat it as a failure and ask again.
    if (previous && sameOpening(text, previous)) {
      return 'it began with the same words as the previous readout'
    }
    return null
  }

  const problem = judge(first.text)
  if (!problem) {
    remember(key, first.text)
    noteAnswer(window, first.text)
    res.status(200).json({ text: first.text, source: 'ai', variant: payload.variant })
    return
  }

  const retry = buildRetryPrompt(payload.base, payload.target, problem, {
    previous: first.text,
    shape: `${payload.variant % 2 === 0 ? 'One or two sentences' : 'Two or three short sentences'}, 30 to 60 words.`,
  })
  const second = await askGroq(retry.system, `${brief.user}\n\n${retry.user}`)
  if (second.ok && !judge(second.text)) {
    remember(key, second.text)
    noteAnswer(window, second.text)
    res.status(200).json({ text: second.text, source: 'ai', variant: payload.variant })
    return
  }

  res.status(200).json({
    text: local,
    source: 'local',
    reason: `The model answer was not used: ${problem}.`,
  })
}
