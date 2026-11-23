import { describe, expect, it } from 'vitest'
import { insightStats } from '../lib/insight-core'
import { buildPrompt, buildRetryPrompt, cleanInsight, insightProblem, windowFacts } from '../lib/insight-prompt'

const RISING = [
  { date: '2026-11-16', rate: 274.9 },
  { date: '2026-11-17', rate: 275.2 },
  { date: '2026-11-18', rate: 275.1 },
  { date: '2026-11-19', rate: 276.0 },
  { date: '2026-11-20', rate: 277.1 },
  { date: '2026-11-21', rate: 276.9 },
  { date: '2026-11-22', rate: 277.3 },
  { date: '2026-11-23', rate: 278.4 },
]

const FLAT = [
  { date: '2026-11-20', rate: 100 },
  { date: '2026-11-21', rate: 100.01 },
  { date: '2026-11-22', rate: 99.99 },
  { date: '2026-11-23', rate: 100.0 },
]

const GOOD =
  'At 278.4, USD/PKR sits 94% of the way up a window whose low was 274.9 and whose high was 277.1. ' +
  'A conversion made today lands close to the highest rate of the past week.'

describe('window facts', () => {
  it('places the latest rate inside its range', () => {
    const stats = insightStats(RISING)!
    const facts = windowFacts(RISING, stats)
    expect(facts.rangePosition).toBeCloseTo(1, 6)
    expect(facts.streak.direction).toBe('up')
    expect(facts.streak.days).toBeGreaterThanOrEqual(1)
    expect(facts.biggestMove?.date).toBe('2026-11-20')
    expect(facts.upDays).toBeGreaterThan(0)
  })

  it('notices a flat window instead of inventing movement', () => {
    const stats = insightStats(FLAT)!
    const facts = windowFacts(FLAT, stats)
    expect(Math.abs(stats.change)).toBeLessThan(0.15)
    expect(stats.dailyMove).toBeLessThan(0.15)
    expect(Math.abs(facts.recent.change)).toBeLessThan(0.05)
  })

  it('counts up and down days', () => {
    const stats = insightStats(RISING)!
    const facts = windowFacts(RISING, stats)
    expect(facts.upDays).toBeGreaterThan(facts.downDays)
    expect(facts.upDays + facts.downDays).toBeLessThanOrEqual(RISING.length - 1)
  })
})

describe('the brief', () => {
  it('carries the pair, the dates and every figure the panel prints', () => {
    const stats = insightStats(RISING)!
    const { system, user } = buildPrompt({ base: 'USD', target: 'PKR', range: 'Last 7 days', points: RISING, stats })

    expect(user).toContain('Pair: USD/PKR')
    expect(user).toContain('2026-11-16')
    expect(user).toContain('2026-11-23')
    expect(user).toContain('274.9')
    expect(user).toContain('278.4')
    expect(user).toContain('Change across the window: +1.27%')
    expect(user).toContain('Opening rate:')
    expect(user).toContain('Latest sits')
    expect(system).toContain('at least two figures')
    expect(system).toContain('Do not open with the overall percentage change')
  })

  it('asks for a different shape every time the variant moves', () => {
    const stats = insightStats(RISING)!
    const shapes = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (variant) =>
        buildPrompt({ base: 'USD', target: 'PKR', range: '7D', points: RISING, stats, variant }).system,
    )

    expect(new Set(shapes).size).toBeGreaterThan(4)
    expect(shapes[0]).not.toBe(shapes[1])
    expect(shapes.join(' ')).toContain('shape called')
  })

  it('only offers an angle the window can support', () => {
    const stats = insightStats(FLAT)!
    const prompts = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (variant) => buildPrompt({ base: 'USD', target: 'PKR', range: '7D', points: FLAT, stats, variant }).user,
    )
    // A flat window has no run of days and no recent change worth a whole readout.
    expect(prompts.join(' ')).not.toContain('"streak"')
    expect(prompts.join(' ')).not.toContain('"recent"')
  })

  it('forbids the boilerplate a readout must never contain', () => {
    const stats = insightStats(RISING)!
    const { system } = buildPrompt({ base: 'USD', target: 'PKR', range: '7D', points: RISING, stats })
    expect(system).toContain('Never forecast')
    expect(system).toContain('Never mention AI')
  })

  it('asks a second time with the reason it was rejected', () => {
    const retry = buildRetryPrompt('USD', 'PKR', 'it never named the pair')
    expect(retry.user).toContain('it never named the pair')
    expect(retry.user).toContain('USD/PKR')
  })
})

describe('the gate on the model answer', () => {
  const context = { base: 'USD', target: 'PKR' }

  it('accepts a readout that names the pair and quotes the figures', () => {
    expect(insightProblem(GOOD, context)).toBeNull()
  })

  it('accepts the pair written as a name', () => {
    const text =
      'The Pakistani rupee slipped against the dollar, moving from 274.9 to 278.4 across the window. ' +
      'Converting today lands near the top of that range.'
    expect(insightProblem(text, { base: 'USD', target: 'PKR', targetName: 'Pakistani Rupee' })).toBeNull()
  })

  it('rejects the stock change sentence as an opener', () => {
    const text =
      'USD/PKR climbed 1.27% over the window to 278.4, finishing 94% of the way up a range that ran from 274.9 to 277.1. ' +
      'A conversion made today lands close to the highest rate of the past week.'
    expect(insightProblem(text, context)).toContain('stock percentage-change sentence')
  })

  it('rejects an answer about something else', () => {
    const text =
      'The weather in Karachi was warm this week, and markets everywhere continued to watch the news closely.'
    expect(insightProblem(text, context)).toContain('never named the pair')
  })

  it('rejects an answer with no figures in it', () => {
    const text =
      'USD/PKR moved up over the window and ended higher than it started, which is worth noting if you convert soon.'
    expect(insightProblem(text, context)).toContain('fewer than two figures')
  })

  it('rejects a refusal or a mention of the machinery', () => {
    expect(insightProblem('As an AI language model I cannot provide financial advice about USD/PKR at 278.4.', context)).toContain(
      'must not mention',
    )
    expect(insightProblem('Groq says USD/PKR closed at 278.4 and opened at 274.9.', context)).toContain('must not mention')
  })

  it('rejects markdown and lists', () => {
    expect(insightProblem('- USD/PKR rose to 278.4\n- It began at 274.9', context)).toContain('markdown')
  })

  it('strips fences, labels and wrapping quotes before the check', () => {
    const cleaned = cleanInsight('```\nInsight: "The pair rose 1.27%."\n```')
    expect(cleaned).toBe('The pair rose 1.27%.')
  })
})
