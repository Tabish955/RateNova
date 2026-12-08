import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BRAND, pageTitle } from '../lib/brand'

/**
 * Terms, kept to what this site can actually promise.
 *
 * A template here would be worse than nothing: clauses about accounts and subscriptions
 * describe a product this is not. These are the four things a reader could reasonably
 * rely on, stated as plainly as the method page states the data.
 */
export function TermsPage() {
  useDocumentTitle(
    pageTitle('Terms of Use'),
    'What this site promises, what it does not, who owns the data, and the one thing you should not do with a reference rate.',
  )

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Terms of use</h1>
        <p className="page-lede">
          Short, because there is no account to agree to and nothing to unsubscribe from. These are the terms the site
          can actually keep.
        </p>
      </section>

      <section className="section prose-grid">
        <h2>What this is</h2>
        <div>
          <p>
            {BRAND.name} is a free reference tool. It shows dated daily exchange rates and national fuel prices, each
            with the source and the date behind it. It is not a bank, a broker, a money transfer service or a currency
            exchange, and it does not execute or settle anything.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Not financial advice, and not a quote</h2>
        <div>
          <p>
            A reference rate is an indicative figure published for a day. It is not the rate you will be offered, and it
            is not a promise that any institution will trade at it. A national fuel price is what a country sets or
            reports, not what one station charges: pumps far from a depot may add freight, and a national average will
            not match any single forecourt.
          </p>
          <p>
            Do not make a payment, a contract or a tax filing on the strength of a figure here. Ask the institution or
            the regulator that will actually settle it.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Accuracy, plainly</h2>
        <div>
          <p>
            Figures are republished as published and are never averaged across publishers or adjusted to look current.
            Where a source states an effective date, that date is shown. Where verification is incomplete, the page says
            so rather than implying a confidence it has not earned.
          </p>
          <p>
            The site is provided as it is. Sources go offline, publishers change formats, and a day can be missing. If
            you find a figure that is wrong, the fastest route to a fix is an issue on the repository named in the{' '}
            <Link to="/method">method page</Link>.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Who owns the numbers</h2>
        <div>
          <p>
            Not this site. Each source has its own licence and the method page lists them, alongside the credit the
            source asks for. The API is free to call and asks for a credit; that is a courtesy this site extends, not a
            licence it can grant for someone else&rsquo;s data. Read the source licence before republishing a figure.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Use of the site</h2>
        <div>
          <p>
            Read it, link to it, quote a figure with the date and the source attached. Do not present it as your own
            rate sheet, hammer the API past its published limits, or use it to imply an endorsement that does not
            exist. Nothing here is stored about you: <Link to="/privacy">the privacy page</Link> says exactly what a
            request carries.
          </p>
        </div>
      </section>
    </article>
  )
}
