const ZERO_DECIMAL = new Set([
  'bif', 'clp', 'djf', 'gnf', 'isk', 'jpy', 'kmf', 'krw', 'pyg',
  'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf',
])

let cachedLocale: string | undefined
let cachedSeparator: string | undefined

function resolveLocale(locale?: string): string {
  if (locale) return locale
  if (cachedLocale) return cachedLocale
  cachedLocale = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US'
  return cachedLocale
}

/** The decimal separator of the current locale, ',' in much of Europe and South Asia. */
export function decimalSeparator(): string {
  if (cachedSeparator) return cachedSeparator
  try {
    const parts = new Intl.NumberFormat(resolveLocale()).formatToParts(1.1)
    cachedSeparator = parts.find((part) => part.type === 'decimal')?.value ?? '.'
  } catch {
    cachedSeparator = '.'
  }
  return cachedSeparator
}

/** Keep digits and separators while typing; the parser decides what they mean. */
export function sanitizeAmountInput(raw: string): string {
  let out = ''
  for (const char of raw) {
    if (char >= '0' && char <= '9') out += char
    else if (char === '.' || char === ',') out += char
  }
  return out
}

/**
 * Read any reasonable amount. A separator that matches the locale is the decimal
 * mark; the other one is grouping unless exactly three digits follow it.
 */
export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00a0]/g, '')
  if (!cleaned) return null

  const decimal = decimalSeparator()
  const alternate = decimal === ',' ? '.' : ','

  let decimalMark: string | null = null
  if (cleaned.includes(decimal)) {
    decimalMark = decimal
  } else if (cleaned.includes(alternate)) {
    const index = cleaned.lastIndexOf(alternate)
    const digitsAfter = cleaned.length - index - 1
    const single = cleaned.indexOf(alternate) === index
    if (!(digitsAfter === 3 && single)) decimalMark = alternate
  }

  let integerPart = cleaned
  let fractionPart = ''
  if (decimalMark) {
    const index = cleaned.lastIndexOf(decimalMark)
    integerPart = cleaned.slice(0, index)
    fractionPart = cleaned.slice(index + 1)
  }

  const strip = (part: string) => part.split(decimal).join('').split(alternate).join('')
  const integer = strip(integerPart)
  const fraction = strip(fractionPart)

  if (!/^\d*$/.test(integer) || !/^\d*$/.test(fraction)) return null
  if (integer === '' && fraction === '') return null

  const value = Number(`${integer || '0'}.${fraction || '0'}`)
  return Number.isFinite(value) && value >= 0 ? value : null
}

export function formatAmount(value: number, code: string, locale?: string): string {
  const zero = ZERO_DECIMAL.has(code.toLowerCase())
  const abs = Math.abs(value)
  const maxFraction = zero ? 0 : abs > 0 && abs < 0.01 ? 6 : abs < 1 ? 4 : 2
  const minFraction = zero ? 0 : 2
  try {
    return new Intl.NumberFormat(resolveLocale(locale), {
      minimumFractionDigits: minFraction,
      maximumFractionDigits: Math.max(minFraction, maxFraction),
    }).format(value)
  } catch {
    return value.toFixed(maxFraction)
  }
}

/** Rates need significant digits rather than fixed decimals: 0.0036 and 276.38 both stay readable. */
export function formatRate(value: number, locale?: string): string {
  if (!Number.isFinite(value) || value <= 0) return 'n/a'
  try {
    return new Intl.NumberFormat(resolveLocale(locale), {
      maximumSignificantDigits: 6,
      minimumSignificantDigits: 2,
    }).format(value)
  } catch {
    return String(value)
  }
}

export function formatPercent(value: number, locale?: string): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  const abs = Math.abs(value)
  const digits = abs < 0.1 ? 2 : abs < 10 ? 2 : 1
  try {
    return `${sign}${new Intl.NumberFormat(resolveLocale(locale), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(abs)}%`
  } catch {
    return `${sign}${abs.toFixed(digits)}%`
  }
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** The calendar day after an ISO date. Used to ask whether the next day's file exists yet. */
export function nextDay(iso: string): string {
  const parsed = Date.parse(`${iso}T00:00:00Z`)
  if (!Number.isFinite(parsed)) return iso
  return new Date(parsed + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function dateDaysAgo(days: number, from = new Date()): Date {
  const date = new Date(from.getTime())
  date.setUTCDate(date.getUTCDate() - days)
  return date
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 2026-11-23 becomes "23 Nov 2026". Parsed at noon UTC so the label never slips a day. */
export function formatDateLong(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

export function formatDateShort(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
}

export function formatDateTimeLocal(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(resolveLocale(), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp))
  } catch {
    return new Date(timestamp).toLocaleString()
  }
}
