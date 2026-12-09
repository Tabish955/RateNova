import { BRAND } from '../lib/brand'

type MarkProps = {
  size?: number
  className?: string
}

/**
 * The RateNova mark: a mint nova over a rising rate tick, set in an ink tile.
 * Drawn as a component rather than an image so it inherits the theme tokens and
 * stays sharp at any size, from the 16px favicon to the 64px masthead.
 */
export function LogoMark({ size = 30, className }: MarkProps) {
  return (
    <svg
      className={['logo-mark', className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="8.5" fill="var(--logo-tile, var(--ink))" />
      <path
        d="M7.2 23.2 12.6 17.4 16.2 20.2 20.6 14.6"
        fill="none"
        stroke="var(--logo-line, var(--paper))"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24.6 4.1 25.89 7.11 28.9 8.4 25.89 9.69 24.6 12.7 23.31 9.69 20.3 8.4 23.31 7.11Z"
        fill="var(--logo-spark, var(--accent))"
      />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={['wordmark', className].filter(Boolean).join(' ')}>{BRAND.wordmark}</span>
}

export function Logo({ size = 30, className }: MarkProps) {
  return (
    <span className={['logo', className].filter(Boolean).join(' ')}>
      <LogoMark size={size} />
      <Wordmark />
    </span>
  )
}
