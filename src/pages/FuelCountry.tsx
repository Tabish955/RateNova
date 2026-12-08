import { Link, useParams } from 'react-router-dom'
import { FuelFlag } from '../components/fuel/FuelFlag'
import { PriceHistory } from '../components/fuel/PriceHistory'
import { StatusPill } from '../components/fuel/StatusPill'
import { useDisplayCurrency } from '../hooks/display-currency'
import { useFuelCountry, useFuelStatus } from '../hooks/fuel'
import { useRates } from '../hooks/data'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'
import { inDisplayCurrency } from '../lib/display-currency'
import { DEFINITION_COPY, localPrice, relativeTime, unitText, usdPrice, type CountryFuel } from '../lib/fuel/client'

/**
 * What a disputed figure's publisher is, without naming the publisher.
 *
 * The two figures are what a reader needs; who produced each one is recorded in the
 * API response and in the credits, not stamped across the page. The distinction that
 * survives here is the one that matters when sources disagree: whether the figure is
 * a government notification or somebody's report of one.
 */
function evidenceLabel(index: number, official: boolean): string {
  return `${official ? 'Official record' : 'Independent report'} ${index + 1}`
}

function Change({ price }: { price: CountryFuel }) {
  if (!price.previous) return <span className="fuel-change fuel-change--flat">No earlier price on record</span>
  const pct = price.previous.changePct
  const direction = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'
  const sign = pct > 0 ? '+' : ''
  return (
    <span className={`fuel-change fuel-change--${direction}`}>
      <span className="fuel-change-arrow" aria-hidden="true">
        {direction === 'up' ? '↑' : direction === 'down' ? '↓' : '→'}
      </span>
      {sign}
      {pct.toFixed(1)}% from {localPrice(price.previous.price, price.currency)}
      {price.previous.effectiveDate ? ` on ${price.previous.effectiveDate}` : ''}
    </span>
  )
}

