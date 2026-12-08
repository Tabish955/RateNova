import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  FALLBACK_CURRENCY,
  currencyForLocale,
  detectCurrency,
  hasChosenCurrency,
  inDisplayCurrency,
  readDisplayCurrency,
  writeDisplayCurrency,
} from '../lib/display-currency'
import { Masthead } from '../components/Masthead'
import { ThemeProvider } from '../theme'
import { readLocal, writeLocal } from '../lib/store'
import { mockApi } from './fixtures'

describe('currencyForLocale', () => {
  it('reads the territory, not the language', () => {
    expect(currencyForLocale('en-PK')).toBe('PKR')
    expect(currencyForLocale('en-GB')).toBe('GBP')
    expect(currencyForLocale('en-US')).toBe('USD')
    expect(currencyForLocale('pt-BR')).toBe('BRL')
    expect(currencyForLocale('pt-PT')).toBe('EUR')
  })

  it('skips a script subtag rather than mistaking it for a region', () => {
    expect(currencyForLocale('zh-Hant-TW')).toBe('TWD')
    expect(currencyForLocale('sr-Latn-RS')).toBe('RSD')
    expect(currencyForLocale('zh-Hans-CN')).toBe('CNY')
  })

  it('accepts the underscore form some browsers report', () => {
    expect(currencyForLocale('id_ID')).toBe('IDR')
  })

  it('falls back to a language only when that language names one currency', () => {
    expect(currencyForLocale('ja')).toBe('JPY')
    expect(currencyForLocale('ur')).toBe('PKR')
    // English, Spanish, Arabic and French cover dozens of currencies; a guess here
    // would be a wrong number with a flag on it.
    expect(currencyForLocale('en')).toBeNull()
    expect(currencyForLocale('es')).toBeNull()
    expect(currencyForLocale('ar')).toBeNull()
  })

  it('says nothing rather than guessing at something it cannot read', () => {
    expect(currencyForLocale('')).toBeNull()
    expect(currencyForLocale('nonsense')).toBeNull()
    expect(currencyForLocale('en-ZZ')).toBeNull()
  })
})

/** The currency list is the only network the masthead needs. */
beforeEach(() => {
  mockApi()
})

const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('readDisplayCurrency', () => {
  it('uses the browser guess when nothing has been chosen', () => {
    expect(hasChosenCurrency()).toBe(false)
    // jsdom reports en-US, which is USD — the same as the fallback, so the test states
    // the rule instead of the coincidence: a stored choice always wins.
    expect(readDisplayCurrency()).toBe(detectCurrency() ?? FALLBACK_CURRENCY)
  })

  it('keeps a chosen currency, and normalises its case', () => {
    writeDisplayCurrency('pkr')
    expect(readDisplayCurrency()).toBe('PKR')
    expect(hasChosenCurrency()).toBe(true)
    expect(readLocal<string>('display')?.value).toBe('PKR')
  })

  it('ignores a stored value that is not a currency code', () => {
    writeLocal('display', '<script>')
    expect(readDisplayCurrency()).not.toContain('<')
  })
})

describe('inDisplayCurrency', () => {
  it('divides a USD figure by the rate, because the sheet prices USD against the base', () => {
    // 276 PKR to the dollar: 3.4961 USD is 965 PKR.
    expect(inDisplayCurrency(3.4961, 1 / 276.1882632)).toBeCloseTo(965.58, 1)
  })

  it('refuses to invent a figure without a usable rate', () => {
    expect(inDisplayCurrency(3.5, null)).toBeNull()
    expect(inDisplayCurrency(3.5, 0)).toBeNull()
    expect(inDisplayCurrency(null, 0.003)).toBeNull()
    expect(inDisplayCurrency(Number.NaN, 0.003)).toBeNull()
  })
})

describe('the masthead control', () => {
  it('shows the currency figures are in and remembers the next one chosen', async () => {
    const user = userEvent.setup()
    writeDisplayCurrency('PKR')
    render(
      <ThemeProvider>
        <MemoryRouter>
          <Masthead />
        </MemoryRouter>
      </ThemeProvider>,
    )

    const trigger = screen.getByRole('button', { name: /figures are shown in PKR/i })
    expect(trigger).toHaveTextContent('PKR')

    await user.click(trigger)
    const search = await screen.findByRole('searchbox')
    await user.type(search, 'jpy')
    const option = await screen.findByRole('button', { name: /^JPY/ })
    await user.click(option)

    await waitFor(() => expect(readDisplayCurrency()).toBe('JPY'))
    expect(screen.getByRole('button', { name: /figures are shown in JPY/i })).toHaveTextContent('JPY')
  })
})
