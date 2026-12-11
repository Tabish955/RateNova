import { Link } from 'react-router-dom'
import { FuelFlag } from './FuelFlag'
import { StatusPill } from './StatusPill'
import { localPrice, relativeTime, unitShort, type CountryRow } from '../../lib/fuel/client'

/** The newest effective date among the prices on the row, if any of them states one. */
function latestChange(row: CountryRow): string | null {
  const dates = row.headline
    .map((price) => price.effectiveDate)
    .filter((date): date is string => typeof date === 'string' && date.length > 0)
    .sort()
  return dates.length ? dates[dates.length - 1] : null
}

/**
 * The list, one row per country.
 *
 * A flat table of prices repeats a country once for every grade it sells, which makes
 * a visitor scan five Pakistan rows to find the one diesel figure they wanted. Here a
 * country appears once, showing the grades it publishes in the catalogue's own order,
 * and the country page carries the rest: every fuel, the change against the previous
 * price, the evidence, and the history.
 *
 * The unit is attached to each figure because 315 and 315 per kilogram are different
 * claims, and the newest effective date is on the row so a stale row says so.
 */
export function CountryTable({
  rows,
  changed,
  now,
  starred = [],
  onToggleStar,
}: {
  rows: CountryRow[]
  changed: Map<string, number>
  now: number
  starred?: string[]
  onToggleStar?: (code: string) => void
}) {
  return (
    <table className="sheet fuel-table fuel-countries">
      <caption className="visually-hidden">
        National fuel prices, one row per country. Open a country to see every fuel it publishes.
      </caption>
      <thead>
        <tr>
          <th scope="col">Country</th>
          {onToggleStar ? <th scope="col">Watch</th> : null}
          <th scope="col">National prices</th>
          <th scope="col">Evidence</th>
          <th scope="col" className="col-date">
            Latest change
          </th>
          <th scope="col" className="col-date">
            Checked
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const flashed = changed.has(row.code)
          const change = latestChange(row)
          return (
            <tr key={row.code} className={flashed ? 'is-changed' : undefined}>
              <th scope="row" className="row-name">
                <Link to={`/fuel-prices/${row.code}`} className="sheet-link">
                  <FuelFlag code={row.code} size="sm" />
                  <span className="sheet-code">{row.code}</span>
                  <span className="sheet-name">{row.name}</span>
                </Link>
              </th>
              {onToggleStar ? (
                <td data-label="Watch">
                  <button type="button" className="fuel-star" aria-pressed={starred.includes(row.code)} aria-label={`${starred.includes(row.code) ? 'Unstar' : 'Star'} ${row.name}`} onClick={() => onToggleStar(row.code)}>
                    {starred.includes(row.code) ? '★' : '☆'}
                  </button>
                </td>
              ) : null}
              <td data-label="Prices">
                <ul className="fuel-mini">
                  {row.headline.map((price) => (
                    <li
                      key={price.fuel}
                      className={price.status === 'disputed' ? 'fuel-mini-item is-contested' : 'fuel-mini-item'}
                    >
                      <span className="fuel-mini-name">{price.fuelName}</span>
                      <span className="fuel-mini-value num">{localPrice(price.price, price.currency)}</span>
                      <span className="fuel-mini-unit">/{unitShort(price.unit)}</span>
                    </li>
                  ))}
                </ul>
                {row.fuels > row.headline.length ? (
                  <span className="fuel-more">
                    and {row.fuels - row.headline.length} more on the country page
                  </span>
                ) : null}
              </td>
              <td data-label="Evidence">
                <StatusPill status={row.best} />
                {row.disputed > 0 ? (
                  <span className="fuel-disputed-note">
                    {row.disputed} contested {row.disputed === 1 ? 'figure' : 'figures'}
                  </span>
                ) : null}
              </td>
              <td className="col-date rate-soft" data-label="Latest change">
                {change ?? 'not stated'}
              </td>
              <td className="col-date rate-soft" data-label="Checked">
                {relativeTime(row.lastVerifiedAt, now)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
