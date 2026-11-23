export const BRAND = {
  name: 'ratenova',
  /** Title case, for browser tabs and social cards. The wordmark stays lowercase. */
  title: 'Ratenova',
  wordmark: 'ratenova',
  tagline: 'Daily reference rates, stated with their date.',
  description:
    'Convert between currencies, digital assets and metals at dated daily reference rates. No account, no markup, no invented live number.',
  assets: {
    mark: '/mark.svg',
    lockup: '/logo.svg',
    ogImage: '/og.png',
    ogWidth: 1200,
    ogHeight: 630,
  },
} as const

/** "Page | Ratenova" is the only title pattern the site uses. */
export function pageTitle(page: string): string {
  return `${page} | ${BRAND.title}`
}
