/**
 * The brief handed to the language model, and the checks its answer has to pass.
 *
 * Two things make the readout useful rather than decorative. First, the brief
 * carries every number the panel prints, plus the shape of the window — where the
 * latest rate sits in the range, how long the current run is, which day moved
 * most — so the model has something specific to write about. Second, the answer
 * is checked before it is shown: it has to name the pair, quote real figures from
 * the brief, and avoid the stock phrases that turn a readout into boilerplate.
 * When it fails those checks the caller asks once more, then falls back to the
 * arithmetic readout, which is always true.
 */

import type { InsightStats, SeriesPoint } from './insight-core'

export type WindowFacts = {
  stats: InsightStats
  /** Where the closing rate sits between the low (0) and the high (1). */
  rangePosition: number
  /** Closing rate against the window mean, in percent. */
  aboveMean: number
  biggestMove: { date: string; percent: number } | null
  /** Consecutive days moving the same way at the end of the window. */
  streak: { direction: 'up' | 'down'; days: number }
  upDays: number
  downDays: number
  /** Change over the last few points, plus how many points that covers. */
  recent: { days: number; change: number }
  /** A one-line guess at the most distinctive feature, offered to the model. */
  headline: string
}

const QUIET_DAY = 0.02

function pct(from: number, to: number): number {
  return from === 0 ? 0 : ((to - from) / from) * 100
}

export function windowFacts(points: SeriesPoint[], stats: InsightStats): WindowFacts {
  const span = stats.high - stats.low
  const rangePosition = span === 0 ? 0.5 : Math.min(1, Math.max(0, (stats.last.rate - stats.low) / span))
  const aboveMean = stats.mean === 0 ? 0 : ((stats.last.rate - stats.mean) / stats.mean) * 100

  let biggestMove: { date: string; percent: number } | null = null
  let upDays = 0
  let downDays = 0
  for (let index = 1; index < points.length; index += 1) {
    const move = pct(points[index - 1].rate, points[index].rate)
    if (move > QUIET_DAY) upDays += 1
    if (move < -QUIET_DAY) downDays += 1
    if (!biggestMove || Math.abs(move) > Math.abs(biggestMove.percent)) {
      biggestMove = { date: points[index].date, percent: move }
    }
  }

  let days = 0
  let direction: 'up' | 'down' = 'up'
  for (let index = points.length - 1; index > 0; index -= 1) {
    const move = pct(points[index - 1].rate, points[index].rate)
    const step = move > QUIET_DAY ? 'up' : move < -QUIET_DAY ? 'down' : null
    if (step === null) break
    if (days === 0) direction = step
    if (step !== direction) break
    days += 1
  }

  const recentDays = Math.min(5, points.length - 1)
  const recent = {
    days: recentDays,
    change: pct(points[points.length - 1 - recentDays].rate, stats.last.rate),
  }

  const magnitude = Math.abs(stats.change)
  let headline: string
  if (magnitude < 0.15 && stats.dailyMove < 0.15) {
    headline = `the pair barely moved all window (${stats.change.toFixed(2)}%, average daily move ${stats.dailyMove.toFixed(2)}%)`
  } else if (rangePosition >= 0.8) {
    headline = `the latest rate sits near the top of the window (${Math.round(rangePosition * 100)}% of the way from low to high)`
  } else if (rangePosition <= 0.2) {
    headline = `the latest rate sits near the bottom of the window (${Math.round(rangePosition * 100)}% of the way from low to high)`
  } else if (days >= 3) {
    headline = `${days} days in a row moving ${direction}`
  } else if (stats.dailyMove >= 0.6) {
    headline = `the daily moves are large for a reference rate (average ${stats.dailyMove.toFixed(2)}% a day)`
  } else {
    headline = `the pair moved ${stats.change > 0 ? 'up' : 'down'} ${magnitude.toFixed(2)}% across the window`
  }

  return { stats, rangePosition, aboveMean, biggestMove, streak: { direction, days }, upDays, downDays, recent, headline }
}

const NUMBER = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 })

function figure(value: number): string {
  return NUMBER.format(value)
}

export type BriefInput = {
  base: string
  target: string
  range: string
  points: SeriesPoint[]
  stats: InsightStats
}

