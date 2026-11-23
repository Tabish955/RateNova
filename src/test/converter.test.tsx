import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { Converter } from '../components/Converter'
import { buildCurrencyList } from '../lib/currencies'
import { CURRENCIES, mockApi } from './fixtures'

const currencies = buildCurrencyList(CURRENCIES)

function renderConverter() {
  return render(
    <Converter initial={{ from: 'USD', to: 'PKR', amount: 100 }} currencies={currencies} />,
  )
}

describe('Converter', () => {
  beforeEach(() => {
    mockApi()
  })

  it('converts the initial amount and states the rate and date', async () => {
    renderConverter()

    expect(await screen.findByDisplayValue('27,638.23')).toBeInTheDocument()
    expect(screen.getByText('1 USD = 276.382 PKR')).toBeInTheDocument()
    expect(screen.getByText(/Reference rate for 23 Nov 2026/)).toBeInTheDocument()
  })

  it('recalculates when the amount changes', async () => {
    const user = userEvent.setup()
    renderConverter()

    const from = await screen.findByLabelText('You convert')
    await user.clear(from)
    await user.type(from, '200')

    expect(screen.getByDisplayValue('55,276.46')).toBeInTheDocument()
  })

  it('converts backwards when the receive field is edited', async () => {
    const user = userEvent.setup()
    renderConverter()

    const to = await screen.findByLabelText('You receive')
    await user.clear(to)
    await user.type(to, '27638.23')

    expect(screen.getByDisplayValue('100.00')).toBeInTheDocument()
  })

  it('swaps the pair and carries the amount across', async () => {
    const user = userEvent.setup()
    renderConverter()

    await screen.findByDisplayValue('27,638.23')
    await user.click(screen.getByRole('button', { name: /Swap USD and PKR/i }))

    expect(await screen.findByDisplayValue('27,638.23')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Change the currency you convert from/i })).toHaveTextContent('PKR')
  })

  it('changes currency through the picker and recalculates', async () => {
    const user = userEvent.setup()
    renderConverter()

    await screen.findByDisplayValue('27,638.23')
    await user.click(screen.getByRole('button', { name: /Change the currency you convert from/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Currency you convert from' })).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Search'), 'eur')
    await user.click(within(dialog).getByRole('button', { name: /EUR Euro/ }))

    expect(screen.getByDisplayValue('30,402.00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Change the currency you convert from/i })).toHaveTextContent('EUR')
  })

  it('shows an error state and recovers on retry', async () => {
    const user = userEvent.setup()
    mockApi({ failRates: true })
    renderConverter()

    expect(await screen.findByText(/Rates could not be read/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copy result/i })).toBeDisabled()

    mockApi()
    await user.click(screen.getByRole('button', { name: /Try again/i }))

    expect(await screen.findByDisplayValue('27,638.23')).toBeInTheDocument()
  })
})
