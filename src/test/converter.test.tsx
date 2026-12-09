import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Converter } from '../components/Converter'

vi.mock('../lib/slip-marks', () => ({
  rasteriseMarks: vi.fn(async () => ({})),
}))
import { buildCurrencyList } from '../lib/currencies'
import { resetClock } from '../lib/clock'
import { CURRENCIES, TEST_NOW, TEST_TODAY, USD_TABLE, mockApi } from './fixtures'

const currencies = buildCurrencyList(CURRENCIES)

function renderConverter() {
  return render(
    <Converter initial={{ from: 'USD', to: 'PKR', amount: 100 }} currencies={currencies} />,
  )
}

/** Walks the two step picker the slip offers: base currency, then quote. */
async function addPair(
  user: ReturnType<typeof userEvent.setup>,
  slip: HTMLElement,
  base: string,
  quote: string,
) {
  await user.click(within(slip).getByRole('button', { name: '+ Add a pair' }))

  const first = await screen.findByRole('dialog', { name: 'Add a pair: first currency' })
  const baseSearch = within(first).getByLabelText('Search')
  await user.clear(baseSearch)
  await user.type(baseSearch, base)
  await user.click(await within(first).findByRole('button', { name: new RegExp(`^${base}`) }))

  const second = await screen.findByRole('dialog', { name: 'Add a pair: second currency' })
  const quoteSearch = within(second).getByLabelText('Search')
  await user.clear(quoteSearch)
  await user.type(quoteSearch, quote)
  await user.click(await within(second).findByRole('button', { name: new RegExp(`^${quote}`) }))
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

  it('uses the newer mirror when the two disagree', async () => {
    // The reported bug in the shape it was reported: one mirror is a day behind.
    resetClock()
    const stale = { date: '2026-11-23', usd: USD_TABLE }
    const fresh = { date: '2026-11-24', usd: { ...USD_TABLE, pkr: 277.039652 } }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/api/clock')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ now: '2026-11-24T12:00:00.000Z', date: '2026-11-24' }),
          } as unknown as Response
        }
        const body = url.includes('jsdelivr') ? stale : fresh
        return { ok: true, status: 200, json: async () => body } as unknown as Response
      }),
    )

    renderConverter()
    // 100 USD at 277.039652, the newer file, not the 276.382 the stale one carries.
    expect(await screen.findByDisplayValue('27,703.97')).toBeInTheDocument()
    expect(screen.getByText(/Reference rate for 24 Nov 2026/)).toBeInTheDocument()
    expect(screen.queryByText(/newest published day/)).not.toBeInTheDocument()
  })

  it('says so when the newest published rate is not today', async () => {
    // Fresh clock state, and a server that is a day ahead of the file on offer.
    resetClock()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes('/api/clock')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ now: '2026-11-24T12:00:00.000Z', date: '2026-11-24' }),
          } as unknown as Response
        }
        // The server is on the 24th; the newest file on offer is dated the 23rd.
        return {
          ok: true,
          status: 200,
          json: async () => ({ date: '2026-11-23', usd: USD_TABLE }),
        } as unknown as Response
      }),
    )

    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    expect(
      await screen.findByText(/Reference rate for 23 Nov 2026 · newest published day; today is 2[345] Nov/),
    ).toBeInTheDocument()
    // The numbers are still the file's own, untouched.
    expect(await screen.findByDisplayValue('27,638.23')).toBeInTheDocument()
  })

  it('says nothing extra when the rate is today’s', async () => {
    renderConverter()
    await screen.findByDisplayValue('27,638.23')
    expect(screen.queryByText(/newest published day/)).not.toBeInTheDocument()
    // The page still shows that it went and looked.
    expect(screen.getByText('checked just now')).toBeInTheDocument()
  })

  it('offers the raw check, and names the mirror that answered', async () => {
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    const link = screen.getByRole('link', { name: /check the raw rate/ })
    expect(link).toHaveAttribute('href', '/api/rates?base=USD&target=PKR')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByText('via jsDelivr')).toBeInTheDocument()
  })

  it('moves to a newly published day without a reload', async () => {
    // Yesterday's file is on screen; the watch answers the moment today's exists.
    let publishNewDay: ((response: Response) => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.includes('/api/clock')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ now: new Date(TEST_NOW).toISOString(), date: TEST_TODAY }),
          } as unknown as Response
        }
        if (url.startsWith('/api/rates')) {
          return { ok: false, status: 404, json: async () => ({}) } as unknown as Response
        }
        if (url.startsWith('/api/watch')) {
          return new Promise<Response>((resolve, reject) => {
            publishNewDay = resolve
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          })
        }
        // Every mirror still has yesterday's file.
        return {
          ok: true,
          status: 200,
          json: async () => ({ date: '2026-11-22', usd: { ...USD_TABLE, pkr: 270 } }),
        } as unknown as Response
      }),
    )

    renderConverter()

    // Generous timeouts on purpose: this test waits for a clock tick and a watch reply,
    // and a parallel run on a loaded machine can take longer than the one second default.
    expect(await screen.findByDisplayValue('27,000.00', {}, { timeout: 4_000 })).toBeInTheDocument()
    expect(await screen.findByText(/newest published day; today is 23 Nov/)).toBeInTheDocument()
    // Being behind is not left as a fact: the desk says when the missing file is due.
    // The line arrives with the clock, a tick after the figure, and the desk re-renders
    // as the watch talks to it — so it is re-queried rather than held by reference.
    await waitFor(
      () => {
        expect(screen.getByText(/The 23 Nov file/)).toBeInTheDocument()
        expect(screen.getByText(/your time/)).toBeInTheDocument()
      },
      { timeout: 4_000 },
    )

    // Keep the watch open until the stale state has been observed; only then
    // simulate publication of today's file. This avoids a timing race where a
    // fast mock advances the UI before the assertions inspect yesterday's state.
    await waitFor(() => expect(publishNewDay).toBeTypeOf('function'))
    publishNewDay?.({
      ok: true,
      status: 200,
      json: async () => ({
        changed: true,
        base: 'usd',
        date: TEST_TODAY,
        rates: USD_TABLE,
        source: 'probe',
      }),
    } as unknown as Response)

    // The new day arrives over the watch, and the desk follows it in place.
    expect(await screen.findByDisplayValue('27,638.23', {}, { timeout: 4_000 })).toBeInTheDocument()
    expect(screen.getByText(/Reference rate for 23 Nov 2026/)).toBeInTheDocument()
    expect(screen.queryByText(/newest published day/)).not.toBeInTheDocument()
    // Once the file is here there is nothing to wait for, so the line goes.
    expect(screen.queryByText(/The 23 Nov file/)).not.toBeInTheDocument()
    expect(screen.getByText('checked just now')).toBeInTheDocument()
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
    expect(anchor.download).toMatch(/^RateNova-USD-PKR-\d{4}-\d{2}-\d{2}\.pdf$/)
  })

  it('adds a separate pair, converted from its own base', async () => {
    const user = userEvent.setup()
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })
    await addPair(user, slip, 'EUR', 'GBP')

    const row = within(slip).getByText('EUR to GBP').closest('li') as HTMLElement
    expect(row).toHaveTextContent('1 EUR = 0.837915 GBP')
    expect(row).toHaveTextContent('83.79 GBP')
    expect(row).toHaveTextContent('from 100.00 EUR')
    expect(within(slip).getByText('1 of 6 pairs')).toBeInTheDocument()

    await user.click(within(slip).getByRole('button', { name: 'Remove EUR to GBP from the slip' }))
    expect(within(slip).queryByText('EUR to GBP')).not.toBeInTheDocument()
    expect(within(slip).getByText('0 of 6 pairs')).toBeInTheDocument()
  })

  it('refuses the pair the desk already shows', async () => {
    const user = userEvent.setup()
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })
    await addPair(user, slip, 'USD', 'PKR')

    expect(await within(slip).findByRole('status')).toHaveTextContent('USD to PKR is already on the slip')
    expect(within(slip).getByText('0 of 6 pairs')).toBeInTheDocument()
  })

  it('holds six pairs and says so when a seventh is asked for', async () => {
    const user = userEvent.setup()
    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Export PDF/i }))
    const slip = await screen.findByRole('dialog', { name: 'Slip preview' })

    const pairs: Array<[string, string]> = [
      ['EUR', 'GBP'],
      ['EUR', 'JPY'],
      ['GBP', 'CHF'],
      ['INR', 'AED'],
      ['SAR', 'JPY'],
      ['AED', 'CHF'],
    ]
    for (const [base, quote] of pairs) await addPair(user, slip, base, quote)

    expect(within(slip).getAllByRole('listitem')).toHaveLength(8)
    expect(within(slip).getByText(/6 of 6 pairs/)).toBeInTheDocument()

    await user.click(within(slip).getByRole('button', { name: '+ Add a pair' }))
    expect(within(slip).getByRole('status')).toHaveTextContent('A slip holds 6 pairs')
    expect(screen.queryByRole('dialog', { name: 'Add a pair: first currency' })).not.toBeInTheDocument()
  })

  it('copies the result as a message that carries its own context', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async (_text: string) => undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    renderConverter()
    await screen.findByDisplayValue('27,638.23')

    await user.click(screen.getByRole('button', { name: /Copy result/i }))
    expect(writeText).toHaveBeenCalledTimes(1)

    const copied = writeText.mock.calls[0][0]
    expect(copied.split('\n')[0]).toBe('💱 USD 🇺🇸 100.00 → PKR 🇵🇰 27,638.23')
    expect(copied).toContain('1 USD = 276.382 PKR')
    expect(copied).toContain('Reference rate, 23 Nov 2026 · not a quote')
    expect(copied).toContain('ratenova.vercel.app')
    expect(await screen.findByText('Copied')).toBeInTheDocument()

    vi.unstubAllGlobals()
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
