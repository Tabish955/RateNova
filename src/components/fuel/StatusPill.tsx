import type { VerificationStatus } from '../../lib/fuel/types'
import { STATUS_COPY } from '../../lib/fuel/client'

/**
 * The evidence behind a figure, in one word.
 *
 * Six states, and the difference between them is the whole point of the feature, so
 * the pill never collapses to "verified" and "not verified". The tooltip carries the
 * rule; the label stays short enough to sit in a table column on a phone.
 */
export function StatusPill({ status, title }: { status: VerificationStatus; title?: string }) {
  const copy = STATUS_COPY[status] ?? STATUS_COPY.single
  return (
    <span className={`fuel-pill fuel-pill--${status}`} title={title ?? copy.hint}>
      <span className="fuel-pill-dot" aria-hidden="true" />
      {copy.label}
    </span>
  )
}
