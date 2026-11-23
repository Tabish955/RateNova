import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { PairChart } from '../components/PairChart'
import { mockApi } from './fixtures'

describe('PairChart', () => {
  beforeEach(() => {
    mockApi()
  })

  it('draws the pair after loading the daily files', async () => {
    render(<PairChart from="USD" to="PKR" />)

    expect(await screen.findByRole('heading', { name: 'USD to PKR' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /USD to PKR moved/i })).toBeInTheDocument()
    expect(screen.getByText(/Each point is a published daily rate/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '7D' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: '30D' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('reports an honest failure when history cannot be read', async () => {
    mockApi({ failRates: true })
    render(<PairChart from="USD" to="GBP" />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/Not enough published history|History could not be loaded/i)
    expect(screen.getByRole('button', { name: /Try again/i })).toBeInTheDocument()
  })
})
