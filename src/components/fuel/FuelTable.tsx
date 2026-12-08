import { Link } from 'react-router-dom'
import { CurrencyMark } from '../CurrencyMark'
import { StatusPill } from './StatusPill'
import { localPrice, relativeTime, sourceMetaOf, unitText, usdPrice, type FuelRow } from '../../lib/fuel/client'

/**
 * The table, as a table.
 *
 * Nine columns do not fit a phone, so the narrow layout turns each row into a small
 * card with its labels beside the values rather than hiding the columns a visitor
 * came for. Every figure keeps its unit, because "315" means nothing without one.
 */
export function FuelTable({
  rows,
  changed,
  now,
}: {
  rows: FuelRow[]
  changed: Map<string, number>
  now: number
}) {
  return (
    <table className="sheet fuel-table">
      <caption className="visually-hidden">
        National fuel prices by country, with the source and the date each one took effect
      </caption>
      <thead>
        <tr>
          <th scope="col">Country</th>
          <th scope="col">Fuel</th>
          <th scope="col" className="num">
            Local price
          </th>
          <th scope="col" className="num col-usd">
            In USD
          </th>
          <th scope="col" className="col-unit">
            Unit
          </th>
          <th scope="col">Status</th>
          <th scope="col" className="col-date">
            Effective
          </th>
          <th scope="col" className="col-date">
            Checked
          </th>
          <th scope="col" className="col-source">
            Source
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const id = `${row.country}:${row.fuel}`
          const flashed = changed.has(id)
          const source = sourceMetaOf(row.source)
          const home = source.home ?? row.sourceUrl ?? null
          return (
            <tr key={id} className={flashed ? 'is-changed' : undefined}>
              <th scope="row" className="row-name">
                <Link to={`/fuel-prices/${row.country}`} className="sheet-link">
                  <CurrencyMark code={row.country} size="sm" />
                  <span className="sheet-code">{row.country}</span>
                  <span className="sheet-name">{row.countryName}</span>
                </Link>
              </th>
              <td data-label="Fuel">
                <span className="fuel-name">{row.fuelName}</span>
                {row.grade && row.grade.toLowerCase() !== row.fuelName.toLowerCase() ? (
                  <span className="sheet-tag">{row.grade}</span>
                ) : null}
              </td>
              <td className="num fuel-price" data-label="Local">
                <span className={flashed ? 'fuel-flash num' : 'num'}>{localPrice(row.price, row.currency)}</span>
              </td>
              <td className="num col-usd rate-soft" data-label="USD">
                {usdPrice(row.priceUsd)}
              </td>
              <td className="col-unit rate-soft" data-label="Unit">
                per {unitText(row.unit)}
              </td>
              <td data-label="Status">
                <StatusPill status={row.status} />
              </td>
              <td className="col-date rate-soft" data-label="Effective">
                {row.effectiveDate ?? 'not stated'}
              </td>
              <td className="col-date rate-soft" data-label="Checked">
                {relativeTime(row.verifiedAt, now)}
              </td>
              <td className="col-source" data-label="Source">
                {home ? (
                  <a className="text-link" href={home} target="_blank" rel="noreferrer noopener">
                    {source.name}
                  </a>
                ) : (
                  source.name
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
