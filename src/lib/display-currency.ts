import { readLocal, writeLocal } from './store'

/**
 * The currency the site shows figures in.
 *
 * It is a display setting, not a claim about where anyone lives: a browser locale is a
 * guess, so the guess is only ever a starting point and one control changes it for good.
 * Everything is stored in this browser, the same way the pair and the watchlist are.
 */

/** Territories where one currency is the obvious answer. */
const REGION_CURRENCY: Record<string, string> = {
  AE: 'AED', AF: 'AFN', AL: 'ALL', AM: 'AMD', AO: 'AOA', AR: 'ARS', AT: 'EUR', AU: 'AUD',
  AZ: 'AZN', BA: 'BAM', BD: 'BDT', BE: 'EUR', BG: 'BGN', BH: 'BHD', BJ: 'XOF', BO: 'BOB',
  BR: 'BRL', BW: 'BWP', BY: 'BYN', CA: 'CAD', CH: 'CHF', CI: 'XOF', CL: 'CLP', CM: 'XAF',
  CN: 'CNY', CO: 'COP', CR: 'CRC', CU: 'CUP', CY: 'EUR', CZ: 'CZK', DE: 'EUR', DK: 'DKK',
  DO: 'DOP', DZ: 'DZD', EC: 'USD', EE: 'EUR', EG: 'EGP', ES: 'EUR', ET: 'ETB', FI: 'EUR',
  FJ: 'FJD', FR: 'EUR', GB: 'GBP', GE: 'GEL', GH: 'GHS', GR: 'EUR', GT: 'GTQ', HK: 'HKD',
  HN: 'HNL', HR: 'EUR', HU: 'HUF', ID: 'IDR', IE: 'EUR', IL: 'ILS', IN: 'INR', IQ: 'IQD',
  IR: 'IRR', IS: 'ISK', IT: 'EUR', JM: 'JMD', JO: 'JOD', JP: 'JPY', KE: 'KES', KG: 'KGS',
  KH: 'KHR', KR: 'KRW', KW: 'KWD', KZ: 'KZT', LA: 'LAK', LB: 'LBP', LK: 'LKR', LT: 'EUR',
  LU: 'EUR', LV: 'EUR', LY: 'LYD', MA: 'MAD', MD: 'MDL', ME: 'EUR', MK: 'MKD', MM: 'MMK',
  MN: 'MNT', MT: 'EUR', MU: 'MUR', MV: 'MVR', MW: 'MWK', MX: 'MXN', MY: 'MYR', MZ: 'MZN',
  NA: 'NAD', NG: 'NGN', NI: 'NIO', NL: 'EUR', NO: 'NOK', NP: 'NPR', NZ: 'NZD', OM: 'OMR',
  PA: 'PAB', PE: 'PEN', PG: 'PGK', PH: 'PHP', PK: 'PKR', PL: 'PLN', PT: 'EUR', PY: 'PYG',
  QA: 'QAR', RO: 'RON', RS: 'RSD', RU: 'RUB', RW: 'RWF', SA: 'SAR', SD: 'SDG', SE: 'SEK',
  SG: 'SGD', SI: 'EUR', SK: 'EUR', SN: 'XOF', SO: 'SOS', SV: 'USD', SY: 'SYP', TH: 'THB',
  TJ: 'TJS', TM: 'TMT', TN: 'TND', TR: 'TRY', TT: 'TTD', TW: 'TWD', TZ: 'TZS', UA: 'UAH',
  UG: 'UGX', US: 'USD', UY: 'UYU', UZ: 'UZS', VE: 'VES', VN: 'VND', YE: 'YER', ZA: 'ZAR',
  ZM: 'ZMW', ZW: 'ZWL',
}

/**
 * When the locale carries a language but no territory, the language is still a better
 * guess than nothing — with the wide ones (English, Spanish, Arabic, French, Portuguese)
 * deliberately absent, because they cover a dozen currencies each and a guess would be
 * a wrong number with a flag on it.
 */
