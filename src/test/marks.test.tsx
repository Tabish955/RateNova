import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CurrencyMark, PairMark } from '../components/CurrencyMark'

function sourceOf(code: string) {
  const { container } = render(<CurrencyMark code={code} />)
  const image = container.querySelector('img')
  return image?.getAttribute('src') ?? null
}

describe('Currency marks', () => {
  it('shows the flag that belongs to a fiat currency', () => {
    expect(sourceOf('USD')).toContain('/flags/us.svg')
    expect(sourceOf('PKR')).toContain('/flags/pk.svg')
    expect(sourceOf('EUR')).toContain('/flags/eu.svg')
  })

  it('shows a coin mark for a digital asset', () => {
    expect(sourceOf('BTC')).toContain('/marks/coins/btc.svg')
    expect(sourceOf('USDT')).toContain('/marks/coins/usdt.svg')
  })

  it('shows a metal mark for bullion codes', () => {
    expect(sourceOf('XAU')).toContain('/marks/metal/xau.svg')
    expect(sourceOf('XAG')).toContain('/marks/metal/xag.svg')
  })

  it('shows the unit mark where no country applies', () => {
    expect(sourceOf('XDR')).toContain('/marks/unit.svg')
  })

  it('falls back to a monogram instead of a broken image', () => {
    const { container } = render(<CurrencyMark code="zzz" />)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('ZZZ')).toBeInTheDocument()
  })

  it('pairs two marks for a quoted pair', () => {
    const { container } = render(<PairMark from="eur" to="usd" />)
    const sources = Array.from(container.querySelectorAll('img')).map((image) => image.getAttribute('src'))
    expect(sources).toEqual([expect.stringContaining('/flags/eu.svg'), expect.stringContaining('/flags/us.svg')])
  })
})
