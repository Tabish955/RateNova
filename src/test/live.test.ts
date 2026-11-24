import { afterEach, describe, expect, it, vi } from 'vitest'
import { liveListenerCount, subscribeLive } from '../lib/live'
import type { LiveFile } from '../lib/watch'

function reply(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data } as unknown as Response
}

/** A watch that answers once with a newer file, then holds forever. */
function stubWatch(file: LiveFile, onHold?: (signal?: AbortSignal) => void) {
  let answered = false
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (!url.startsWith('/api/watch')) throw new Error(`unexpected ${url}`)

    if (!answered) {
      answered = true
      return reply({
        changed: true,
        base: file.base,
        date: file.date,
        rates: file.rates,
        source: 'probe',
      })
    }

    onHold?.(init?.signal ?? undefined)
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('the live channel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('hands a newer file to its listener', async () => {
    stubWatch({ base: 'usd', date: '2026-11-25', rates: { pkr: 278.5 } })

    const seen: LiveFile[] = []
    const stop = subscribeLive('usd', '2026-11-24', (file) => seen.push(file))

    await vi.waitFor(() => expect(seen).toHaveLength(1))
    expect(seen[0]).toMatchObject({ date: '2026-11-25' })
    expect(seen[0].rates.pkr).toBeCloseTo(278.5, 6)

    stop()
    expect(liveListenerCount('usd')).toBe(0)
  })

  it('serves every listener from one held request, not one each', async () => {
    const fetchMock = stubWatch({ base: 'usd', date: '2026-11-25', rates: { pkr: 278.5 } })

    const first: LiveFile[] = []
    const second: LiveFile[] = []
    const stopFirst = subscribeLive('USD', '2026-11-24', (file) => first.push(file))
    const stopSecond = subscribeLive('usd', '2026-11-24', (file) => second.push(file))

    await vi.waitFor(() => expect(second).toHaveLength(1))
    expect(first).toHaveLength(1)
    // One ask for that day, not two: the second listener joined the same hold.
    const asksForTheOldDay = fetchMock.mock.calls
      .map((row) => String(row[0]))
      .filter((url) => url.includes('since=2026-11-24'))
    expect(asksForTheOldDay).toHaveLength(1)
    expect(liveListenerCount('usd')).toBe(2)

    stopFirst()
    stopSecond()
  })

  it('asks for a day later than the newest one already delivered', async () => {
    const fetchMock = stubWatch({ base: 'usd', date: '2026-11-25', rates: { pkr: 278.5 } })

    const stop = subscribeLive('usd', '2026-11-24', () => {})
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    // The second hold starts from the day just delivered.
    expect(String(fetchMock.mock.calls[1][0])).toContain('since=2026-11-25')
    stop()
  })

  it('stops asking when the deployment has no watch endpoint', async () => {
    const fetchMock = vi.fn(async () => reply({ error: 'Not found' }, 404))
    vi.stubGlobal('fetch', fetchMock)

    const stop = subscribeLive('usd', '2026-11-24', () => {})
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())

    // A 404 means "not in this deployment": one attempt, then silence.
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(liveListenerCount('usd')).toBe(1)
    stop()
  })
})
