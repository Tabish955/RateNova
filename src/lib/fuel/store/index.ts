/**
 * Which store this deployment gets.
 *
 * A configured Supabase project wins. Otherwise the in-memory store is used, and
 * everything that reads it — `/status`, the page, the sync log — is told that the
 * data is not durable rather than being led to believe otherwise.
 */

import { createMemoryStore } from './memory.js'
import { createSupabaseStore } from './supabase.js'
import type { FuelStore } from './types.js'

let singleton: FuelStore | null = null

export function resolveStore(): FuelStore {
  if (singleton) return singleton
  singleton = createSupabaseStore() ?? createMemoryStore()
  return singleton
}

/** Tests get a fresh store; the running app keeps one per instance. */
export function setStore(store: FuelStore | null): void {
  singleton = store
}
