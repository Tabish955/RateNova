/**
 * Where the artwork for a code lives.
 *
 * One resolver, used by the mark component and by the PDF writer, so a slip and
 * the page always agree on which flag, coin or metal mark belongs to a code.
 */

import { flagCountry, hasCoinMark, monogramFor, unitKind } from './units'

export type MarkAsset = { src: string; shape: 'flag' | 'art' }

/** `` is the Vite base, empty in the built site and '/' in some hosts. */
export function markAssetPath(code: string, base = ''): MarkAsset | null {
  const key = code.toLowerCase()
  const prefix = base.replace(/\/$/, '')
  const country = flagCountry(key)
  if (country) return { src: `${prefix}/flags/${country}.svg`, shape: 'flag' }
  const kind = unitKind(key)
  if (kind === 'metal') return { src: `${prefix}/marks/metal/${key}.svg`, shape: 'art' }
  if (kind === 'unit') return { src: `${prefix}/marks/unit.svg`, shape: 'art' }
  if (hasCoinMark(key)) return { src: `${prefix}/marks/coins/${key}.svg`, shape: 'art' }
  return null
}

export { monogramFor, unitKind }
