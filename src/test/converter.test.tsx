import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Converter } from '../components/Converter'

vi.mock('../lib/slip-marks', () => ({
  rasteriseMarks: vi.fn(async () => ({})),
}))
import { buildCurrencyList } from '../lib/currencies'
import { CURRENCIES, mockApi } from './fixtures'

const currencies = buildCurrencyList(CURRENCIES)

function renderConverter() {
  return render(
    <Converter initial={{ from: 'USD', to: 'PKR', amount: 100 }} currencies={currencies} />,
  )
}

/** Adds one currency through the picker the slip offers, then closes the list. */
async function addToSlip(
  user: ReturnType<typeof userEvent.setup>,
  slip: HTMLElement,
  code: string,
) {
  await user.click(within(slip).getByRole('button', { name: '+ Add a currency' }))
  const picker = await screen.findByRole('dialog', { name: 'Add a currency to the slip' })
  const search = within(picker).getByLabelText('Search')
  await user.clear(search)
  await user.type(search, code)
  await user.click(await within(picker).findByRole('button', { name: new RegExp(`^${code}`) }))
  await user.click(within(picker).getByRole('button', { name: 'Close currency list' }))
}

describe('Converter', () => {
  beforeEach(() => {
    mockApi()
  })

  it('converts the initial amount and states the rate and date', async () => {
    renderConverter()

    expect(await screen.findByDisplayValue('27,638.23')).toBeInTheDocument()
    expect(screen.getAllByText('1 USD = 276.382 PKR').length).toBeGreaterThan(0)
    expect(screen.getByText(/Reference rate for 23 Nov 2026/)).toBeInTheDocument()
  })

  it('nudges the amount with the steppers and the arrow keys', async () => {
    const user = userEvent.setup()
    render(
      <Converter initial={{ from: 'USD', to: 'PKR', amount: 1 }} currencies={currencies} />,
    )

    const from = await screen.findByLabelText('You convert')
    expect(from).toHaveValue('1.00')

    await user.click(screen.getByRole('button', { name: 'Increase the USD amount' }))
    expect(from).toHaveValue('2.00')

    await user.click(screen.getByRole('button', { name: 'Decrease the USD amount' }))
    expect(from).toHaveValue('1.00')

    from.focus()
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(from).toHaveValue('3.00')

    // The step scales with the figure: 250 moves by tens, and Shift by hundreds.
    await user.clear(from)
    await user.type(from, '250')
    await user.keyboard('{ArrowUp}')
    expect(from).toHaveValue('260.00')
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(from).toHaveValue('360.00')
  })

  it('reports how far the pair moved since this browser last saw it', async () => {
    localStorage.setItem(
      'rn.seen.USD-PKR',
      JSON.stringify({ value: { rate: 250, date: '2026-11-01' }, savedAt: Date.now() - 86400000 }),
    )
    renderConverter()

    expect(await screen.findByText(/\+10\.55% since your last visit/)).toBeInTheDocument()
    localStorage.clear()
  })

  it('prices a metal by the weight unit the user picks', async () => {
    const user = userEvent.setup()
    render(<Converter initial={{ from: 'XAU', to: 'PKR', amount: 1 }} currencies={currencies} />)

    expect(await screen.findByDisplayValue('276.38')).toBeInTheDocument()
    expect(screen.getAllByText('1 oz t XAU = 276.382 PKR').length).toBeGreaterThan(0)

    const group = screen.getByRole('group', { name: 'Weight unit for the amount you convert' })
    await user.click(within(group).getByRole('button', { name: 'tola' }))

    expect(screen.getByDisplayValue('103.64')).toBeInTheDocument()
    expect(screen.getAllByText('1 tola XAU = 103.643 PKR').length).toBeGreaterThan(0)
    expect(screen.getByText(/priced per troy ounce \(31.103 g\)/)).toBeInTheDocument()

    await user.click(within(group).getByRole('button', { name: 'g' }))
    expect(screen.getAllByText('1 g XAU = 8.8859 PKR').length).toBeGreaterThan(0)
  })

  it('exports the slip as a PDF without leaving the browser', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:slip')
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    renderConverter()
    await screen.findByDisplayValue('27,638.23')
    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })
    await user.click(within(slip).getByRole('button', { name: /Export PDF/i }))

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blob = createObjectURL.mock.calls[0][0]
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(800)
    expect(click).toHaveBeenCalledTimes(1)
    const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement
    expect(anchor.download).toMatch(/^ratenova-USD-PKR-\d{4}-\d{2}-\d{2}\.pdf$/)
  })

  it('adds and removes currencies on the slip', async () => {
    const user = userEvent.setup()
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })
    await user.click(within(slip).getByRole('button', { name: '+ Add a currency' }))
    const picker = await screen.findByRole('dialog', { name: 'Add a currency to the slip' })
    await user.type(within(picker).getByLabelText('Search'), 'EUR')
    await user.click(await within(picker).findByRole('button', { name: /EUR/ }))

    const chip = await screen.findByRole('button', { name: 'Remove EUR from the slip' })
    expect(chip).toBeInTheDocument()
    expect(screen.getByText(/EUR · Euro/)).toBeInTheDocument()
    expect(screen.getAllByText(/1 USD = 0\.909029 EUR/).length).toBeGreaterThan(0)

    await user.click(chip)
    expect(screen.queryByRole('button', { name: 'Remove EUR from the slip' })).not.toBeInTheDocument()
  })

  it('leaves a currency already in the pair off the slip', async () => {
    const user = userEvent.setup()
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })

    // USD is the pair's own base, so the picker must not add a second row for it.
    await addToSlip(user, slip, 'USD')
    expect(within(slip).queryByRole('button', { name: 'Remove USD from the slip' })).not.toBeInTheDocument()

    await addToSlip(user, slip, 'EUR')
    expect(within(slip).getByRole('button', { name: 'Remove EUR from the slip' })).toBeInTheDocument()
  })

  it('holds six extra currencies and no more', async () => {
    const user = userEvent.setup()
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })

    for (const code of ['EUR', 'GBP', 'INR', 'AED', 'SAR', 'JPY']) {
      await addToSlip(user, slip, code)
    }

    expect(within(slip).queryByRole('button', { name: '+ Add a currency' })).not.toBeInTheDocument()
    expect(within(slip).getByText(/6 is the most a slip holds/)).toBeInTheDocument()
    expect(slip.querySelectorAll('.slip-preview-extra')).toHaveLength(6)
  })

  it('offers a printable slip of the conversion', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)
    renderConverter()

    await screen.findByDisplayValue('27,638.23')
    const printed = document.querySelector('.print-slip')
    expect(printed).not.toBeNull()
    expect(printed).toHaveTextContent('Reference conversion')

    await user.click(screen.getByRole('button', { name: /Print slip/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Slip preview' })
    await user.click(within(dialog).getByRole('button', { name: /^Print$/i }))
    expect(print).toHaveBeenCalled()
    vi.unstubAllGlobals()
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
