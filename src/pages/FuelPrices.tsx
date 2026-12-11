import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CountryTable } from '../components/fuel/CountryTable'
import { FuelStats } from '../components/fuel/FuelStats'
import { useFuelCountries, useFuelStatus } from '../hooks/fuel'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'
import { fold } from '../lib/fuel/countries'
import { FUELS } from '../lib/fuel/fuels'
import { STATUS_COPY } from '../lib/fuel/client'

const EVIDENCE_ORDER = ['official', 'corroborated', 'single'] as const

export function FuelPricesPage() {
  const [params, setParams] = useSearchParams()
  const fuel = params.get('fuel') ?? 'all'
  const evidence = params.get('evidence') ?? 'all'
  const query = params.get('q') ?? ''
  const onlyVerified = params.get('availability') === 'verified'
  const [search, setSearch] = useState(query)
  const [starred, setStarred] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('rn.fuel-starred') ?? '[]') as string[] } catch { return [] }
  })
  const [notice, setNotice] = useState('')

  const countries = useFuelCountries()
  const live = useFuelStatus(() => countries.retry())

  const toggleStar = (code: string) => {
    setStarred((current) => {
      const next = current.includes(code) ? current.filter((item) => item !== code) : [...current, code]
      try { localStorage.setItem('rn.fuel-starred', JSON.stringify(next)) } catch { /* Keep the current page usable if storage is unavailable. */ }
      return next
    })
  }

  useEffect(() => {
    if (!countries.changed.size || !starred.length) return
    const changedStarred = [...countries.changed.keys()].filter((code) => starred.includes(code))
    if (!changedStarred.length) return
    const names = changedStarred.map((code) => countries.data?.find((row) => row.code === code)?.name ?? code)
    const message = `New fuel prices arrived for ${names.join(', ')}.`
    setNotice(message)
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Fuel price update', { body: message, tag: 'fuel-price-update' })
    }
  }, [countries.changed, countries.data, starred])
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

  // Filtering is local: the whole grouped list is already in memory, so a keystroke
  // costs nothing and a thousand visitors typing cost a thousand nothing.
  const rows = useMemo(() => {
    const needle = fold(search)
    return (countries.data ?? []).filter((row) => {
      if (fuel !== 'all' && !row.fuelKeys.includes(fuel)) return false
      if (evidence !== 'all' && row.best !== evidence) return false
      if (onlyVerified && (row.best === 'disputed' || row.best === 'stale')) return false
      if (needle && !fold(row.code).includes(needle) && !fold(row.name).includes(needle)) return false
      return true
    })
  }, [countries.data, evidence, fuel, onlyVerified, search])

  const total = countries.data?.length ?? 0
  const showEmpty = countries.status === 'ready' && rows.length === 0

  return (
    <>
      <section className="page-head">
        <h1>Fuel prices, by country</h1>
        <p className="page-lede">
          What a litre or a kilogram actually costs at the national level, in the currency it is set in and in
          dollars, with the date it took effect and how many independent sources agree on it. One row per country;
          open it for every grade it publishes. Where sources disagree, both figures are shown and neither is
          preferred silently.
        </p>
        <p className="page-meta">
          Country level only. No city or station prices, no averages across countries, and nothing published
          for a country until a source has published it.
        </p>
      </section>

      <FuelStats status={live.status} live={!live.error} />

      <section className="fuel-alert-settings" aria-label="Fuel price alerts">
        <div><strong>Follow countries</strong><span>Star countries below to watch their price updates. Your list stays on this device.</span></div>
        {'Notification' in window ? (
          <button type="button" className="chip" onClick={async () => {
            const result = await Notification.requestPermission()
            setNotice(result === 'granted' ? 'Device notifications are enabled while RateNova is open.' : 'Notifications were not enabled. Updates will appear here while you are viewing fuel prices.')
          }}>Enable device notifications</button>
        ) : null}
      </section>
      {notice ? <p className="fuel-update-notice" role="status">{notice}</p> : null}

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
              <span>Best evidence</span>
              <select value={evidence} onChange={(event) => update('evidence', event.target.value)}>
                <option value="all">Any status</option>
                {EVIDENCE_ORDER.map((key) => (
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
            title="Hide countries whose best evidence is disputed or stale."
            onClick={() => update('availability', onlyVerified ? 'all' : 'verified')}
          >
            Hide disputed and stale
          </button>
        </div>

        {countries.status === 'error' ? (
          <div className="state-note" role="alert">
            <span>{countries.error ?? 'Fuel prices could not be loaded.'}</span>
            <button type="button" className="link-button" onClick={countries.retry}>
              Try again
            </button>
          </div>
        ) : countries.status === 'loading' && !countries.data ? (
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
            No country matches these filters yet. Clearing them shows everything that is published.
          </p>
        ) : (
          <>
            <CountryTable rows={rows} changed={countries.changed} now={now} starred={starred} onToggleStar={toggleStar} />
            <p className="fuel-attribution">
              {rows.length === total
                ? `${total} ${total === 1 ? 'country' : 'countries'} shown.`
                : `${rows.length} of ${total} countries shown.`}{' '}
              Each figure is a national price as published, kept in the currency and unit the publisher states.
              Open a country for every grade, the change against its previous price, and its history. Credits and
              licences for the open data sets behind these figures are on the{' '}
              <Link to="/method">method page</Link>.
            </p>
          </>
        )}
      </section>
    </>
  )
}
