/**
 * The arithmetic behind the readout.
 *
 * Pure functions shared by the browser and the insights endpoint: whatever a
 * language model adds, these numbers are the ones on screen, and they come from
 * the daily rates rather than from the model.
 */

export type SeriesPoint = { date: string; rate: number }

export type InsightStats = {
  window: number
  first: SeriesPoint
  last: SeriesPoint
  change: number
  high: number
  low: number
  mean: number
  /** Standard deviation of the day-to-day percentage moves, in percent. */
  dailyMove: number
}

function usable(points: SeriesPoint[]): SeriesPoint[] {
  return points.filter(
    (point) =>
      point &&
      typeof point.date === 'string' &&
      Number.isFinite(point.rate) &&
      point.rate > 0,
  )
}

export function insightStats(points: SeriesPoint[]): InsightStats | null {
  const clean = usable(points)
  if (clean.length < 2) return null

  const rates = clean.map((point) => point.rate)
  const mean = rates.reduce((sum, rate) => sum + rate, 0) / rates.length
  const moves: number[] = []
  for (let index = 1; index < rates.length; index += 1) {
    if (rates[index - 1] !== 0) moves.push(((rates[index] - rates[index - 1]) / rates[index - 1]) * 100)
  }
  const moveMean = moves.length > 0 ? moves.reduce((sum, move) => sum + move, 0) / moves.length : 0
  const variance =
    moves.length > 0 ? moves.reduce((sum, move) => sum + (move - moveMean) ** 2, 0) / moves.length : 0

  const first = clean[0]
  const last = clean[clean.length - 1]

  return {
    window: clean.length,
    first,
    last,
    change: first.rate === 0 ? 0 : ((last.rate - first.rate) / first.rate) * 100,
    high: Math.max(...rates),
    low: Math.min(...rates),
    mean,
    dailyMove: Math.sqrt(variance),
  }
}

export function describeDirection(change: number): 'rose' | 'fell' | 'held flat' {
  if (change > 0.05) return 'rose'
  if (change < -0.05) return 'fell'
  return 'held flat'
}

/** Where the latest rate sits, and a few other shapes of the same window. */
export type WindowFacts = {
  /** 0 at the low, 1 at the high. */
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
}

const QUIET_DAY = 0.02

function pctOf(from: number, to: number): number {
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
    const move = pctOf(points[index - 1].rate, points[index].rate)
    if (move > QUIET_DAY) upDays += 1
    if (move < -QUIET_DAY) downDays += 1
    if (!biggestMove || Math.abs(move) > Math.abs(biggestMove.percent)) {
      biggestMove = { date: points[index].date, percent: move }
    }
  }

  let days = 0
  let direction: 'up' | 'down' = 'up'
  for (let index = points.length - 1; index > 0; index -= 1) {
    const move = pctOf(points[index - 1].rate, points[index].rate)
    const step = move > QUIET_DAY ? 'up' : move < -QUIET_DAY ? 'down' : null
    if (step === null) break
    if (days === 0) direction = step
    if (step !== direction) break
    days += 1
  }

  const recentDays = Math.min(5, points.length - 1)
  const recent = {
    days: recentDays,
    change: pctOf(points[points.length - 1 - recentDays].rate, stats.last.rate),
  }

  return { rangePosition, aboveMean, biggestMove, streak: { direction, days }, upDays, downDays, recent }
}

type Readout = {
  stats: InsightStats
  facts: WindowFacts
  from: string
  to: string
  pair: string
  rate: (value: number) => string
  points: SeriesPoint[]
}

