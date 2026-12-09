/**
 * The vocabulary of the fuel-price feature.
 *
 * Everything else in `src/lib/fuel` speaks these types, and the API hands them
 * out unchanged, so a field means the same thing in the database, in the function
 * and in the browser. Three ideas are load-bearing and are kept apart on purpose:
 *
 *   a *source observation*   one provider's reading for one country and fuel;
 *   a *resolved price*       what we publish for that country and fuel, after the
 *                            observations have been compared (see `verify.ts`);
 *   a *verification status*  how much of the evidence stands behind the resolved
 *                            price, which is never the same as "how new it is".
 *
 * The distinction is why we never average two providers together: averaging is a
 * way of hiding a disagreement, and a visitor is entitled to see one.
 */

/** What a visitor is buying. Categories are standardised; grades are not. */
export type FuelKey =
  | 'petrol_regular'
  | 'petrol_premium'
  | 'petrol_super'
  | 'diesel'
  | 'diesel_premium'
  | 'lpg'
  | 'cng'
  | 'e85'
  | 'kerosene'
  | 'light_diesel'
  | 'other'

/**
 * How the price was arrived at. A regulated price is set by a government and is
 * the same at every pump; a national average is a survey of what pumps charge.
 * They are different numbers describing different things, so they are never
 * merged into one series.
 */
export type PriceDefinition = 'regulated' | 'national_average' | 'market_reported'

/** How much evidence stands behind a published figure. */
export type VerificationStatus =
  | 'official' // a government or regulator published this figure
  | 'corroborated' // two independent sources agree within tolerance
  | 'single' // one source only, nothing to compare it with
  | 'disputed' // sources disagree beyond tolerance — both are shown
  | 'stale' // the newest evidence is older than the freshness window
  | 'unavailable' // a country is monitored but nothing usable was returned

/** Where a provider sits in the order of authority. Lower is stronger. */
export type SourceTier = 1 | 2 | 3

/**
 * Who actually publishes the number, kept apart from how strong the evidence is.
 *
 * A country can have a perfectly good price and still fail category A: a private site
 * transcribing a regulator's PDF is not the regulator. Collapsing these into one
 * "verified" flag is how a site ends up claiming 180 official sources when it has none,
 * so the letters are stored, shown and reported separately from the verification status.
 */
export type SourceCategory =
  | 'A' // government or regulator publishes the price or the national dataset itself
  | 'B' // government publishes it, an outside party collects the observations
  | 'C' // an authorised reporting system publishes station-level data
  | 'D' // an independent source, used to corroborate an official one
  | 'E' // one private aggregator, nothing to check it against

export type SourceMeta = {
  /** Stable id, also the value stored on every row this provider wrote. */
  id: string
  name: string
  /** The page a visitor is sent to when they want to check us. */
  home: string
  licence: string
  /** What kind of thing the provider publishes, in the provider's own words. */
  kind: string
  tier: SourceTier
  /** A–E, as defined above. Required: a source without a category is not admitted. */
  category: SourceCategory
  /** ISO codes this provider answers for, or `'world'` for a global one. */
  covers: 'world' | string[]
  countries: string
  fuels: string
  /** How often we are permitted to ask. Milliseconds. */
  refreshMs: number
  /** How often the provider itself changes, as documented. */
  cadence: string
  /** True when the figures are government notifications rather than surveys. */
  official: boolean
  /** Price semantics declared by the source; defaults are only for older metadata. */
  definition?: PriceDefinition
  /** Anything a reader of the data page needs to know before trusting it. */
  note?: string
}

/** One provider's reading for one country and fuel. */
export type SourceObservation = {
  country: string
  countryName: string
  fuel: FuelKey
  /** The provider's own label for the grade, kept verbatim. */
  grade: string
  price: number
  currency: string
  unit: string
  /** The same price per litre where the unit makes that conversion honest, else null. */
  pricePerLitre: number | null
  definition: PriceDefinition
  source: string
  sourceUrl: string
  /** When the provider says it observed the price, if it says. */
  observedAt: string | null
  /** When the government notification takes effect, if there is one. */
  effectiveDate: string | null
  /** When our backend fetched it. */
  retrievedAt: string
  /** True when this figure comes from a government notification rather than a survey. */
  official: boolean
}

/** A stored row: an observation plus what we worked out about it. */
export type FuelPriceRecord = SourceObservation & {
  /** USD per unit of the local currency, i.e. price / rate. Null when no rate is known. */
  priceUsd: number | null
  /** The exchange rate used and the day its file belongs to, kept separately. */
  usdRate: number | null
  usdRateDate: string | null
  usdRateAt: string | null
  /** When we last successfully re-read this provider's value. */
  verifiedAt: string
  status: VerificationStatus
  confidence: number
}

/** The price we publish for one country and fuel, with the evidence behind it. */
export type ResolvedPrice = {
  country: string
  countryName: string
  fuel: FuelKey
  fuelName: string
  /** The winning grade label, kept as the provider wrote it. */
  grade: string
  price: number
  currency: string
  unit: string
  pricePerLitre: number | null
  /** Null when we have no exchange rate; never guessed. */
  priceUsd: number | null
  definition: PriceDefinition
  status: VerificationStatus
  confidence: number
  effectiveDate: string | null
  observedAt: string | null
  verifiedAt: string
  /** The provider we publish. */
  source: SourceMeta
  sourceUrl: string
  /** Every source that had an opinion, including the ones that disagreed. */
  evidence: Array<{
    source: string
    price: number
    currency: string
    unit: string
    effectiveDate: string | null
    observedAt: string | null
    official: boolean
  }>
  /** Highest minus lowest across comparable sources, in the local currency. */
  spread: number | null
  /** True when at least one other source disagrees beyond tolerance. */
  disputed: boolean
  /** Change against the previous comparable record, when there is one. */
  previous: { price: number; effectiveDate: string | null; changePct: number } | null
}

export type ProviderRun = {
  source: string
  startedAt: string
  finishedAt: string
  ok: boolean
  records: number
  countries: number
  ms: number
  error?: string
}

export type FuelStatus = {
  /** Bumped whenever a stored price changes; the page watches it for live updates. */
  version: number
  store: 'postgres' | 'memory'
  /** Null when the store cannot survive a restart. */
  persistent: boolean
  lastSyncAt: string | null
  countries: {
    monitored: number
    official: number
    corroborated: number
    disputed: number
    stale: number
  }
  fuels: number
  prices: number
  /** The rate used for USD equivalents, with the day it belongs to. */
  exchange: { base: 'USD'; date: string | null; fetchedAt: string | null } | null
  providers: Array<
    SourceMeta & {
      enabled: boolean
      lastRun: ProviderRun | null
      /** When this provider is next due, from its own interval. */
      nextRunAt: string | null
      /** Set while a failed provider is backed off. */
      backoffUntil: string | null
    }
  >
}
