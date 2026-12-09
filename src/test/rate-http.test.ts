import { afterEach, describe, expect, it, vi } from 'vitest'
import { serverGetBytes, serverGetJson, serverGetText } from '../lib/rate-http'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('bounded upstream response bodies', () => {
  it('rejects an oversized declared JSON body before opening a reader', async () => {
    const cancel = vi.fn(async () => {})
    const getReader = vi.fn()
    const response = {
      ok: true,
      status: 200,
      headers: { get: () => String(1024 * 1024 + 1) },
      body: { cancel, getReader },
    } as unknown as Response
    vi.stubGlobal('fetch', vi.fn(async () => response))

    await expect(serverGetJson(1_000)('https://fixture.invalid/data')).rejects.toThrow(/1048576-byte limit/)
    expect(cancel).toHaveBeenCalledOnce()
    expect(getReader).not.toHaveBeenCalled()
  })

  it('enforces the byte ceiling even when the upstream omits Content-Length', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024 + 1))
        controller.close()
      },
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body)))

    await expect(serverGetJson(1_000)('https://fixture.invalid/data')).rejects.toThrow(/1048576-byte limit/)
  })

  it('keeps normal JSON, text, and binary provider responses intact', async () => {
    const responses = [
      new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
      new Response('price,day\n1.25,2026-12-09'),
      new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04])),
    ]
    vi.stubGlobal('fetch', vi.fn(async () => responses.shift()!))

    await expect(serverGetJson(1_000)('https://fixture.invalid/json')).resolves.toEqual({ ok: true })
    await expect(serverGetText(1_000)('https://fixture.invalid/text')).resolves.toBe('price,day\n1.25,2026-12-09')
    await expect(serverGetBytes(1_000)('https://fixture.invalid/binary')).resolves.toEqual(
      new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
    )
  })
})
