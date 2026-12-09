import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runSync, resetSyncState } from '../lib/fuel/sync'
import { createMemoryStore } from '../lib/fuel/store/memory'
import { setStore } from '../lib/fuel/store'
import type { Provider } from '../lib/fuel/providers/types'

/**
 * A provider that accepts a connection and then says nothing.
 *
 * This happened in production: two new government files were added to a sweep that runs
 * its providers together, one of them stalled, and the platform killed the function before
 * any provider had written its ledger row. Nothing was fetched and nothing was recorded —
 * the worst of both outcomes. The deadline below is what turns that into a logged error
 * for the one provider while the others finish.
 */

const NOW = Date.parse('2026-12-10T09:00:00Z')

function slowProvider(ms: number): Provider {
  const base = hangingProvider()
  return {
    ...base,
    meta: { ...base.meta, id: 'slow' },
    fetchAll: () =>
      new Promise((resolve) => setTimeout(() => resolve([]), ms)),
  }
}

function hangingProvider(): Provider {
  return {
    meta: {
      id: 'hangs',
      name: 'Endless',
      home: 'https://example.test',
      licence: 'none',
      kind: 'test',
      tier: 3,
      category: 'E',
      covers: 'world',
      countries: 'Nowhere',
      fuels: 'None',
      refreshMs: 0,
      cadence: 'never',
      official: false,
    },
    fetchAll: () => new Promise(() => {}),
  }
}

beforeEach(() => {
  resetSyncState()
  setStore(createMemoryStore())
})

describe('a provider that never answers', () => {
  it('is cut off, recorded as an error, and does not stop the sweep', async () => {
    vi.useFakeTimers()
    try {
      const store = createMemoryStore()
      setStore(store)

      const outcome = await (async () => {
        const pending = runSync({
          store,
          providers: [hangingProvider()],
          now: NOW,
          force: true,
          getJson: async () => ({}),
        })
        // The deadline is the only reason this ever settles.
        await vi.advanceTimersByTimeAsync(12_000)
        return pending
      })()

      expect(outcome.ran).toBe(true)
      expect(outcome.runs).toHaveLength(1)
      expect(outcome.runs[0].error).toMatch(/did not answer within 12s/)
      expect(outcome.changed).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a provider that outlives the response', () => {
  it('writes the attempt down before it finishes, then the result', async () => {
    vi.useFakeTimers()
    try {
      const store = createMemoryStore()
      setStore(store)

      const pending = runSync({
        store,
        providers: [slowProvider(3_000)],
        now: NOW,
        force: true,
        getJson: async () => ({}),
      })
      await vi.advanceTimersByTimeAsync(1_600)
      const early = await store.runs('slow')
      // Without this the ledger showed nothing at all for a provider that was asked and
      // then frozen mid-fetch, which reads exactly like one that was never asked.
      expect(early.map((run) => run.error)).toContain('started; no result recorded before the response was sent')

      await vi.advanceTimersByTimeAsync(1_600)
      const outcome = await pending
      expect(outcome.runs[0].ok).toBe(false)
      const late = await store.runs('slow')
      expect(late.length).toBeGreaterThan(early.length)
    } finally {
      vi.useRealTimers()
    }
  })
})
