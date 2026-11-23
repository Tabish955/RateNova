import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { RateTable } from '../components/RateTable'
import { buildCurrencyList } from '../lib/currencies'
import { CURRENCIES, USD_TABLE } from './fixtures'
import type { RatesSnapshot } from '../lib/store'

const currencies = buildCurrencyList(CURRENCIES)

const snapshot: RatesSnapshot = {
  base: 'usd',
  date: '2026-11-23',
  rates: USD_TABLE,
  fetchedAt: Date.now(),
}

function renderTable(onToggleWatch = vi.fn()) {
  return render(
    <MemoryRouter>
      <RateTable
        base="USD"
        snapshot={snapshot}
        status="ready"
        currencies={currencies}
       
        watchlist={['EUR']}
        onToggleWatch={onToggleWatch}
        limit={8}
        showTools
      />
    </MemoryRouter>,
  )
}

describe('RateTable', () => {
  it('lists codes with their names and rates', () => {
    renderTable()

    const row = screen.getByRole('row', { name: /PKR/ })
    expect(within(row).getByText('Pakistani Rupee')).toBeInTheDocument()
    expect(within(row).getByText('276.382')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: /PKR/ })).toHaveAttribute('href', '/convert/usd-to-pkr')
  })

  it('filters by code or name and reports an empty result', async () => {
    const user = userEvent.setup()
    renderTable()

    const search = screen.getByLabelText('Search')
    await user.type(search, 'rupee')

    expect(screen.getByRole('row', { name: /PKR/ })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /INR/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /EUR/ })).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'zzzz')
    expect(screen.getByText(/No code matches "zzzz"/)).toBeInTheDocument()
  })

  it('sorts by rate when the column control is used', async () => {
    const user = userEvent.setup()
    renderTable()

    await user.click(screen.getByRole('button', { name: /1 USD equals/i }))

    const rows = screen.getAllByRole('row')
    expect(within(rows[1]).getByText('BTC')).toBeInTheDocument()
  })

  it('toggles a pin', async () => {
    const user = userEvent.setup()
    const onToggleWatch = vi.fn()
    renderTable(onToggleWatch)

    await user.click(screen.getByRole('button', { name: 'Unpin EUR' }))
    expect(onToggleWatch).toHaveBeenCalledWith('EUR')

    await user.click(screen.getByRole('button', { name: 'Pin GBP' }))
    expect(onToggleWatch).toHaveBeenCalledWith('GBP')
  })

  it('downloads a CSV without leaving the page', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:rates')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    renderTable()
    await user.click(screen.getByRole('button', { name: /Download CSV/i }))

    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(anchorClick).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:rates')
  })
})
