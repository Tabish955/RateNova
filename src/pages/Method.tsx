import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BRAND } from '../lib/brand'

export function MethodPage() {
  useDocumentTitle(`Method and sources · ${BRAND.name}`, 'How the rates are read, what they mean, and what this site does with your browser.')

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Method and sources</h1>
        <p className="page-lede">
          A reference rate is only useful if you know where it came from and when. This page states both, plus the
          things the number cannot tell you.
        </p>
      </section>

      <section className="section prose-grid">
        <h2>One file a day, read as it is</h2>
        <div>
          <p>
            The rates come from{' '}
            <a href={BRAND.source.url} target="_blank" rel="noreferrer">
              {BRAND.source.label}
            </a>
            , an open project that publishes a JSON file for each base currency once a day. Its README states 200+
            codes including cryptocurrencies and metals, updated daily. We read that file and nothing else.
          </p>
          <p>
            A conversion is one lookup: take the file published for the base currency, read the entry for the target,
            multiply. No blending of providers, no interpolation, no smoothing. When the file says 23 November 2026,
            that date is what the converter prints.
          </p>
          <p>
            The chart is assembled from the same project one file per day. Days that were never published are skipped,
            and the caption says so when a long range samples every second or fourth day.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What the number is, and is not</h2>
        <div>
          <p>
            It is a reference rate for the day. Treat it as a neutral baseline for budgeting, invoicing, or checking
            an offer. A provider's own mid-market quote should land close to it, and a wide gap between the two is
            usually the spread you are being charged.
          </p>
          <p>
            It is not a quote you can trade at. Banks, card networks, and exchange counters apply spreads and fees on
            top, and the price you get depends on the hour, the amount, and the provider. If you are sending money, ask
            that provider for its all-in rate before you decide.
          </p>
          <p>
            Nothing here is financial advice, and this site does not move money. It has no accounts, no payment
            details, and no referral links.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What is stored in your browser</h2>
        <div>
          <p>
            The site is static: the files are served as they are, there is no application server of ours in the
            middle of a rate request, and there is no analytics script on the page.
          </p>
          <ul className="prose-list">
            <li>Your pair, your pinned codes, and the light or dark choice, so they survive a reload.</li>
            <li>Recently published rate files, so a repeat visit does not re-download the same day's data.</li>
            <li>Short chart series, so switching ranges is instant.</li>
          </ul>
          <p>
            All of it lives in local storage and can be cleared by clearing site data. The rate files are fetched
            directly from a public CDN, so that CDN sees your IP address and user agent like any other web request. We
            do not add tracking parameters to the request.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>When a number looks wrong</h2>
        <div>
          <p>
            Check the date first. A file published yesterday will look stale next to a live terminal. Then check the
            code: some assets use short symbols that look like currency codes, and a metal is priced per ounce, not per
            unit of currency.
          </p>
          <p>
            If the published file itself looks wrong, the correction belongs upstream, with the project that publishes
            it. The converter will show the corrected value as soon as the next daily file carries it.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Credit</h2>
        <div>
          <p>
            Rates: <a href={BRAND.source.url} target="_blank" rel="noreferrer">{BRAND.source.label}</a>. The interface,
            lookup code and charts are part of this repository. Names and codes belong to the published file, which is
            distributed under its own licence.
          </p>
        </div>
      </section>
    </article>
  )
}
