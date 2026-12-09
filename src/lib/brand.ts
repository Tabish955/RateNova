export const BRAND = {
  name: 'RateNova',
  /** One spelling everywhere: browser tabs, social cards, the wordmark, the slip. */
  title: 'RateNova',
  wordmark: 'RateNova',
  tagline: 'Daily reference rates, stated with their date.',
  /** Where the site lives, for copied text and printed slips. */
  site: 'ratenova.vercel.app',
  description:
    'Convert between currencies, digital assets and metals at dated daily reference rates. No account, no markup, no invented live number.',
  /** Where the code lives, and under what terms. One place, so no page can drift. */
  repo: 'https://github.com/Tabish955/CurrencyConverter',
  licence: 'MIT',
  assets: {
    mark: '/mark.svg',
    lockup: '/logo.svg',
    ogImage: '/og.png',
    ogWidth: 1200,
    ogHeight: 630,
  },
} as const

/**
 * "RateNova | Free Currency Converter" is the only title pattern the site uses:
 * the name first, then the sentence a stranger would search for.
 */
export function pageTitle(line: string): string {
  return `${BRAND.title} | ${line}`
}