const signed = (value: number): string => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`

/** The closing rate against the low and the high, in words. */
function placeInRange(facts: WindowFacts): string {
  if (facts.rangePosition >= 0.8) return 'near the top of the range'
  if (facts.rangePosition <= 0.2) return 'near the bottom of the range'
  return 'around the middle of the range'
}

/**
 * Readouts written from the arithmetic alone.
 *
 * They deliberately do not share one shape: the console readout that opens with
 * "X to Y fell N%" is true but reads like a template, and a panel that says the
 * same sentence every time stops being read at all. Each version below leads with
 * a different feature of the same window — range, average, path, streak, sharpest
 * day, a plain figure line — so asking again is worth doing. Every clause is a
 * number from the points; nothing here is inferred or forecast.
 */
const READOUTS: Array<(context: Readout) => string | null> = [
  // 0. The plain account: change, span, average.
  ({ stats: s, from, to, rate }) =>
    `${from} to ${to} ${describeDirection(s.change)} ${Math.abs(s.change).toFixed(2)}% over ${s.window} days, ` +
    `from ${rate(s.first.rate)} on ${s.first.date} to ${rate(s.last.rate)} on ${s.last.date}. ` +
    `Daily moves averaged ${s.dailyMove.toFixed(2)}% and the pair stayed between ${rate(s.low)} and ${rate(s.high)}. ` +
    'This is arithmetic on the window; it is not a forecast and not a quote.',

  // 1. Where today sits, then the range it sits in.
  ({ stats: s, facts, pair, rate }) =>
    `${pair} closed at ${rate(s.last.rate)} on ${s.last.date}, ${placeInRange(facts)} for the window: ` +
    `the low was ${rate(s.low)}, the high ${rate(s.high)}. ` +
    `It is ${Math.abs(facts.aboveMean).toFixed(2)}% ${facts.aboveMean >= 0 ? 'above' : 'below'} the window average of ${rate(s.mean)}, ` +
    `with day-to-day moves averaging ${s.dailyMove.toFixed(2)}%. Measured from the daily rates, not a forecast.`,

  // 2. Anchored on the average rather than the opening rate.
  ({ stats: s, pair, rate }) =>
    `Across ${s.window} days ${pair} averaged ${rate(s.mean)} and closed at ${rate(s.last.rate)}, ` +
    `${signed(s.change)} from ${rate(s.first.rate)} on ${s.first.date}. ` +
    `Nothing in the window left ${rate(s.low)} to ${rate(s.high)}, and the average daily move was ${s.dailyMove.toFixed(2)}%.` +
    ' Reference figures for today, not a forecast.',

  // 3. The shape of the path: travel against net change.
  ({ stats: s, pair, rate }) => {
    const travel = s.dailyMove * Math.max(1, s.window - 1)
    if (Math.abs(s.change) < 0.15 || travel < Math.abs(s.change) * 1.6) return null
    return (
      `${pair} covered ground and gave some back: ${signed(s.change)} in net terms over ${s.window} days, ` +
      `while day-to-day moves averaged ${s.dailyMove.toFixed(2)}%. ` +
      `It opened at ${rate(s.first.rate)}, touched ${rate(s.high)} and ${rate(s.low)}, and sits at ${rate(s.last.rate)}.` +
      ' Not a forecast.'
    )
  },

  // 4. The sharpest day, when the points allow it.
  ({ stats: s, facts, pair, rate }) => {
    const move = facts.biggestMove
    if (!move || Math.abs(move.percent) < 0.05) return null
    return (
      `The largest single-day move in this window came on ${move.date}, ${signed(move.percent)}. ` +
      `Around it ${pair} averaged ${s.dailyMove.toFixed(2)}% a day and finished ${signed(s.change)} across ${s.window} days, ` +
      `at ${rate(s.last.rate)} against an opening ${rate(s.first.rate)}. Reference only.`
    )
  },

  // 5. A run of days, which the numbers do not otherwise mention.
  ({ stats: s, facts, rate }) => {
    if (facts.streak.days < 3) return null
    const word = facts.streak.direction === 'up' ? 'higher' : 'lower'
    return (
      `${facts.streak.days} days in a row closing ${word}, ending at ${rate(s.last.rate)} on ${s.last.date}. ` +
      `Taken together the ${s.window} days are ${signed(s.change)} from ${rate(s.first.rate)}, between ${rate(s.low)} and ${rate(s.high)}, ` +
      `with an average daily move of ${s.dailyMove.toFixed(2)}%. Not a forecast.`
    )
  },

  // 6. The last few days, set against the whole window.
  ({ stats: s, facts, pair, rate }) => {
    if (facts.recent.days < 2 || Math.abs(facts.recent.change) < 0.05) return null
    return (
      `The last ${facts.recent.days} days account for ${signed(facts.recent.change)} of a ${signed(s.change)} window in ${pair}. ` +
      `It closed at ${rate(s.last.rate)} on ${s.last.date}, out of a ${rate(s.low)} to ${rate(s.high)} range, ` +
      `after daily moves that averaged ${s.dailyMove.toFixed(2)}%. Reference figures, not a forecast.`
    )
  },

  // 7. A question, answered with the same figures.
  ({ stats: s, pair, rate }) =>
    `What did ${s.window} days do to ${pair}? It went from ${rate(s.first.rate)} on ${s.first.date} to ` +
    `${rate(s.last.rate)} on ${s.last.date}, ${signed(s.change)}, inside a ${rate(s.low)} to ${rate(s.high)} range. ` +
    `Average daily move: ${s.dailyMove.toFixed(2)}%. A reference figure, not a forecast.`,

  // 8. A line built for reading at a glance, still plain text.
  ({ stats: s, pair, rate }) =>
    `${pair} · ${s.window} days · ${signed(s.change)}. ` +
    `${rate(s.first.rate)} (${s.first.date}) → ${rate(s.last.rate)} (${s.last.date}); ` +
    `range ${rate(s.low)}–${rate(s.high)}. Reference only — not a forecast, not a quote.`,
]

/**
 * A plain readout with no model involved: every clause is a number from the window.
 *
 * `variant` picks which shape is written; it cycles, so asking twice rarely gives
 * the same sentence. Variants that the data cannot support — no streak, no sharp
 * day — are skipped rather than fudged.
 */
export function localInsight(
  stats: InsightStats,
  from: string,
  to: string,
  rateLabel: (value: number) => string,
  options: { variant?: number; points?: SeriesPoint[] } = {},
): string {
  const points = options.points ?? [
    { date: stats.first.date, rate: stats.first.rate },
    { date: stats.last.date, rate: stats.last.rate },
  ]
  const context: Readout = {
    stats,
    facts: windowFacts(points, stats),
    from,
    to,
    pair: `${from}/${to}`,
    rate: rateLabel,
    points,
  }

  const written = READOUTS.map((write) => write(context)).filter((text): text is string => Boolean(text))
  if (written.length === 0) return READOUTS[0](context) as string
  const index = Math.abs(Math.trunc(options.variant ?? 0)) % written.length
  return written[index]
}
