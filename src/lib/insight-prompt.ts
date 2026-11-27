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

// The `.js` extension is what the compiled file is called on the server; see the
// note at the top of `api/rates.ts`. Types stay in their own statement.
import { windowFacts } from './insight-core.js'
import type { InsightStats, SeriesPoint, WindowFacts } from './insight-core.js'

/**
 * Angles the brief can take.
 *
 * The first version of this brief asked for "two sentences, 35 to 65 words" and
 * got exactly that every time: change, range, average, in that order. A readout
 * that arrives in one shape is read once and skipped after. Each angle below
 * leads with a different feature of the same window and asks for a different
 * length, so two generations of the same pair rarely look alike.
 */
type Angle = {
  name: string
  /** Only offered when the window has the feature this angle describes. */
  when?: (facts: WindowFacts, stats: InsightStats) => boolean
  opening: string
  shape: string
}

const ANGLES: Angle[] = [
  {
    name: 'range',
    opening:
      'Open on where the latest rate sits inside the window — near the top, near the bottom, or in the middle of the low-to-high range — and say what that means for a conversion today.',
    shape: 'Two sentences, 35 to 60 words.',
  },
  {
    name: 'average',
    opening:
      'Open by comparing the latest rate with the window average, rather than with the opening rate. Say which side of the average it is on and by how much.',
    shape: 'One sentence of 28 to 45 words, then one short sentence of at most 15 words.',
  },
  {
    name: 'path',
    when: (facts) => facts.upDays > 1 && facts.downDays > 1,
    opening:
      'Open on the shape of the path: how many days rose, how many fell, and whether the pair travelled further than it ended up. Mention the range second.',
    shape: 'Two or three short sentences, 40 to 70 words in total.',
  },
  {
    name: 'sharpest-day',
    when: (facts) => Boolean(facts.biggestMove && Math.abs(facts.biggestMove.percent) >= 0.05),
    opening:
      'Open on the single largest day-to-day move, naming its date, then widen out to the window as a whole.',
    shape: 'Exactly two sentences, 30 to 55 words.',
  },
  {
    name: 'streak',
    when: (facts) => facts.streak.days >= 3,
    opening:
      'Open on the run of consecutive days moving the same way at the end of the window, then give the window figures that put the run in proportion.',
    shape: 'One sentence of at most 30 words, then a second of 20 to 40 words.',
  },
  {
    name: 'recent',
    when: (facts) => facts.recent.days >= 2 && Math.abs(facts.recent.change) >= 0.05,
    opening:
      'Open on the last few days and set them against the whole window: how much of the window change those days account for.',
    shape: 'Two sentences, 35 to 60 words.',
  },
  {
    name: 'question',
    opening:
      'Open with a short question about the pair over this window and answer it in the same breath. Do not use a question mark more than once.',
    shape: 'A question of at most 12 words, then one or two sentences, 30 to 55 words in all.',
  },
  {
    name: 'glance',
    opening:
      'Open with the pair and the headline figure on one line, separated by a dash or a colon, as if labelling a table.',
    shape: 'One line under 20 words, then one sentence of 15 to 35 words with the range.',
  },
]

function angleFor(variant: number, facts: WindowFacts, stats: InsightStats): Angle {
  const available = ANGLES.filter((angle) => !angle.when || angle.when(facts, stats))
  const index = Math.abs(Math.trunc(variant)) % available.length
  return available[index] ?? ANGLES[0]
}

export { windowFacts }
export type { WindowFacts }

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
  /** Rotates the angle. Regenerate sends a new one, so the shape changes too. */
  variant?: number
}

