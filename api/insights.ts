/**
 * The readout endpoint.
 *
 * A serverless function so the model key never reaches the browser. It is the
 * same feature the reference project runs as a Supabase edge function: the same
 * gateway, the same model, the same two-sentence brief. The difference is that
 * this one degrades honestly — with no key it returns the arithmetic readout
 * computed from the daily file instead of failing.
 *
 * Environment (all optional):
 *   LOVABLE_API_KEY  key for the Lovable AI gateway
 *   AI_API_KEY       alternative name for the same key
 *   AI_GATEWAY_URL   override the chat-completions endpoint
 *   AI_MODEL         override the model
 */

import { insightStats, localInsight, type InsightStats, type SeriesPoint } from '../src/lib/insight-core'

const GATEWAY = process.env.AI_GATEWAY_URL || 'https://ai.gateway.lovable.dev/v1/chat/completions'
const MODEL = process.env.AI_MODEL || 'google/gemini-2.5-flash'
const KEY = process.env.LOVABLE_API_KEY || process.env.AI_API_KEY || ''
const TIMEOUT = 12000
const CACHE_TTL = 10 * 60 * 1000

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

const CODE = /^[a-z0-9]{2,12}$/i
const cache = new Map<string, { text: string; at: number }>()

function formatForNote(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 }).format(value)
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
  const range = typeof candidate.range === 'string' ? candidate.range.slice(0, 12) : ''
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

function prompt(stats: InsightStats, base: string, target: string, range: string): { system: string; user: string } {
  const system =
    'You write short foreign-exchange readouts for a reference-rate website. ' +
    'Use only the numbers given. Never predict, never advise buying or selling, never mention targets or leverage. ' +
    'Two sentences, at most 55 words, plain English, no lists, no headings.'

  const user = [
    `Pair: ${base}/${target}`,
    `Window: ${range || `${stats.window} published days`} (${stats.first.date} to ${stats.last.date})`,
    `Opening rate: ${formatForNote(stats.first.rate)}`,
    `Closing rate: ${formatForNote(stats.last.rate)}`,
    `Change over the window: ${stats.change.toFixed(2)}%`,
    `High: ${formatForNote(stats.high)}; low: ${formatForNote(stats.low)}`,
    `Average absolute daily move: ${stats.dailyMove.toFixed(2)}%`,
    '',
    'Write the readout for someone converting money at a reference rate.',
  ].join('\n')

  return { system, user }
}

async function askModel(stats: InsightStats, payload: Payload): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT)
  try {
    const { system, user } = prompt(stats, payload.base, payload.target, payload.range)
    const response = await fetch(GATEWAY, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.2,
        max_tokens: 220,
        stream: false,
      }),
      signal: controller.signal,
    })
    if (!response.ok) return null
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const text = data.choices?.[0]?.message?.content
    if (typeof text !== 'string') return null
    const cleaned = text.replace(/\s+/g, ' ').trim()
    return cleaned.length > 0 && cleaned.length <= 600 ? cleaned : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')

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

  if (!KEY) {
    res.status(200).json({ text: local, source: 'local', reason: 'No model key is configured.' })
    return
  }

  const key = `${payload.base}${payload.target}${payload.range}${stats.last.date}${stats.last.rate.toFixed(6)}`
  const hit = payload.fresh ? undefined : cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    res.status(200).json({ text: hit.text, source: 'ai' })
    return
  }

  const text = await askModel(stats, payload)
  if (!text) {
    res.status(200).json({ text: local, source: 'local', reason: 'The model did not answer.' })
    return
  }

  cache.set(key, { text, at: Date.now() })
  res.status(200).json({ text, source: 'ai' })
}
