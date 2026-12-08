import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'

export function MethodPage() {
  useDocumentTitle(pageTitle('How Every Rate Is Read'), 'How the rates are read, what they mean, and what this site does with your browser.')

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Method and limits</h1>
        <p className="page-lede">
          A reference rate is only useful if you know what it is, when it is from, and what it cannot tell you. This
          page states all three.
        </p>
      </section>

      <section className="section prose-grid">
        <h2>One rate a day, stated with its date</h2>
        <div>
          <p>
            Every figure on the site is a daily reference rate: one number per pair, stamped with the day it belongs
            to. Nothing here is a live quote, and nothing is modelled or smoothed into shape.
          </p>
          <p>
            Today comes from this site's own server rather than from your device, so a phone or laptop with the
            wrong date cannot make yesterday's file look like today's. When the newest published day is behind
            yours — a morning before the day's figure exists, a weekend, a holiday — the desk says which day it
            is showing instead of implying it is today's.
          </p>
          <p>
            The day's own file is not published at midnight. Measured over the sixty published days to 27 Nov
            2026, it appeared a quarter of the time by 05:03 UTC, most often around 05:32, nine days in ten by
            07:02, and as late as 09:23. In Pakistan that is 10:03 to 12:02, usually about 10:32. Before it
            lands, yesterday's file is genuinely the newest one published, and the desk says so rather than
            guessing — then adds when the next one is expected, in your own time, on a clock taken from this
            site rather than from your device. That is why a figure can change in the middle of the morning with
            nothing having gone wrong.
          </p>
          <p>
            Each refresh asks the day's own dated file from three independent mirrors of the published package —
            jsDelivr, the project's Cloudflare host, and unpkg — and from this site's own endpoint, all at once,
            then keeps whichever reply carries the latest date inside it. The first answer to arrive is never
            trusted on its own: an alias like "latest" is resolved and cached at the edge, so a single mirror can
            still be handing out yesterday's file hours after today's exists. Beside the date the desk prints
            when it last looked — "checked just now", then "checked 8 min ago" — the mirror that answered, and a
            link to the raw check, which lists what every mirror said.
          </p>
          <p>
            That last link is worth knowing about: <code>/api/rates?base=USD&amp;target=PKR</code> is a plain page
            of JSON. It opens with a sentence naming the pair, the figure, the day the file belongs to and the
            minute we looked, then the whole table, then one line per mirror with its status, its date and how
            long it took, and the deploy the check ran on. Nothing in it is cached. Anyone who doubts a figure
            can open it in a tab and read the working. The same check for a single pair, in five
            fields, is <code>/api/rate?from=USD&amp;to=PKR</code>.
          </p>
          <p>
            A page left open does not wait for a refresh. One held request asks the mirrors for the day after
            the one on screen — a file that does not exist yet, so the answer is a miss in milliseconds until
            the publisher writes it — and the moment one of them has it, the table on screen is replaced, the
            date line and the figure moving together. Each probe carries a cache buster, so an edge holding
            yesterday's miss cannot hide today's file, and an idle tab costs one request every twenty seconds
            rather than one a second.
          </p>
          <p>
            A conversion is one multiplication. The day's rate for the pair is applied to the amount you type: no
            spread is added, no fee is added, and nothing is rounded beyond the digits you can see.
          </p>
          <p>
            The chart is the same idea over time, one point per day. Days without a figure are skipped, and the
            caption says so when a long range samples every second or fourth day.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Metals are priced by weight</h2>
        <div>
          <p>
            Gold, silver, platinum and palladium are quoted per troy ounce, which is 31.103 grams. Most people do not
            buy an ounce, so the converter lets either side of a metal pair be counted in grams, kilograms, tola,
            masha or ratti. One tola is 11.6638 grams, one masha is a twelfth of a tola, and one ratti is a
            ninety-sixth.
          </p>
          <p>
            Changing the unit changes the amount, never the rate: the converter still shows the per-ounce quote
            underneath, so the two can be checked against each other.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What the number is, and is not</h2>
        <div>
          <p>
            It is a reference rate for the day. Treat it as a neutral baseline for budgeting, invoicing, or checking an
            offer. A provider's own mid-market quote should land close to it, and a wide gap between the two is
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
            The site is static: pages and assets are served as files. There is no account, no analytics script, and no
            tracking parameter on any request.
          </p>
          <ul className="prose-list">
            <li>Your pair, your pinned codes, the light or dark choice, and the weight unit for each metal side.</li>
            <li>The last rate you looked at, so the converter can tell you how far a pair has moved since.</li>
            <li>Recent daily rates and short chart series, so flipping between pairs or ranges feels instant.</li>
          </ul>
          <p>
            All of it lives in local storage and can be cleared by clearing site data. Opening the site always asks
            for the day's rate again; the stored copy is only used when a request fails. Like any website, the
            requests behind a refresh carry your IP address and user agent.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>When a number looks wrong</h2>
        <div>
          <p>
            Check the date first. Yesterday's rate will look stale next to a live terminal. Then check the code: some
            assets use short symbols that look like currency codes, and a metal is per troy ounce unless you pick
            another weight.
          </p>
          <p>
            If a figure itself looks wrong, it will be replaced when the next daily rate lands, and the date beside it
            will move with it.
          </p>
        </div>
      </section>

      <section className="section prose-grid" id="fuel-credits">
        <h2>Fuel data credits</h2>
        <div>
          <p>
            Fuel prices are republished from open data sets that require attribution, and this is where that
            attribution lives. The fuel pages themselves carry the figures and the evidence behind them, not a list of
            upstream services.
          </p>
          <ul className="prose-list">
            <li>
              <a className="text-link" href="https://openvan.camp" target="_blank" rel="noreferrer noopener">
                OpenVan.camp open fuel price API
              </a>{' '}
              (CC BY 4.0): international coverage.
            </li>
            <li>
              <a className="text-link" href="https://oilprices.pk/fuel-price-api-pakistan" target="_blank" rel="noreferrer noopener">
                OilPrices.pk fuel price API
              </a>{' '}
              (CC BY 4.0): Pakistan, transcribed from OGRA notifications.
            </li>
            <li>
              <a className="text-link" href="https://autoones.com/fuel-prices-api" target="_blank" rel="noreferrer noopener">
                AutoOnes fuel prices API
              </a>{' '}
              (free to use): Pakistan, corroboration only, never averaged with another source.
            </li>
            <li>
              <a className="text-link" href="https://www.ogra.org.pk/price-publications" target="_blank" rel="noreferrer noopener">
                OGRA price publications
              </a>
              : the authority of record for Pakistan. Linked, never parsed.
            </li>
          </ul>
          <p>
            Each figure keeps the licence of the source it came from, and every API response names that source in its
            own fields, so a reader who needs the provenance can still get it programmatically.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Credits</h2>
        <div>
          <p>
            The interface, currency marks, lookup code and charts are part of this project. Flag artwork and coin marks
            are credited in the repository, along with the licences of the typefaces used here.
          </p>
        </div>
      </section>
    </article>
  )
}
