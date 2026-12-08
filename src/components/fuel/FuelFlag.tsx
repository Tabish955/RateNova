import { useState } from 'react'
import { flagFileFor } from '../../lib/fuel/flag-files'

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')

export type FlagSize = 'sm' | 'md' | 'lg'

/**
 * The flag of a country code.
 *
 * The fuel pages deal in two-letter ISO codes, which the converter's mark component
 * has never seen: it resolves three-letter currency codes, so handing it `PK` fell
 * through to a monogram tile and the fuel list shipped without flags. This reads the
 * same local SVGs straight from the country code instead.
 *
 * Everything is a local file chosen from a list generated from `public/flags`, so a
 * flag never waits on a third party, no request 404s for a country this build has no
 * drawing for, and that country still gets a legible tile rather than a gap.
 */
export function FuelFlag({ code, size = 'md', className }: { code: string; size?: FlagSize; className?: string }) {
  const [broken, setBroken] = useState(false)
  const key = String(code ?? '').trim().toLowerCase()
  const file = flagFileFor(key)
  const classes = ['mark', `mark--${size}`, className].filter(Boolean).join(' ')

  if (!file || broken) {
    return (
      <span className={`${classes} mark--mono`} aria-hidden="true">
        {key ? key.toUpperCase() : '··'}
      </span>
    )
  }

  return (
    <span className={`${classes} mark--flag`} aria-hidden="true">
      <img
        src={`${BASE}/flags/${file}.svg`}
        alt=""
        width={24}
        height={18}
        loading="lazy"
        decoding="async"
        onError={() => setBroken(true)}
      />
    </span>
  )
}
