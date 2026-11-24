/**
 * Where the daily rate files live, and how to tell which copy is newest.
 *
 * The project publishes one file per day and names each file for its own day.
 * Three independent CDNs carry that package, and each of them can lag: a mirror
 * that answers "the newest I have" hands back a reply its edge resolved hours
 * ago. So a reply is never trusted because it arrived — it is trusted because the
 * `date` inside it is the latest of all the replies, whichever way it came.
 *
 * This module holds that comparison once. The browser imports it, and so does
 * the server endpoint in `api/rates.ts`, so the two paths can never drift apart
 * in what they consider current.
 */

export type RatesFile = {
  date: string
  base: string
  rates: Record<string, number>
}

export type Mirror = {
  name: string
  /** A file named for its own day. Once published, its contents never change. */
  dated: (date: string, path: string) => string
  /** An alias for "the newest we have", and cached at the edge as such. */
  latest: (path: string) => string
}

/**
 * jsDelivr first, because it is the mirror the project's own README names; then
 * the project's Cloudflare host; then unpkg, which is a third operator with its
 * own caches. Three separate paths to the same immutable file is what makes a
 * single lagging edge unable to hold the page back.
 */
export const MIRRORS: Mirror[] = [
  {
    name: 'jsDelivr',
    dated: (date, path) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/${path}`,
    latest: (path) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/${path}`,
  },
  {
    name: 'pages.dev',
    dated: (date, path) => `https://${date}.currency-api.pages.dev/v1/${path}`,
    latest: (path) => `https://latest.currency-api.pages.dev/v1/${path}`,
  },
  {
    name: 'unpkg',
    dated: (date, path) => `https://unpkg.com/@fawazahmed0/currency-api@${date}/v1/${path}`,
    latest: (path) => `https://unpkg.com/@fawazahmed0/currency-api@latest/v1/${path}`,
  },
]

/** Fetches a URL and returns the parsed body, or throws with the status in the message. */
export type GetJson = (url: string, signal?: AbortSignal) => Promise<unknown>

/** One line of evidence: what was asked, what came back, and how long it took. */
export type MirrorReport = {
  mirror: string
  url: string
  /** `dated` asks for the day's own file; `alias` asks a mirror for its newest. */
  phase: 'dated' | 'alias'
  ok: boolean
  status: number | null
  /** The date written inside the reply, or null if it could not be read. */
  date: string | null
  ms: number
  error?: string
}

export type CollectedRates = {
  /** The newest file any mirror returned, or null when none could be read. */
  file: RatesFile | null
  /** The mirror whose reply won, or null when nothing could be read. */
  source: string | null
  /** The exact URL that produced the winning file, so it can be opened and checked. */
  url: string | null
  /** Every attempt made, in order. This is the record a visitor can read. */
  reports: MirrorReport[]
  /** Why the last attempt failed, kept so a caller can say what went wrong. */
  error: unknown
}

/** Reads the table of one base currency out of a published file. */
export function readRatesTable(value: unknown): Record<string, number> | null {
  if (!value || typeof value !== 'object') return null
  const rates: Record<string, number> = {}
  for (const [code, rate] of Object.entries(value as Record<string, unknown>)) {
    if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) rates[code.toLowerCase()] = rate
  }
  return Object.keys(rates).length > 0 ? rates : null
}

export function parseRatesFile(raw: unknown, code: string): RatesFile {
  if (!raw || typeof raw !== 'object') throw new Error('Rate file was not readable')
  const record = raw as Record<string, unknown>
  const rates = readRatesTable(record[code])
  if (!rates) throw new Error('Rate table was missing from the file')

  return {
    date: typeof record.date === 'string' ? record.date : '',
    base: code,
    rates,
  }
}

/** The status a failed reply carried, dug out of the transport's message. */
export function statusFromError(error: unknown): number | null {
  const message = error instanceof Error ? error.message : ''
  const match = /status (\d{3})/.exec(message)
  return match ? Number(match[1]) : null
}

/**
 * The newest published file, asked of every mirror.
 *
 * Phase one requests the day's own dated file from all mirrors at once. Phase
 * two only runs when nobody has that day yet, and asks the aliases — scoped to
 * the day, so a cached alias reply from yesterday cannot answer for today. Every
 * attempt is recorded, including the failures, because "we looked and here is
 * what each mirror said" is the only claim worth making about freshness.
 */
export async function collectNewest(options: {
  base: string
  today: string
  fresh?: boolean
  signal?: AbortSignal
  getJson: GetJson
  now?: () => number
}): Promise<CollectedRates> {
  const { base, today, fresh = false, signal, getJson, now = Date.now } = options
  const code = base.toLowerCase()
  const path = `currencies/${code}.json`
  const bust = fresh ? `?cb=${now()}` : ''
  const reports: MirrorReport[] = []
  const winners: Array<{ file: RatesFile; mirror: string; url: string }> = []
  let lastError: unknown

  const attempt = async (mirror: Mirror, phase: MirrorReport['phase'], url: string): Promise<void> => {
    const report: MirrorReport = { mirror: mirror.name, url, phase, ok: false, status: null, date: null, ms: 0 }
    const started = now()
    try {
      const file = parseRatesFile(await getJson(url, signal), code)
      report.ok = true
      report.status = 200
      report.date = file.date || null
      winners.push({ file, mirror: mirror.name, url })
    } catch (error) {
      lastError = error
      report.status = statusFromError(error)
      report.error = error instanceof Error ? error.message : 'Reply was unreadable'
    }
    report.ms = Math.max(0, now() - started)
    reports.push(report)
  }

  /** Latest date wins. A tie keeps the earlier mirror, which is the preferred one. */
  const newest = (): { file: RatesFile; mirror: string; url: string } | null =>
    winners.reduce<{ file: RatesFile; mirror: string; url: string } | null>(
      (best, entry) =>
        !best || (entry.file.date || '') > (best.file.date || '') ? entry : best,
      null,
    )

  await Promise.all(MIRRORS.map((mirror) => attempt(mirror, 'dated', mirror.dated(today, path) + bust)))

  const dated = newest()
  if (dated && dated.file.date >= today) {
    return { file: dated.file, source: dated.mirror, url: dated.url, reports, error: null }
  }

  const aliasQuery = fresh ? bust : `?d=${today}`
  await Promise.all(MIRRORS.map((mirror) => attempt(mirror, 'alias', mirror.latest(path) + aliasQuery)))

  const best = newest()
  if (best) return { file: best.file, source: best.mirror, url: best.url, reports, error: null }

  return { file: null, source: null, url: null, reports, error: lastError }
}
