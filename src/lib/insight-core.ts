/**
 * The arithmetic behind the readout.
 *
 * Pure functions shared by the browser and the insights endpoint: whatever a
 * language model adds, these numbers are the ones on screen, and they come from
 * the published daily file rather than from the model.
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

/** A plain readout with no model involved: every clause is a number from the file. */
export function localInsight(stats: InsightStats, from: string, to: string, rateLabel: (value: number) => string): string {
  const direction = describeDirection(stats.change)
  const magnitude = Math.abs(stats.change).toFixed(2)
  const movement = direction === 'held flat' ? `held flat over ${stats.window} published days` : `${direction} ${magnitude}% over ${stats.window} published days`

  return (
    `${from} to ${to} ${movement}, from ${rateLabel(stats.first.rate)} on ${stats.first.date} ` +
    `to ${rateLabel(stats.last.rate)} on ${stats.last.date}. Daily moves averaged ${stats.dailyMove.toFixed(2)}% ` +
    `and the pair stayed between ${rateLabel(stats.low)} and ${rateLabel(stats.high)}. ` +
    'This reads the published file; it is not a forecast and not a quote.'
  )
}
