/**
 * One watch per base, however many components are looking at it.
 *
 * The converter, the ticker and the compare list can all be open on USD; each of
 * them wants to know the moment a new file lands. A loop per component would mean
 * a held request per component, so this keeps a single channel per base and fans
 * the result out to whoever is listening.
 *
 * The loop ends when the last listener leaves, and the last listener usually
 * leaves when the page unmounts, which aborts the held request.
 */

import { WatchUnavailable, watchForNewer, type LiveFile } from './watch'

type Listener = (file: LiveFile) => void

type Channel = {
  listeners: Set<Listener>
  /** The newest day already applied, so the next ask can only return something later. */
  since: string
  running: boolean
  unsupported: boolean
  controller: AbortController | null
}

const channels = new Map<string, Channel>()

/** After an unanswered hold, pause before holding again. */
const SETTLE_MS = 1_000
/** After a network error, wait longer, and never spin on a broken connection. */
const RETRY_MS = 3_000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function pump(key: string, channel: Channel): Promise<void> {
  if (channel.running || channel.unsupported) return
  channel.running = true

  try {
    // `channels.get(key) === channel` is the identity check that stops a loop
    // whose channel was replaced, which happens when the last listener leaves and
    // a new one arrives before the old hold has finished unwinding.
    while (channel.listeners.size > 0 && !channel.unsupported && channels.get(key) === channel) {
      const controller = new AbortController()
      channel.controller = controller

      try {
        const file = await watchForNewer(key, channel.since, controller.signal)
        if (controller.signal.aborted) break

        if (file) {
          channel.since = file.date
          for (const listener of channel.listeners) listener(file)
          continue
        }

        await sleep(SETTLE_MS)
      } catch (error) {
        if (controller.signal.aborted) break
        if (error instanceof WatchUnavailable) {
          channel.unsupported = true
          break
        }
        await sleep(RETRY_MS)
      }
    }
  } finally {
    channel.running = false
    channel.controller = null
    if (channels.get(key) === channel && channel.listeners.size === 0) channels.delete(key)
  }
}

/**
 * Watch for a file later than `since`, on a channel shared by every listener for
 * the same base. Returns the unsubscribe function.
 */
export function subscribeLive(base: string, since: string, listener: Listener): () => void {
  const key = base.toLowerCase()

  let channel = channels.get(key)
  // A channel with no listeners that is still running is on its way out; a new
  // subscriber gets a fresh one rather than waiting for a loop that is ending.
  if (!channel || (channel.running && channel.listeners.size === 0)) {
    channel = { listeners: new Set(), since, running: false, unsupported: false, controller: null }
    channels.set(key, channel)
  }

  // A fresh page may already be ahead of a channel that was opened earlier.
  if (since > channel.since) channel.since = since
  channel.listeners.add(listener)

  void pump(key, channel)

  return () => {
    channel?.listeners.delete(listener)
    if (channel && channel.listeners.size === 0) {
      channel.controller?.abort()
      channels.delete(key)
    }
  }
}

/** How many listeners a base has. Used by the tests to prove the fan-out. */
export function liveListenerCount(base: string): number {
  return channels.get(base.toLowerCase())?.listeners.size ?? 0
}
