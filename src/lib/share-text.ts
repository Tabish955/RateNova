/**
 * The text a copied result carries.
 *
 * A pasted figure on its own loses everything that made it honest, so the copy
 * carries the pair, both amounts, the rate, the date the rate belongs to, and a
 * line saying it is not a quote. Emoji stand in for the artwork — a flag where
 * the code has a country, a coin for a digital asset, a balance for a metal —
 * so the message reads the same way in a chat as the row does on the page.
 */

import { BRAND } from './brand'
import { flagCountry, hasCoinMark, unitKind } from './units'

const REGIONAL_A = 0x1f1e6
const LOWER_A = 'a'.charCodeAt(0)

/** The mark for a code, as the one or two characters a chat client will draw. */
export function markEmoji(code: string): string {
  const key = code.toLowerCase()
  const country = flagCountry(key)
  if (country && /^[a-z]{2}$/.test(country)) {
    return String.fromCodePoint(
      ...[...country].map((letter) => REGIONAL_A + letter.charCodeAt(0) - LOWER_A),
    )
  }
  const kind = unitKind(key)
  if (kind === 'metal') return '⚖️'
  if (kind === 'unit') return '🌐'
  // `unitKind` treats anything without a flag as a digital asset, which is the
  // right guess for the picker and the wrong one for a stranger's code.
  if (hasCoinMark(key)) return '🪙'
  return ''
}

/** A code with its mark, e.g. "USD 🇺🇸", or just the code where there is no mark. */
export function codeWithMark(code: string): string {
  const upper = code.toUpperCase()
  const mark = markEmoji(upper)
  return mark ? `${upper} ${mark}` : upper
}

export type ShareResult = {
  from: string
  to: string
  /** Formatted amounts, already carrying the reader's separators. */
  fromAmount: string
  toAmount: string
  /** "1 USD = 276.382 PKR", when the rate is known. */
  rate?: string
  /** "23 Nov 2026", when the rate is dated. */
  date?: string
}

export function resultText(input: ShareResult): string {
  const lines = [
    `💱 ${codeWithMark(input.from)} ${input.fromAmount} → ${codeWithMark(input.to)} ${input.toAmount}`,
  ]
  if (input.rate) lines.push(input.rate)
  lines.push(`📅 Reference rate${input.date ? `, ${input.date}` : ''} · not a quote`)
  lines.push(`🔗 ${BRAND.site}`)
  return lines.join('\n')
}

/** The readout plus the one line that keeps it attached to its pair. */
export function insightText(text: string, from: string, to: string, date?: string): string {
  return [
    text.trim(),
    '',
    `${codeWithMark(from)} → ${codeWithMark(to)}${date ? ` · 📅 ${date}` : ''}`,
    `🔗 ${BRAND.site}`,
  ].join('\n')
}
