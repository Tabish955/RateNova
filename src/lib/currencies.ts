import { unitKind, type UnitKind } from './units'

export type CurrencyKind = UnitKind

export type Currency = {
  code: string
  name: string
  kind: CurrencyKind
}

/** Ordered for the picker only; it is a convenience, not a ranking of importance. */
export const POPULAR_CODES = [
  'usd', 'eur', 'gbp', 'pkr', 'inr', 'aed', 'sar', 'jpy',
  'chf', 'cad', 'aud', 'nzd', 'cny', 'hkd', 'sgd', 'try',
  'bdt', 'idr', 'myr', 'php', 'thb', 'zar', 'brl', 'mxn',
]

const POPULAR_RANK = new Map(POPULAR_CODES.map((code, index) => [code, index]))

export function currencyKind(code: string): CurrencyKind {
  return unitKind(code)
}

export function buildCurrencyList(raw: Record<string, string>): Currency[] {
  return Object.entries(raw)
    .filter(([code, name]) => code.length >= 2 && typeof name === 'string' && name.trim() !== '')
    .map(([code, name]) => ({
      code: code.toUpperCase(),
      name: name.trim(),
      kind: currencyKind(code),
    }))
    .sort((a, b) => a.code.localeCompare(b.code))
}

export function sortByPopularity(list: Currency[]): Currency[] {
  return [...list].sort((a, b) => {
    const rankA = POPULAR_RANK.get(a.code.toLowerCase()) ?? Number.MAX_SAFE_INTEGER
    const rankB = POPULAR_RANK.get(b.code.toLowerCase()) ?? Number.MAX_SAFE_INTEGER
    if (rankA !== rankB) return rankA - rankB
    return a.code.localeCompare(b.code)
  })
}

export function isPopular(code: string): boolean {
  return POPULAR_RANK.has(code.toLowerCase())
}

export function nameFor(list: Currency[] | null, code: string): string | null {
  if (!list) return null
  return list.find((item) => item.code === code.toUpperCase())?.name ?? null
}

export function kindFor(list: Currency[] | null, code: string): CurrencyKind {
  return list?.find((item) => item.code === code.toUpperCase())?.kind ?? currencyKind(code)
}

/** Last resort when the currency list has not arrived yet. */
export const FALLBACK_CODES = ['USD', 'EUR', 'GBP', 'PKR', 'INR', 'AED', 'SAR', 'JPY']
