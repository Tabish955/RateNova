/**
 * The rate endpoint: the page's own answer to "what is the newest published rate".
 *
 * Until now the browser asked three public CDNs directly and compared the replies
 * itself. That comparison was right, but it left two things outside our control:
 * the visitor's path to each CDN, and the fact that a page which looks stale is
 * indistinguishable from a page that is right. This function moves the same
 * comparison onto our own origin, so there is one answer, one timestamp, and one
 * URL that shows its working.
 *
 * Open it in a browser tab to check the site:
 *
 *   /api/rates?base=USD&target=PKR
 *
 * The reply leads with a plain sentence — the pair, the figure, the day the file
 * belongs to and when we looked — then the table, then one line per mirror saying
 * what that mirror returned. Nothing here is cached, nothing is stored, and the
 * only input read is the query string.
 *
 * If every mirror is unreachable the function says so with a 502 and still lists
 * the attempts, because a failed check is evidence too.
 */

import { MIRRORS, collectNewest, type MirrorReport } from '../src/lib/rate-source'

/** Vercel exports the deployed commit; read without importing Node types. */
const ENV = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
const COMMIT = (ENV?.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || 'dev'

const CODE = /^[a-z0-9]{2,12}$/i
/** Vercel's default function limit is 10 s; leave the reply time inside it. */
const TIMEOUT_MS = 8_000

type ApiRequest = {
  method?: string
  url?: string
  query?: Record<string, string | string[] | undefined>
  headers?: Record<string, string | string[] | undefined>
}
type ApiResponse = {
  status(code: number): ApiResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined
  const deadline =
    signal && timeout && typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal ?? timeout

  const response = await fetch(url, {
    signal: deadline,
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`Request failed with status ${response.status}`)
  return response.json()
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

/** Vercel hands the query over parsed; the dev middleware leaves it in the URL. */
function readQuery(req: ApiRequest): Record<string, string | string[] | undefined> {
  if (req.query) return req.query
  const raw = req.url ?? ''
  const start = raw.indexOf('?')
  if (start < 0) return {}
  const out: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(raw.slice(start + 1))) out[key] = value
  return out
}

function describe(options: {
  base: string
  target: string
  date: string | null
  source: string | null
  checkedAt: string
  today: string
  rate: number | undefined
}): string {
  const { base, target, date, source, checkedAt, today, rate } = options
  // Codes are held in lower case; they are read in capitals.
  const pair = target ? `${base.toUpperCase()} → ${target.toUpperCase()}` : base.toUpperCase()
  if (!date) return `No mirror answered for ${pair} when we looked at ${checkedAt}.`
  const figure = rate ? ` = ${rate}` : ''
  const lag = date < today ? ` The newest file is dated ${date}, so today's is not published yet (today is ${today}).` : ''
  return `Newest published ${pair}${figure}, from the file dated ${date} (${source}), checked ${checkedAt}.${lag}`
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Use GET.' })
    return
  }

  const query = readQuery(req)
  const base = (first(query.base) || 'usd').toLowerCase()
  const target = first(query.target).toLowerCase()
  const fresh = first(query.fresh) === '1'

  if (!CODE.test(base) || (target && !CODE.test(target))) {
    res.status(400).json({ error: 'base and target must be currency codes, like USD or PKR.' })
    return
  }

  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const checkedAt = now.toISOString()

  const collected = await collectNewest({ base, today, fresh, getJson })

  if (!collected.file) {
    res.status(502).json({
      ok: false,
      note: describe({ base, target, date: null, source: null, checkedAt, today, rate: undefined }),
      today,
      checkedAt,
      base,
      target: target || null,
      error: collected.error instanceof Error ? collected.error.message : 'No mirror answered.',
      mirrors: collected.reports,
    })
    return
  }

  const { file, source } = collected
  const rate = target ? file.rates[target] : undefined

  // Insertion order is the order a person reads it in, so the sentence comes first.
  res.status(200).json({
    ok: true,
    note: describe({ base, target, date: file.date, source, checkedAt, today, rate }),
    base,
    target: target || null,
    rate: rate ?? null,
    date: file.date,
    today,
    checkedAt,
    /** True when the newest published file is behind today, which is not an error. */
    behind: file.date < today,
    source,
    mirrors: collected.reports as MirrorReport[],
    rates: file.rates,
    /** Every mirror this function knows how to ask. */
    checked: MIRRORS.map((mirror) => mirror.name),
    /** The deploy this function is running, so a stale page can be told apart. */
    commit: COMMIT,
  })
}
