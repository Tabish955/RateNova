import type { StatusPayload } from '../../lib/fuel/client'
import { relativeTime } from '../../lib/fuel/client'

/**
 * The overview strip: how much of the world is covered, how much of it is verified,
 * and how long ago anything was checked.
 *
 * The numbers come from the same resolved set the table shows, so they cannot
 * disagree with it. "Monitored" counts countries with at least one published price;
 * a country nobody publishes for is not counted, because an empty row would look
 * like coverage.
 */
export function FuelStats({ status, live }: { status: StatusPayload | null; live: boolean }) {
  const counts = status?.countries
  const items = [
    { label: 'Countries monitored', value: counts ? String(counts.monitored) : '—' },
    { label: 'Officially verified', value: counts ? String(counts.official) : '—' },
    { label: 'Corroborated', value: counts ? String(counts.corroborated) : '—' },
    { label: 'Disputed or stale', value: counts ? String(counts.disputed + counts.stale) : '—' },
    { label: 'Fuel types', value: status ? String(status.fuels) : '—' },
    { label: 'Prices published', value: status ? String(status.prices) : '—' },
  ]

  return (
    <section className="fuel-stats" aria-label="Coverage">
      <div className="fuel-stats-grid">
        {items.map((item) => (
          <div key={item.label} className="fuel-stat">
            <span className="fuel-stat-value num">{item.value}</span>
            <span className="fuel-stat-label">{item.label}</span>
          </div>
        ))}
      </div>
      <p className="fuel-stats-foot">
        <span className={live ? 'fuel-live is-live' : 'fuel-live'} aria-hidden="true" />
        <span>
          {live ? 'Listening for new prices. ' : 'Live updates are reconnecting. '}
          {status?.lastSyncAt ? `Last sweep ${relativeTime(status.lastSyncAt)}.` : 'No sweep has run in this session yet.'}
          {status && !status.persistent ? ' Prices are held in memory on this deployment, so a restart clears them.' : ''}
        </span>
      </p>
    </section>
  )
}
