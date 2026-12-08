/**
 * Country names and flags.
 *
 * The list of countries is not written down here: it is whatever the providers
 * actually publish. A static list of 249 codes would have to include countries we
 * have no price for, and a page that says "monitored: 249" while 80 of them are
 * empty is worse than one that says what it really has.
 *
 * Names come from the platform's own CLDR data through `Intl.DisplayNames`, with a
 * small fallback table for the countries a visitor is most likely to look for and
 * for engines that shipped without region names. Nothing is transliterated by hand.
 *
 * Flags are the project's existing local SVGs (`public/flags`), the same files the
 * currency rows use, so a flag never waits on a third party and an Android device
 * that renders no flag emoji still sees a flag.
 */

const FALLBACK_NAMES: Record<string, string> = {
  PK: 'Pakistan',
  IN: 'India',
  BD: 'Bangladesh',
  LK: 'Sri Lanka',
  NP: 'Nepal',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  QA: 'Qatar',
  KW: 'Kuwait',
  OM: 'Oman',
  BH: 'Bahrain',
  US: 'United States',
  GB: 'United Kingdom',
  DE: 'Germany',
  FR: 'France',
  NL: 'Netherlands',
  IT: 'Italy',
  ES: 'Spain',
  TR: 'Türkiye',
  CN: 'China',
  JP: 'Japan',
  AU: 'Australia',
  CA: 'Canada',
  BR: 'Brazil',
  ZA: 'South Africa',
  NG: 'Nigeria',
  EG: 'Egypt',
  RU: 'Russia',
  ID: 'Indonesia',
  MY: 'Malaysia',
}

let display: Intl.DisplayNames | null | undefined

/** The English name of an ISO 3166-1 alpha-2 code. */
export function countryName(code: string): string {
  const key = code.trim().toUpperCase()
  if (display === undefined) {
    try {
      display = new Intl.DisplayNames(['en'], { type: 'region' })
    } catch {
      display = null
    }
  }
  if (display) {
    try {
      const name = display.of(key)
      // Some engines answer with the code itself for an unknown region, and CLDR
      // has a stand-in name for codes it does not know. Both mean "we have no name",
      // and printing either one would be worse than printing the code.
      const placeholder = !name || name.toUpperCase() === key || /^unknown\b/i.test(name)
      if (!placeholder) return name
    } catch {
      // Fall through to the table below.
    }
  }
  return FALLBACK_NAMES[key] ?? key
}

/**
 * The two ways a visitor searches: by name, or by the ISO code they already know.
 * Accents are folded so "türkiye" and "turkiye" both find the same row.
 */
export function matchesQuery(code: string, name: string, query: string): boolean {
  const needle = fold(query)
  if (!needle) return true
  return fold(name).includes(needle) || code.toLowerCase().includes(needle)
}

export function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function isCountryCode(code: string): boolean {
  return /^[A-Za-z]{2}$/.test(code)
}
