/**
 * The accuracy engine.
 *
 * Every provider gets an opinion; this decides what we publish. The rules are
 * deliberately conservative in one direction only — it is always safe to publish
 * nothing, and never safe to invent a number.
 *
 *   1. Compare only like with like. Two observations of the same country and fuel
 *      are still not comparable if their currency, unit or price definition differ
 *      (a regulated price and a national average are different quantities). Such
 *      observations are kept as evidence but never reconciled.
 *   2. The strongest source wins. Tier 1 is a government or regulator, tier 2 a
 *      licensed national service, tier 3 an international aggregator. A tier-3
 *      figure never replaces a tier-1 one; it can only disagree with it in public.
 *   3. A disagreement is reported, never averaged. If two comparable sources differ
 *      by more than the tolerance, the price is `disputed` and both figures are
 *      shown side by side with their sources.
 *   4. Age is separate from authority. A three-week-old official figure is still
 *      official, but it is also stale, and staying silent about that would be the
 *      one misleading thing a price page can do.
 *
 * Nothing here reads a clock directly: `now` is passed in, so the whole engine is
 * deterministic in tests.
 */

import type {
  FuelPriceRecord,
  ResolvedPrice,
  SourceMeta,
  VerificationStatus,
} from './types.js'
import { comparable, normaliseUnit } from './units.js'
import { fuelName } from './fuels.js'

/** Two figures agree if they are within this fraction of the stronger one. */
export const DISAGREEMENT_TOLERANCE = 0.02

/** After this long without new evidence, a published price is called stale. */
export const STALE_AFTER_MS = 21 * 24 * 60 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000

/** Confidence before any evidence beyond the winner's own authority. */
const AUTHORITY_CONFIDENCE: Record<number, number> = { 1: 0.94, 2: 0.82, 3: 0.62 }

export type Resolution = {
  status: VerificationStatus
  confidence: number
  /** Highest minus lowest across comparable evidence, in the local currency. */
  spread: number | null
  disputed: boolean
  /** The observations that were actually compared with the winner. */
  compared: number
  /** Set when nothing could be published, saying why in one clause. */
  reason?: string
}

export type Verdict = { winner: FuelPriceRecord; resolution: Resolution }

/**
 * When the *provider's* evidence is from, in order of what it actually says.
 *
 * Not the newest of its stamps, and emphatically not `verifiedAt`. A provider that
 * keeps answering with the same 2020 price is re-verified every quarter of an hour,
 * and if the staleness test read that stamp, that price would look eternally fresh.
 * So: what the provider said it observed, else the date the price took effect, else
 * the first time we retrieved this particular value.
 */
export function evidenceTime(record: FuelPriceRecord): number {
  for (const candidate of [
    record.observedAt,
    record.effectiveDate ? `${record.effectiveDate}T00:00:00Z` : null,
    record.retrievedAt,
  ]) {
    if (typeof candidate !== 'string') continue
    const time = Date.parse(candidate)
    if (Number.isFinite(time)) return time
  }
  return Date.parse(record.verifiedAt)
}

function isComparable(a: FuelPriceRecord, b: FuelPriceRecord): boolean {
  return a.definition === b.definition && comparable(a, b) && a.country === b.country && a.fuel === b.fuel
}

/**
 * Decides what to publish for one country and fuel from every observation we hold.
 *
 * The caller passes the current rows for that pair; a row per provider, not per
 * fetch, so an unchanged price does not add an opinion.
 */
