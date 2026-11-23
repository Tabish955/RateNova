import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InsightPanel } from '../components/InsightPanel'
import { insightStats, localInsight } from '../lib/insight-core'

const POINTS = [
  { date: '2026-10-24', rate: 309.963 },
  { date: '2026-11-10', rate: 308.5 },
  { date: '2026-11-17', rate: 311.422 },
  { date: '2026-11-23', rate: 304.041 },
]

const stats = insightStats(POINTS)!

function reply(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ text, source: 'ai' }),
  } as unknown as Response
}

describe('AI insight panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('writes a different shape every time it is asked again', () => {
    const written = new Set<string>()
    for (let variant = 0; variant < 9; variant += 1) {
      written.add(localInsight(stats, 'USD', 'PKR', (value) => value.toFixed(3), { variant, points: POINTS }))
    }
    // Range, average, path, sharpest day, recent days, a question, a figure line.
    expect(written.size).toBeGreaterThanOrEqual(5)
    for (const text of written) {
      expect(text).toContain('USD')
      expect(text).toMatch(/\d/)
    }
  })

  it('asks again on Regenerate, with a new shape and no cache', async () => {
    const user = userEvent.setup()
    const answers = ['The range held from 303.129 to 311.422 across the window.', 'A different sentence about 304.041.']
    const fetchMock = vi.fn(async () => reply(answers.shift() ?? answers[0]))
    vi.stubGlobal('fetch', fetchMock)

    render(<InsightPanel from="USD" to="PKR" range="30D" points={POINTS} />)
    expect(await screen.findByText(/The range held from/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Regenerate the AI insight/i }))

    expect(await screen.findByText(/A different sentence/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const firstBody = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    const secondBody = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)
    expect(firstBody.fresh).toBe(false)
    expect(secondBody.fresh).toBe(true)
    expect(secondBody.variant).not.toBe(firstBody.variant)
  })

  it('copies the readout with its pair and date', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async (_text: string) => undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', vi.fn(async () => reply('Rate stayed inside 303.129 to 311.422 for the window.')))

    render(<InsightPanel from="USD" to="PKR" range="30D" points={POINTS} />)
    await screen.findByText(/Rate stayed inside/)

    await user.click(screen.getByRole('button', { name: /Copy this AI insight/i }))

    expect(writeText).toHaveBeenCalledTimes(1)
    const copied = writeText.mock.calls[0][0]
    expect(copied).toContain('Rate stayed inside')
    expect(copied).toContain('USD 🇺🇸 → PKR 🇵🇰')
    expect(copied).toContain('23 Nov 2026')
    expect(await screen.findByText('Copied')).toBeInTheDocument()
  })

  it('still changes when the endpoint cannot answer', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline')
    }))

    render(<InsightPanel from="USD" to="PKR" range="30D" points={POINTS} />)
    const first = await screen.findByText(/USD/)
    const before = first.textContent

    await user.click(screen.getByRole('button', { name: /Regenerate the AI insight/i }))
    await vi.waitFor(async () => {
      const now = document.querySelector('.readout-text')?.textContent
      expect(now).not.toBe(before)
    })
  })
})
