import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { PairChart } from '../components/PairChart'
import { mockApi } from './fixtures'

describe('PairChart', () => {
  beforeEach(() => {
    mockApi()
  })

  it('draws the pair after loading the daily points', async () => {
    render(<PairChart from="USD" to="PKR" />)

    expect(await screen.findByRole('heading', { name: 'USD to PKR' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /USD to PKR moved/i })).toBeInTheDocument()
    expect(screen.getByText(/Each point is one day's reference rate/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '7D' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: '30D' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('walks the days with the keyboard, and says each one out loud', async () => {
    render(<PairChart from="USD" to="PKR" />)
    const plot = await screen.findByRole('img', { name: /USD to PKR moved/i })
    const spoken = () => document.querySelector('.chart-plot .visually-hidden')?.textContent?.trim() ?? ''

    // Focus alone puts the ruler on the latest day, rather than leaving the reader
    // with nothing to arrow away from.
    act(() => plot.focus())
    expect(plot).toHaveFocus()
    expect(spoken()).toMatch(/on \d{1,2} \w{3}/i)
    const latest = spoken()

    await userEvent.keyboard('{ArrowLeft}')
    expect(spoken()).not.toBe(latest)

    await userEvent.keyboard('{Home}')
    const first = spoken()
    await userEvent.keyboard('{ArrowRight}')
    expect(spoken()).not.toBe(first)

    await userEvent.keyboard('{Escape}')
    expect(spoken()).toBe('')
  })

  it('reports an honest failure when history cannot be read', async () => {
    mockApi({ failRates: true })
    render(<PairChart from="USD" to="GBP" />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/Not enough daily history|History could not be loaded/i)
    expect(screen.getByRole('button', { name: /Try again/i })).toBeInTheDocument()
  })
})
