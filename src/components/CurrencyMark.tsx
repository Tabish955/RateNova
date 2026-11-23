import { useState } from 'react'
import { flagCountry, hasCoinMark, monogramFor, unitKind } from '../lib/units'

export type MarkSize = 'sm' | 'md' | 'lg'

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')

function assetFor(code: string): { src: string; shape: 'flag' | 'art' } | null {
  const key = code.toLowerCase()
  const country = flagCountry(key)
  if (country) return { src: `${BASE}/flags/${country}.svg`, shape: 'flag' }
  const kind = unitKind(key)
  if (kind === 'metal') return { src: `${BASE}/marks/metal/${key}.svg`, shape: 'art' }
  if (kind === 'unit') return { src: `${BASE}/marks/unit.svg`, shape: 'art' }
  if (hasCoinMark(key)) return { src: `${BASE}/marks/coins/${key}.svg`, shape: 'art' }
  return null
}

type Props = {
  code: string
  size?: MarkSize
  className?: string
}

/**
 * The flag, coin logo or metal mark that belongs to a code.
 *
 * Everything is a local file, so a rate row never waits on a third party and the
 * mark still renders when the network is slow. A code with no published mark
 * (a long tail coin, a code the API adds later) gets a monogram tile rather than
 * a broken image or a generic globe.
 */
export function CurrencyMark({ code, size = 'md', className }: Props) {
  const [broken, setBroken] = useState(false)
  const key = code.toLowerCase()
  const kind = unitKind(key)
  const asset = assetFor(key)
  const classes = ['mark', `mark--${size}`, `mark--${kind}`, className].filter(Boolean).join(' ')

  if (!asset || broken) {
    return (
      <span className={`${classes} mark--mono`} aria-hidden="true">
        {monogramFor(key)}
      </span>
    )
  }

  return (
    <span className={`${classes} mark--${asset.shape}`} aria-hidden="true">
      <img src={asset.src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
    </span>
  )
}

/** Two marks overlapping, for a quoted pair such as EUR/USD. */
export function PairMark({ from, to }: { from: string; to: string }) {
  return (
    <span className="mark-pair" aria-hidden="true">
      <CurrencyMark code={from} size="sm" />
      <CurrencyMark code={to} size="sm" />
    </span>
  )
}