export function buildPrompt(input: BriefInput): { system: string; user: string } {
  const { stats } = input
  const facts = windowFacts(input.points, stats)
  const moves = input.points.length - 1
  const angle = angleFor(input.variant ?? 0, facts, stats)

  const system = [
    'You write the readout that sits under a currency chart on a reference-rate website.',
    'The reader is about to convert money and wants to know what this window of rates actually looks like.',
    '',
    `This readout takes the shape called "${angle.name}".`,
    `Opening move: ${angle.opening}`,
    `Length: ${angle.shape}`,
    '',
    'Rules:',
    '1. Use only the figures in BREAKDOWN. Never invent a number, a date, an event, a policy or a fact about a country.',
    `2. Name the pair (for example "${input.base}/${input.target}") in the first sentence, in a way the shape allows.`,
    '3. Quote at least two figures exactly as they appear in BREAKDOWN, and only figures from it. Round nothing that is already rounded.',
    '4. Do not open with the overall percentage change as a stock phrase ("X to Y rose N%", "Y fell N% against X"). The change may appear later in the sentence, folded into another point.',
    '5. Plain English, one paragraph, no lists, no headings, no markdown, no quotes around the whole answer, no emoji.',
    '6. Never forecast, never give a target, never suggest buying, selling, waiting or hedging, and never call anything cheap or expensive.',
    '7. Never mention AI, models, prompts, briefs, data, sources, APIs, providers, websites, or the fact that a readout was written. Never apologise or explain yourself.',
    '8. Do not end every answer the same way. This one ends however the shape above ends.',
    '9. If a sentence would work for any pair with the numbers swapped, it is too generic — cut it.',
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
    '',
    `Write the readout for ${input.base}/${input.target} now, in the "${angle.name}" shape. ${angle.shape}`,
  ]

  return { system, user: lines.join('\n') }
}

/**
 * A second attempt, told exactly what was wrong with the first one — including
 * the answer itself, so the retry can visibly differ from it rather than
 * paraphrasing the same opening.
 */
export function buildRetryPrompt(
  base: string,
  target: string,
  problem: string,
  options: { previous?: string; shape?: string } = {},
): { system: string; user: string } {
  const previous = options.previous?.trim()
  return {
    system: [
      'You previously wrote a readout that was rejected. Rewrite it completely and obey every rule.',
      'Keep the same figures and the same pair, but change the opening words, the sentence order and the ending.',
      previous ? 'The rejected answer is included below. Do not paraphrase it; produce a different readout.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
    user: [
      `The last answer was rejected because ${problem}.`,
      previous ? `Rejected answer: "${previous}"` : '',
      `Write a fresh readout for ${base}/${target}. ${options.shape ?? 'Two sentences, 30 to 60 words.'}`,
      'Quote at least two figures from the brief, name the pair, and do not start with the overall percentage change.',
    ]
      .filter(Boolean)
      .join('\n\n'),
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

/**
 * The opening this brief exists to avoid: the pair, then the window's percentage
 * change, in the first breath. It is true and it is what every model writes when
 * left alone, which is why it is refused.
 */
function opensWithChangeSentence(text: string, base: string, target: string): boolean {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pair = `(?:${escape(base)})?\\s*(?:/|to|against|-)\\s*(?:${escape(target)})?`
  const opener = new RegExp(
    `^(?:the\\s+)?(?:${escape(base)}\\s*(?:to|/|against)\\s*${escape(target)}|${escape(target)}\\s*against\\s*${escape(base)}|${escape(base)}/${escape(target)})` +
      `[^.]{0,30}\\b(?:rose|fell|gained|lost|climbed|slipped|dropped|advanced|retreated|held flat)\\b`,
    'i',
  )
  void pair
  return opener.test(text)
}

/** True when two readouts begin with the same words, i.e. the model reused its opening. */
export function sameOpening(a: string, b: string, words = 6): boolean {
  const head = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, words)
      .join(' ')
  return head(a).length > 0 && head(a) === head(b)
}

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
  if (opensWithChangeSentence(text, context.base, context.target)) {
    return 'it opened with the stock percentage-change sentence instead of the shape it was asked for'
  }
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
