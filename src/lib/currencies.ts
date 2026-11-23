export type CurrencyKind = 'fiat' | 'asset'

export type Currency = {
  code: string
  name: string
  kind: CurrencyKind
}

/**
 * ISO 4217 codes the API publishes. Anything outside this set is a digital asset
 * or a metal, which the picker labels as such instead of passing it off as a currency.
 */
const FIAT_CODES = `AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN UYI UYU UYW UZS VED VES VND VUV WST XAF XCD XDR XOF XPF YER ZAR ZMW ZWG ZWL`.split(
  ' ',
)

const FIAT = new Set(FIAT_CODES.map((code) => code.toLowerCase()))

/** Ordered for the picker only; it is a convenience, not a ranking of importance. */
export const POPULAR_CODES = [
  'usd', 'eur', 'gbp', 'pkr', 'inr', 'aed', 'sar', 'jpy',
  'chf', 'cad', 'aud', 'nzd', 'cny', 'hkd', 'sgd', 'try',
  'bdt', 'idr', 'myr', 'php', 'thb', 'zar', 'brl', 'mxn',
]

const POPULAR_RANK = new Map(POPULAR_CODES.map((code, index) => [code, index]))

export function currencyKind(code: string): CurrencyKind {
  return FIAT.has(code.toLowerCase()) ? 'fiat' : 'asset'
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