export function resolvePrice(
  rows: FuelPriceRecord[],
  tiers: Record<string, SourceTierish>,
  now: number,
): Verdict | null {
  if (!rows.length) return null

  // Strongest authority first; then the freshest evidence; then the cheapest
  // thing to explain (a stable id), so the same data always yields the same winner.
  const ranked = [...rows].sort((a, b) => {
    const tier = (tiers[a.source]?.tier ?? 3) - (tiers[b.source]?.tier ?? 3)
    if (tier !== 0) return tier
    const fresh = evidenceTime(b) - evidenceTime(a)
    if (fresh !== 0) return fresh
    return a.source.localeCompare(b.source)
  })

  const winner = ranked[0]
  const others = ranked.filter((row) => row !== winner && isComparable(row, winner))

  const prices = [winner.price, ...others.map((row) => row.price)]
  const spread = others.length ? Number((Math.max(...prices) - Math.min(...prices)).toFixed(4)) : null

  const disagreements = others.filter((row) => {
    const base = Math.min(Math.abs(winner.price), Math.abs(row.price))
    if (base === 0) return winner.price !== row.price
    return Math.abs(row.price - winner.price) / base > DISAGREEMENT_TOLERANCE
  })

  const age = now - evidenceTime(winner)
  const stale = Number.isFinite(age) && age > STALE_AFTER_MS
  const winnerTier = tiers[winner.source]?.tier ?? 3
  const agrees = others.length - disagreements.length

  let status: VerificationStatus
  if (disagreements.length) status = 'disputed'
  else if (winnerTier === 1 && winner.official) status = 'official'
  else if (others.length && agrees > 0) status = 'corroborated'
  else status = 'single'
  if (stale && status !== 'disputed') status = 'stale'

  let confidence = AUTHORITY_CONFIDENCE[winnerTier] ?? 0.5
  confidence += Math.min(0.05 * Math.max(0, agrees), 0.05)
  if (disagreements.length) confidence -= 0.25
  if (stale) confidence -= 0.3
  // An effective date still to come is an announcement, not an observation: it is
  // real, but nobody has bought fuel at that price yet, so it does not get full
  // weight until the day arrives. The comparison is against the *start* of the
  // effective day, not its end: a notification that took effect this morning is in
  // force now, and reading the end of the day would penalise every price on the day
  // it was published.
  const effective = winner.effectiveDate ? Date.parse(`${winner.effectiveDate}T00:00:00Z`) : null
  if (effective && Number.isFinite(effective) && effective > now) confidence -= 0.05

  const resolution: Resolution = {
    status,
    confidence: Math.max(0.05, Math.min(0.99, Number(confidence.toFixed(2)))),
    spread,
    disputed: disagreements.length > 0,
    compared: others.length,
  }

  return { winner, resolution }
}

type SourceTierish = Pick<SourceMeta, 'tier'>

/** The evidence strip published beside a price, disagreements included. */
export function evidenceFor(rows: FuelPriceRecord[], winner: FuelPriceRecord) {
  return rows
    .filter((row) => row.country === winner.country && row.fuel === winner.fuel)
    .sort((a, b) => a.price - b.price || a.source.localeCompare(b.source))
    .map((row) => ({
      source: row.source,
      price: row.price,
      currency: row.currency,
      unit: normaliseUnit(row.unit),
      effectiveDate: row.effectiveDate,
      observedAt: row.observedAt,
      official: row.official,
    }))
}

/** Builds the published shape from a verdict and its evidence rows. */
export function publishedPrice(
  verdict: Verdict,
  rows: FuelPriceRecord[],
  meta: SourceMeta,
  previous: ResolvedPrice['previous'] = null,
): ResolvedPrice {
  const { winner, resolution } = verdict
  return {
    country: winner.country,
    countryName: winner.countryName,
    fuel: winner.fuel,
    fuelName: fuelName(winner.fuel),
    grade: winner.grade,
    price: winner.price,
    currency: winner.currency,
    unit: normaliseUnit(winner.unit),
    pricePerLitre: winner.pricePerLitre,
    priceUsd: winner.priceUsd,
    definition: winner.definition,
    status: resolution.status,
    confidence: resolution.confidence,
    effectiveDate: winner.effectiveDate,
    observedAt: winner.observedAt,
    verifiedAt: winner.verifiedAt,
    source: meta,
    sourceUrl: winner.sourceUrl,
    evidence: evidenceFor(rows, winner),
    spread: resolution.spread,
    disputed: resolution.disputed,
    previous,
  }
}

/**
 * Percentage change against the previous published record, or null when the two
 * are not the same quantity (a litre against a kilogram, say) — a change that
 * cannot be compared is not shown.
 */
export function changeAgainst(
  current: { price: number; currency: string; unit: string },
  previous: { price: number; currency: string; unit: string; effectiveDate: string | null } | null,
): ResolvedPrice['previous'] {
  if (!previous) return null
  if (!comparable(current, previous)) return null
  if (!previous.price) return null
  const changePct = Number((((current.price - previous.price) / previous.price) * 100).toFixed(2))
  return { price: previous.price, effectiveDate: previous.effectiveDate, changePct }
}

/** Days between two ISO dates, for the "3 days old" line in the interface. */
export function ageInDays(iso: string | null, now: number): number | null {
  if (!iso) return null
  const at = Date.parse(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.floor((now - at) / DAY_MS))
}
