import { describe, expect, it } from 'vitest'
import { codeWithMark, insightText, markEmoji, resultText } from '../lib/share-text'

describe('copied text', () => {
  it('draws the mark a chat client can render', () => {
    expect(markEmoji('usd')).toBe('🇺🇸')
    expect(markEmoji('EUR')).toBe('🇪🇺')
    expect(markEmoji('btc')).toBe('🪙')
    expect(markEmoji('xau')).toBe('⚖️')
    expect(markEmoji('zzz')).toBe('')
    expect(codeWithMark('zzz')).toBe('ZZZ')
  })

  it('keeps the pair, both amounts, the rate and the date together', () => {
    const text = resultText({
      from: 'USD',
      to: 'PKR',
      fromAmount: '100.00',
      toAmount: '27,638.23',
      rate: '1 USD = 276.382 PKR',
      date: '23 Nov 2026',
    })
    const lines = text.split('\n')

    expect(lines[0]).toBe('💱 USD 🇺🇸 100.00 → PKR 🇵🇰 27,638.23')
    expect(text).toContain('1 USD = 276.382 PKR')
    expect(text).toContain('Reference rate, 23 Nov 2026')
    expect(text).toContain('not a quote')
    expect(text).toContain('ratenova.vercel.app')
  })

  it('leaves out the rate and date it was not given', () => {
    const text = resultText({ from: 'BTC', to: 'XAU', fromAmount: '1.00', toAmount: '0.52' })
    expect(text).toContain('💱 BTC 🪙 1.00 → XAU ⚖️ 0.52')
    expect(text).not.toContain('1 BTC =')
    expect(text).toContain('Reference rate · not a quote')
  })

  it('keeps a copied insight attached to its pair', () => {
    const text = insightText('The range held tight across the window.', 'USD', 'PKR', '23 Nov 2026')
    expect(text.startsWith('The range held tight across the window.')).toBe(true)
    expect(text).toContain('USD 🇺🇸 → PKR 🇵🇰 · 📅 23 Nov 2026')
    expect(text).toContain('ratenova.vercel.app')
  })
})