const LANGUAGE_CURRENCY: Record<string, string> = {
  af: 'ZAR', az: 'AZN', be: 'BYN', bg: 'BGN', bn: 'BDT', cs: 'CZK', da: 'DKK', de: 'EUR',
  el: 'EUR', et: 'EUR', fa: 'IRR', fi: 'EUR', fil: 'PHP', ga: 'EUR', gu: 'INR', he: 'ILS',
  hi: 'INR', hr: 'EUR', hu: 'HUF', hy: 'AMD', id: 'IDR', is: 'ISK', it: 'EUR', ja: 'JPY',
  ka: 'GEL', kk: 'KZT', km: 'KHR', kn: 'INR', ko: 'KRW', ky: 'KGS', lo: 'LAK', lt: 'EUR',
  lv: 'EUR', mk: 'MKD', ml: 'INR', mn: 'MNT', mr: 'INR', ms: 'MYR', my: 'MMK', ne: 'NPR',
  nl: 'EUR', no: 'NOK', pa: 'INR', pl: 'PLN', ps: 'AFN', ro: 'RON', ru: 'RUB', si: 'LKR',
  sk: 'EUR', sl: 'EUR', sq: 'ALL', sr: 'RSD', sv: 'SEK', sw: 'KES', ta: 'INR', te: 'INR',
  th: 'THB', tr: 'TRY', uk: 'UAH', ur: 'PKR', uz: 'UZS', vi: 'VND', zh: 'CNY',
}

/** What a site falls back to when it has no idea who is reading. */
export const FALLBACK_CURRENCY = 'USD'

/**
 * A currency code for a locale string, or null when the locale does not say.
 *
 * `en-PK` is Pakistan, `zh-Hant-TW` is Taiwan, `pt-BR` is Brazil. Script and variant
 * subtags are skipped rather than guessed at, and a bare language only counts when
 * `LANGUAGE_CURRENCY` knows it.
 */
export function currencyForLocale(locale: string): string | null {
  if (typeof locale !== 'string' || locale.trim() === '') return null
  const parts = locale.trim().replace(/_/g, '-').split('-')
  const language = (parts[0] ?? '').toLowerCase()

  // A two-letter or three-digit subtag after the language is the territory. Walk them
  // all, so `zh-Hant-TW` and `sr-Latn-RS` both land on their region.
  for (let index = 1; index < parts.length; index += 1) {
    const part = parts[index]
    if (!/^([A-Za-z]{2}|[0-9]{3})$/.test(part)) continue
    const code = REGION_CURRENCY[part.toUpperCase()]
    if (code) return code
  }

  return LANGUAGE_CURRENCY[language] ?? null
}

/** The first locale the browser is willing to name, in its own order of preference. */
export function detectCurrency(): string | null {
  if (typeof navigator === 'undefined') return null
  const locales: string[] = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ].filter((value): value is string => typeof value === 'string' && value.length > 0)

  for (const locale of locales) {
    const code = currencyForLocale(locale)
    if (code) return code
  }
  return null
}

const KEY = 'display'

/** Fires when the control changed it, so every mounted page agrees without a reload. */
export const DISPLAY_EVENT = 'ratenova:display'

/** The stored choice, else the browser's guess, else USD. Never empty, never null. */
export function readDisplayCurrency(): string {
  const stored = readLocal<string>(KEY)
  const value = stored?.value
  if (typeof value === 'string' && /^[A-Za-z]{2,6}$/.test(value)) return value.toUpperCase()
  return detectCurrency() ?? FALLBACK_CURRENCY
}

/** True once the visitor has chosen, so a guess is never mistaken for a decision. */
export function hasChosenCurrency(): boolean {
  const stored = readLocal<string>(KEY)
  return typeof stored?.value === 'string'
}

export function writeDisplayCurrency(code: string): void {
  const next = code.toUpperCase()
  writeLocal(KEY, next)
  try {
    window.dispatchEvent(new CustomEvent<string>(DISPLAY_EVENT, { detail: next }))
  } catch {
    // A page with no window (the test runner, a prerender) simply does not broadcast.
  }
}

/**
 * The figure in the display currency, or null when there is no rate to justify one.
 *
 * `usdPerBase` is how many USD one unit of the display currency buys, straight from the
 * rate sheet: `rates.usd` for a snapshot based on the display currency. Dividing by it
 * turns a USD figure into the reader's money without inventing precision the sheet does
 * not have.
 */
export function inDisplayCurrency(
  amountUsd: number | null | undefined,
  usdPerBase: number | null | undefined,
): number | null {
  if (typeof amountUsd !== 'number' || !Number.isFinite(amountUsd)) return null
  if (typeof usdPerBase !== 'number' || !Number.isFinite(usdPerBase) || usdPerBase <= 0) return null
  return amountUsd / usdPerBase
}
