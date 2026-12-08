import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FuelStats } from '../components/fuel/FuelStats'
import { FuelTable } from '../components/fuel/FuelTable'
import { useFuelPrices, useFuelStatus } from '../hooks/fuel'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'
import { FUELS } from '../lib/fuel/fuels'
import { STATUS_COPY } from '../lib/fuel/client'

const STATUS_ORDER = ['official', 'corroborated', 'single', 'disputed', 'stale'] as const

export function FuelPricesPage() {
  const [params, setParams] = useSearchParams()
  const fuel = params.get('fuel') ?? 'all'
  const status = params.get('status') ?? 'all'
  const query = params.get('q') ?? ''
  const onlyVerified = params.get('availability') === 'verified'
  const [search, setSearch] = useState(query)

  const filters = useMemo(
    () => ({ fuel, status, query, availability: onlyVerified ? ('verified' as const) : ('all' as const) }),
    [fuel, status, query, onlyVerified],
  )

  const prices = useFuelPrices(filters)
  const live = useFuelStatus(() => prices.retry())
  const now = Date.now()

  useDocumentTitle(
    pageTitle('Fuel Prices, Country by Country, With the Evidence'),
    'National petrol, diesel, LPG and kerosene prices for every country with a verifiable source, in local currency and USD, with the date each price took effect and how many independent sources agree.',
  )

  const update = (key: string, value: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (!value || value === 'all') next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  }

  const rows = prices.data ?? []
  const showEmpty = prices.status === 'ready' && rows.length === 0

  return (
    <>
      <section className="page-head">
        <h1>Fuel prices, by country</h1>
        <p className="page-lede">
          What a litre or a kilogram actually costs at the national level, in the currency it is set in and in
          dollars, with the date it took effect and the sources that agree on it. Where sources disagree, both
          figures are shown and neither is preferred silently.
        </p>
        <p className="page-meta">
          Country level only. No city or station prices, no averages across countries, and nothing published
          for a country until a source has published it.
        </p>
      </section>

      <FuelStats status={live.status} live={!live.error} />

      <section className="section fuel-section" aria-label="Fuel prices">
        <div className="fuel-toolbar">
          <div className="fuel-search">
            <label className="visually-hidden" htmlFor="fuel-search">
              Search countries
            </label>
            <input
              id="fuel-search"
              type="search"
              className="text-input"
              placeholder="Country name or ISO code"
              value={search}
              autoComplete="off"
              onChange={(event) => {
                setSearch(event.target.value)
                update('q', event.target.value.trim())
              }}
            />
          </div>

          <div className="fuel-selects">
            <label className="fuel-select">
              <span>Fuel</span>
              <select value={fuel} onChange={(event) => update('fuel', event.target.value)}>
                <option value="all">All fuels</option>
                {FUELS.map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="fuel-select">
              <span>Status</span>
              <select value={status} onChange={(event) => update('status', event.target.value)}>
                <option value="all">Any status</option>
                {STATUS_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {STATUS_COPY[key].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            className={onlyVerified ? 'chip is-on' : 'chip'}
            aria-pressed={onlyVerified}
            onClick={() => update('availability', onlyVerified ? 'all' : 'verified')}
          >
            Hide disputed and stale
          </button>
        </div>

        {prices.status === 'error' ? (
          <div className="state-note" role="alert">
            <span>{prices.error ?? 'Fuel prices could not be loaded.'}</span>
            <button type="button" className="link-button" onClick={prices.retry}>
              Try again
            </button>
          </div>
        ) : prices.status === 'loading' && !prices.data ? (
          <div className="sheet-skeleton" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <span key={row} className="skeleton-line" />
            ))}
            <span className="visually-hidden" role="status">
              Loading fuel prices
            </span>
          </div>
        ) : showEmpty ? (
          <p className="state-note">
            No price matches these filters yet. Clearing them shows everything that is published.
          </p>
        ) : (
          <>
            <FuelTable rows={rows} changed={prices.changed} now={now} />
            <p className="fuel-attribution">
              {rows.length} price{rows.length === 1 ? '' : 's'} shown. Data: OpenVan.camp (CC BY 4.0) for
              international coverage, OilPrices.pk (CC BY 4.0) and AutoOnes for Pakistan, traced to OGRA
              notifications. Each figure links to the source that published it.
            </p>
          </>
        )}
      </section>
    </>
  )
}
