import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { mockApi } from './fixtures'

function renderAt(path: string) {
  window.history.pushState({}, '', path)
  document.documentElement.dataset.theme = 'light'
  return render(<App />)
}

describe('Pages', () => {
  beforeEach(() => {
    mockApi()
  })

  it('opens on the converter with a working result', async () => {
    renderAt('/')

    expect(screen.getByRole('heading', { level: 1, name: /Know the rate before you move the money/i })).toBeInTheDocument()
    expect(await screen.findByDisplayValue('276.38')).toBeInTheDocument()
    expect(screen.getByDisplayValue('1.00')).toBeInTheDocument()
    expect(document.title).toBe('Rate Nova | Free Currency Converter')
  })

  it('condenses the masthead once the page has moved, and only then', async () => {
    renderAt('/')
    const rail = document.querySelector('.masthead')
    expect(rail).not.toHaveAttribute('data-stuck')

    Object.defineProperty(window, 'scrollY', { value: 140, configurable: true })
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    await waitFor(() => expect(rail).toHaveAttribute('data-stuck', 'true'))

    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    await waitFor(() => expect(rail).not.toHaveAttribute('data-stuck'))
  })

  it('navigates to the rates page and the method', async () => {
    const user = userEvent.setup()
    renderAt('/')

    const nav = screen.getByRole('navigation', { name: 'Primary' })
    await user.click(within(nav).getByRole('link', { name: 'Rates' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'The rate sheet' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /PKR/ })).toBeInTheDocument()

    await user.click(within(nav).getByRole('link', { name: 'Method' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Method and limits' })).toBeInTheDocument()
    expect(document.title).toBe('Rate Nova | Method and Limits')
  })

  it('says it is open source, and links to the code it is talking about', async () => {
    // The claim is only worth making if the link works, so the link is the assertion:
    // every page carries it in the footer, and the method page spells out the licence.
    renderAt('/')
    const footer = screen.getByRole('contentinfo')
    const repo = within(footer).getByRole('link', { name: /Open source, MIT/ })
    expect(repo).toHaveAttribute('href', 'https://github.com/Tabish955/CurrencyConverter')
    expect(repo).toHaveAttribute('target', '_blank')
    expect(repo.getAttribute('rel')).toMatch(/noreferrer/)

    window.history.pushState({}, '', '/method')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Open source' })).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'github.com/Tabish955/CurrencyConverter' }),
    ).toHaveAttribute('href', 'https://github.com/Tabish955/CurrencyConverter')
  })

  it('publishes what it stores and sends', async () => {
    renderAt('/privacy')

    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy and data' })).toBeInTheDocument()
    expect(document.title).toBe('Rate Nova | Privacy and Data')
    // Google Analytics was added after this page was written; what the page owes a reader
    // is the true statement, not the old one.
    expect(screen.getByText(/analytics does not receive the conversion figures/)).toBeInTheDocument()
    expect(screen.getByText(/Google's own privacy terms/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /method page/i })).toHaveAttribute('href', '/method')
  })

  it('writes a readout under the chart from the published window', async () => {
    renderAt('/')

    const readout = await screen.findByRole('heading', { name: 'AI insights' })
    expect(readout).toBeInTheDocument()
    expect(await screen.findByText(/arithmetic on the window/)).toBeInTheDocument()
    expect(screen.getByText('Computed from the window')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Regenerate the AI insight/i })).toBeInTheDocument()
  })

  it('switches theme in both directions', async () => {
    const user = userEvent.setup()
    renderAt('/')

    const group = screen.getByRole('group', { name: 'Colour theme' })
    // An icon button, not a word: the accessible name is still spelled out.
    await user.click(within(group).getByRole('button', { name: 'Dark theme' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(within(group).getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true')
    expect(group.querySelectorAll('svg').length).toBe(2)
    expect(within(group).queryByText('Dark')).toBeNull()

    await user.click(within(group).getByRole('button', { name: 'Light theme' }))
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('opens the command palette and jumps to a code', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.keyboard('{Meta>}k{/Meta}')
    const field = await screen.findByRole('textbox', { name: 'Search codes and pages' })
    await user.type(field, 'gbp')

    const option = await screen.findByRole('option', { name: /GBP/ })
    await user.click(option)

    expect(await screen.findByRole('heading', { level: 1, name: 'GBP to PKR' })).toBeInTheDocument()
  })

  it('renders a pair page with the rate and a table of amounts', async () => {
    renderAt('/convert/usd-to-pkr')

    expect(await screen.findByRole('heading', { level: 1, name: 'USD to PKR' })).toBeInTheDocument()
    expect(screen.getAllByText(/1 USD = 276.382 PKR/).length).toBeGreaterThan(0)

    const row = await screen.findByRole('row', { name: /1\.00 USD/ })
    expect(within(row).getByText(/276\.38 PKR/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See PKR to USD/i })).toHaveAttribute(
      'href',
      '/convert/pkr-to-usd?amount=1',
    )
  })

  it('rejects a pair that is not in the published list', async () => {
    renderAt('/convert/usd-to-zzz')

    expect(await screen.findByRole('heading', { name: 'That pair is not on the list' })).toBeInTheDocument()
  })

  it('has an honest not found page', () => {
    renderAt('/nope')
    expect(screen.getByRole('heading', { name: 'That page is not here' })).toBeInTheDocument()
  })
})