export function buildPrompt(input: BriefInput): { system: string; user: string } {
  const facts = windowFacts(input.points, input.stats)
  const { stats } = facts
  const moves = input.points.length - 1

  const system = [
    'You write the two-sentence readout that sits under a currency chart on a reference-rate website.',
    'The reader is about to convert money and wants to know what this window of rates actually looks like.',
    '',
    'Rules:',
    '1. Use only the figures in BREAKDOWN. Never invent a number, a date, an event, a policy or a fact about a country.',
    '2. Name the pair in the first sentence, for example "USD/PKR" or "the US dollar against the Pakistani rupee".',
    '3. Lead with whatever is most distinctive in BREAKDOWN — where the latest rate sits in its range, a run of days, an oversized daily move, or a flat stretch. Do not open by merely restating the change.',
    '4. Quote at least two figures exactly as they appear in BREAKDOWN, and only figures from it.',
    '5. End with what it means for a conversion made today, in one short clause (for example that the amount lands near the top of the recent range).',
    '6. Never forecast, never give a target, never suggest buying, selling, waiting or hedging, and never call anything cheap or expensive.',
    '7. Never mention AI, models, prompts, data, sources, APIs, providers, websites, or this brief. Never apologise or explain yourself.',
    '8. Two sentences, 35 to 65 words, plain English, one paragraph, no lists, no headings, no markdown, no quotes around the whole answer.',
  ].join('\n')

  const lines = [
    `Pair: ${input.base}/${input.target}`,
    `Window: ${input.range || `${stats.window} days`}, ${stats.first.date} to ${stats.last.date} (${stats.window} daily rates, ${moves} day-to-day moves)`,
    `Opening rate: ${figure(stats.first.rate)} on ${stats.first.date}`,
    `Latest rate: ${figure(stats.last.rate)} on ${stats.last.date}`,
    `Change across the window: ${stats.change >= 0 ? '+' : ''}${stats.change.toFixed(2)}%`,
    `Highest: ${figure(stats.high)}; lowest: ${figure(stats.low)}; average: ${figure(stats.mean)}`,
    `Latest sits ${Math.round(facts.rangePosition * 100)}% of the way up the low-to-high range, and ${facts.aboveMean >= 0 ? '+' : ''}${facts.aboveMean.toFixed(2)}% against the average`,
    `Average size of a daily move: ${stats.dailyMove.toFixed(2)}%`,
    facts.biggestMove
      ? `Largest single day: ${facts.biggestMove.date}, ${facts.biggestMove.percent >= 0 ? '+' : ''}${facts.biggestMove.percent.toFixed(2)}%`
      : 'Largest single day: not enough days to say',
    `Days that rose: ${facts.upDays}; days that fell: ${facts.downDays}`,
    `Most recent ${facts.recent.days} days: ${facts.recent.change >= 0 ? '+' : ''}${facts.recent.change.toFixed(2)}%; current run: ${
      facts.streak.days > 0 ? `${facts.streak.days} day(s) ${facts.streak.direction}` : 'no run'
    }`,
    `Most distinctive feature in these numbers: ${facts.headline}. Use it unless the figures above say something more striking.`,
    '',
    `Write the readout for ${input.base}/${input.target} now. Two sentences, 35 to 65 words.`,
  ]

  return { system, user: lines.join('\n') }
}

/** A second attempt, told exactly what was wrong with the first one. */
export function buildRetryPrompt(base: string, target: string, problem: string): { system: string; user: string } {
  return {
    system:
      'You previously wrote a readout that was rejected. Rewrite it completely and obey every rule, especially the word limit and the requirement to quote two figures from the brief.',
    user: `The last answer was rejected because ${problem}.\n\nWrite a fresh two-sentence readout for ${base}/${target}, 35 to 65 words, quoting at least two figures from the brief and naming the pair.`,
  }
}

const BANNED = [
  /\bas an ai\b/i,
  /\blanguage model\b/i,
  /\bchatgpt\b/i,
  /\bopenai\b/i,
  /\bgroq\b/i,
  /\bllama\b/i,
  /\bprompt\b/i,
  /\bi (?:cannot|can't|am unable|am sorry|'m sorry)\b/i,
  /\b(?:data ?(?:set|source)|source of (?:the|this) data|api|provider|upstream|cdn)\b/i,
  /\b(?:financial|investment) advice\b/i,
  /\b(?:buy|sell|go long)\b/i,
  /\b(?:guarantee|sure thing|risk-free)\b/i,
]

const MARKUP = /(^|\n)\s*(?:[-*•#]|\d+\.)\s|\*\*|__|```|<[a-z]/i

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*'

/** Figures the answer quotes, with dates removed so a day number is not counted as a rate. */
function figureCount(text: string): number {
  const withoutDates = text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(new RegExp(`\\b\\d{1,2}\\s+${MONTH}\\b`, 'gi'), ' ')
    .replace(new RegExp(`\\b${MONTH}\\s+\\d{1,2}\\b`, 'gi'), ' ')
  const matches = withoutDates.match(/\d+(?:[.,]\d+)?/g) ?? []
  return matches.length
}

export type CheckContext = { base: string; target: string; baseName?: string; targetName?: string }

/** Null when the answer is usable, otherwise a short reason the caller can log or retry on. */
export function insightProblem(text: string, context: CheckContext): string | null {
  if (text.length < 40) return 'it was too short to say anything'
  if (text.length > 600) return 'it was far longer than two sentences'
  if (MARKUP.test(text)) return 'it used markdown or a list'
  if (BANNED.some((pattern) => pattern.test(text))) return 'it mentioned things a readout must not mention'

  const haystack = text.toLowerCase()
  const named =
    haystack.includes(context.base.toLowerCase()) ||
    haystack.includes(context.target.toLowerCase()) ||
    Boolean(context.baseName && haystack.includes(context.baseName.toLowerCase())) ||
    Boolean(context.targetName && haystack.includes(context.targetName.toLowerCase()))
  if (!named) return 'it never named the pair'

  if (figureCount(text) < 2) return 'it quoted fewer than two figures from the brief'
  return null
}

/** Trims the model's habits — fences, labels, curly quotes wrapping the whole thing. */
export function cleanInsight(raw: string): string {
  let text = raw.replace(/\r/g, '').trim()
  text = text.replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/i, '').trim()
  text = text.replace(/^(?:insight|readout|answer|output)\s*:\s*/i, '').trim()
  text = text.replace(/^["“']([\s\S]*)["”']$/, '$1').trim()
  return text.replace(/\s+/g, ' ').trim()
}
