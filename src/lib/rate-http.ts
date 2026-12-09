/**
 * The small things both rate endpoints need: reading a query, fetching upstream
 * with a deadline, and knowing which deploy is running.
 *
 * Kept out of the endpoints themselves so `/api/rates` and `/api/rate` cannot
 * disagree about how a parameter is read or how upstream is asked.
 */

// Type-only: erased on the way out, but spelled the way the compiled file is
// named, so nothing in a deployed function depends on extension resolution.
import type { GetJson } from './rate-source.js'

export type ApiRequest = {
  method?: string
  url?: string
  query?: Record<string, string | string[] | undefined>
  headers?: Record<string, string | string[] | undefined>
}

export type ApiResponse = {
  status(code: number): ApiResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

const JSON_BODY_LIMIT = 1 * 1024 * 1024
const TEXT_BODY_LIMIT = 8 * 1024 * 1024
const BINARY_BODY_LIMIT = 8 * 1024 * 1024

/** Read an upstream body with a hard byte ceiling, including when its length is absent. */
async function readLimitedBody(response: Response, limit: number): Promise<Uint8Array> {
  const declaredLength = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > limit) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`Upstream response exceeds the ${limit}-byte limit`)
  }

  const reader = response.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel().catch(() => undefined)
        throw new Error(`Upstream response exceeds the ${limit}-byte limit`)
      }
      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw error
  }

  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes)
}

export function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

/** Vercel hands the query over parsed; the dev middleware leaves it in the URL. */
export function readQuery(req: ApiRequest): Record<string, string | string[] | undefined> {
  if (req.query) return req.query
  const raw = req.url ?? ''
  const start = raw.indexOf('?')
  if (start < 0) return {}
  const out: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(raw.slice(start + 1))) out[key] = value
  return out
}

/** Upstream fetch for server code: a hard deadline, no cache, status in the message. */
export function serverGetJson(timeoutMs: number): GetJson {
  return async (url, signal) => {
    const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
    const deadline =
      signal && timeout && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, timeout])
        : signal ?? timeout

    const response = await fetch(url, {
      signal: deadline,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`)
    // Lightweight test doubles used by callers may not implement a Response stream.
    if (response.body === undefined) return response.json()
    return JSON.parse(decodeUtf8(await readLimitedBody(response, JSON_BODY_LIMIT)))
  }
}

/**
 * A server-side text fetch, for the CSV endpoints governments publish.
 *
 * Same deadline rules as the JSON one, and the same refusal to cache: a price file that
 * arrives from a cache is a price file with an unknown date.
 */
export function serverGetText(timeoutMs: number): (url: string, signal?: AbortSignal) => Promise<string> {
  return async (url, signal) => {
    const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
    const deadline =
      signal && timeout && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, timeout])
        : signal ?? timeout

    const response = await fetch(url, {
      signal: deadline,
      headers: {
        Accept: 'text/csv, text/plain;q=0.9, */*;q=0.5',
        // A government site that 403s is usually refusing "undici" or an empty agent
        // rather than the request itself. Saying who we are and where to complain is both
        // politer and more likely to be allowed through a bot rule.
        'User-Agent': 'RateNova/1.0 (+https://ratenova.vercel.app/method)',
        'Accept-Language': 'en',
      },
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`)
    // Lightweight test doubles used by callers may not implement a Response stream.
    if (response.body === undefined) return response.text()
    return decodeUtf8(await readLimitedBody(response, TEXT_BODY_LIMIT))
  }
}

/**
 * The same request as `serverGetText`, for the files published as spreadsheets.
 *
 * Separate from the text version rather than a flag on it, because a caller that asks for
 * bytes is going to hand them to a parser and should have to say so.
 */
export function serverGetBytes(timeoutMs: number): (url: string, signal?: AbortSignal) => Promise<Uint8Array> {
  return async (url, signal) => {
    const timeout = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
    const deadline =
      signal && timeout && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, timeout])
        : signal ?? timeout

    const response = await fetch(url, {
      signal: deadline,
      headers: {
        Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/octet-stream;q=0.9, */*;q=0.5',
        'User-Agent': 'RateNova/1.0 (+https://ratenova.vercel.app/method)',
      },
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`Request failed with status ${response.status}`)
    return readLimitedBody(response, BINARY_BODY_LIMIT)
  }
}

/** Vercel exports the deployed commit; read without importing Node types. */
export function commitStamp(): string {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
  return (env?.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || 'dev'
}

/** Both endpoints answer as JSON that must never be cached. */
export function beginJson(res: ApiResponse): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, max-age=0')
}
