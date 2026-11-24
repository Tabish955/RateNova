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
            Each refresh asks both mirrors of the published files and keeps the newer answer, so one mirror
            being slow cannot leave the page a day behind. Beside the date the desk prints when it last looked
            — "checked just now", then "checked 8 min ago" — and if a refresh fails it says that too, rather
            than passing an old figure off as a current one.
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
