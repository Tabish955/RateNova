import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error The Cloudflare Worker is plain JavaScript and has no declaration file.
import worker from '../../ops/fuel-cron/worker.js'

const manual = worker as unknown as {
  fetch(request: Request, env: Record<string, string>): Promise<Response>
}

const request = (token?: string) =>
  new Request('https://fuel-cron.example.workers.dev/', {
    method: 'POST',
    headers: token ? { 'x-cron-token': token } : {},
  })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fuel cron manual trigger', () => {
  it('fails closed when CRON_TOKEN is not configured', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await manual.fetch(request(), {
      FUEL_SYNC_TOKEN: 'server-side-sync-token',
      SYNC_URL: 'https://fixture.invalid/sync',
    })

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not run a state-changing manual sweep over GET', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const getRequest = new Request('https://fuel-cron.example.workers.dev/', {
      method: 'GET',
      headers: { 'x-cron-token': 'separate-manual-trigger-token' },
    })

    expect(
      (await manual.fetch(getRequest, {
        CRON_TOKEN: 'separate-manual-trigger-token',
        FUEL_SYNC_TOKEN: 'server-side-sync-token',
        SYNC_URL: 'https://fixture.invalid/sync',
      })).status,
    ).toBe(405)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a missing or incorrect manual-trigger token without using the sync credential', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const env = {
      CRON_TOKEN: 'separate-manual-trigger-token',
      FUEL_SYNC_TOKEN: 'server-side-sync-token',
      SYNC_URL: 'https://fixture.invalid/sync',
    }

    expect((await manual.fetch(request(), env)).status).toBe(401)
    expect((await manual.fetch(request('wrong-token'), env)).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('forwards the sync credential only after the manual token is verified', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ data: { ran: false, reason: 'inside interval', providers: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const response = await manual.fetch(request('separate-manual-trigger-token'), {
      CRON_TOKEN: 'separate-manual-trigger-token',
      FUEL_SYNC_TOKEN: 'server-side-sync-token',
      SYNC_URL: 'https://fixture.invalid/sync',
    })

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://fixture.invalid/sync',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer server-side-sync-token' }),
      }),
    )
  })
})