export function FuelCountryPage() {
  const params = useParams()
  const code = (params.code ?? '').toUpperCase()
  const country = useFuelCountry(code)
  const live = useFuelStatus(() => country.retry())
  const payload = country.data
  const now = Date.now()

  // The second figure on each card is the reader's own currency. The sheet for that
  // currency is fetched once for the page and shared across every card.
  const { code: displayCode } = useDisplayCurrency()
  const displayRates = useRates(displayCode)
  const usdPerDisplay = displayRates.snapshot?.rates?.usd ?? null

  useDocumentTitle(
    pageTitle(payload ? `Fuel Prices in ${payload.countryName}` : 'Fuel Prices by Country'),
    payload
      ? `National fuel prices in ${payload.countryName}: petrol, diesel, LPG and more, in local currency and USD, with the date each price took effect and its source.`
      : 'National fuel prices by country.',
  )

  const prices = payload?.prices ?? []

  return (
    <>
      <section className="page-head fuel-head">
        <Link to="/fuel-prices" className="link-button fuel-back">
          ← All countries
        </Link>
        <h1 className="fuel-title">
          {code ? <FuelFlag code={code} size="lg" /> : null}
          <span>{payload?.countryName ?? code}</span>
          <span className="fuel-title-code">{code}</span>
        </h1>
        <p className="page-lede">
          National prices only: what the country sets or reports, not what one station charges. Each figure keeps
          the unit its source uses, which for gas is often the kilogram rather than the litre.
        </p>
        {payload?.exchange ? (
          <p className="page-meta">
            USD figures use the {payload.exchange.date ? `${payload.exchange.date} ` : ''}daily rate file, read{' '}
            {relativeTime(payload.exchange.fetchedAt, now)}. The fuel price and the exchange rate have separate
            dates because they come from different sources.
          </p>
        ) : null}
      </section>

      {country.status === 'error' && !payload ? (
        <div className="state-note" role="alert">
          <span>{country.error ?? 'This country could not be read.'}</span>
          <button type="button" className="link-button" onClick={country.retry}>
            Try again
          </button>
        </div>
      ) : !payload ? (
        <div className="sheet-skeleton" aria-hidden="true">
          {[0, 1, 2, 3].map((row) => (
            <span key={row} className="skeleton-line" />
          ))}
          <span className="visually-hidden" role="status">
            Loading prices
          </span>
        </div>
      ) : (
        <section className="fuel-country" aria-label={`Fuel prices in ${payload.countryName}`}>
          {prices.map((price) => (
            <article key={price.fuel} className="fuel-card">
              <header className="fuel-card-head">
                <div>
                  <h2 className="fuel-card-title">{price.fuelName}</h2>
                  <p className="fuel-card-sub">
                    {price.grade ? `${price.grade} · ` : ''}
                    {DEFINITION_COPY[price.definition]}
                  </p>
                </div>
                <StatusPill status={price.status} />
              </header>

              <div className="fuel-card-price">
                <span className="fuel-big num">{localPrice(price.price, price.currency)}</span>
                <span className="fuel-unit">per {unitText(price.unit)}</span>
                <span className="fuel-usd num">
                  {displayCode === price.currency
                    ? `${usdPrice(price.priceUsd)}${price.priceUsd === null ? '' : ' USD'}`
                    : (() => {
                        const converted = inDisplayCurrency(price.priceUsd, usdPerDisplay)
                        if (converted === null) return 'no exchange rate for this figure'
                        return `${localPrice(converted, displayCode)}, ${displayCode}`
                      })()}
                </span>
              </div>

              <Change price={price} />

              <dl className="fuel-facts">
                <div>
                  <dt>Effective</dt>
                  <dd>{price.effectiveDate ?? 'not stated by the source'}</dd>
                </div>
                <div>
                  <dt>Basis</dt>
                  <dd>{DEFINITION_COPY[price.definition]}</dd>
                </div>
                <div>
                  <dt>Checked</dt>
                  <dd>{relativeTime(price.verifiedAt, now)}</dd>
                </div>
                <div>
                  <dt>Confidence</dt>
                  <dd>{Math.round(price.confidence * 100)}%</dd>
                </div>
              </dl>

              {price.disputed && price.evidence && price.evidence.length > 1 ? (
                <div className="fuel-evidence" role="note">
                  <p className="fuel-evidence-title">Sources disagree</p>
                  <ul className="fuel-evidence-list">
                    {price.evidence.map((entry, index) => (
                      <li key={`${entry.source}-${entry.price}`}>
                        <span className="fuel-evidence-source">{evidenceLabel(index, entry.official)}</span>
                        <span className="num">
                          {localPrice(entry.price, entry.currency)} per {unitText(entry.unit)}
                        </span>
                        {entry.effectiveDate ? <span className="rate-soft">{entry.effectiveDate}</span> : null}
                      </li>
                    ))}
                  </ul>
                  <p className="fuel-evidence-note">
                    Both figures are shown as published. They are not averaged: an average of a regulator's
                    notification and an aggregator's estimate is a number neither of them published.
                  </p>
                </div>
              ) : null}

              <PriceHistory
                points={price.history}
                currency={price.currency}
                unit={price.unit}
                label={`${payload.countryName}, ${price.fuelName}`}
              />
            </article>
          ))}

          <section className="fuel-sources" aria-label="About these figures">
            <h2>About these figures</h2>
            <p className="fuel-note">
              A regulated price is a maximum ex-depot price set by the government: pumps far from a depot may add
              freight. A national average is a survey of what stations charge and will not match any single
              station. Figures are republished as published, never averaged across publishers, and their credits and
              licences are listed on the <Link to="/method">method page</Link>.{' '}
              {live.error ? 'Live updates are reconnecting; this page reloads prices on request.' : ''}
            </p>
          </section>
        </section>
      )}
    </>
  )
}
