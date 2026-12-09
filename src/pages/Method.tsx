import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BRAND, pageTitle } from '../lib/brand'

export function MethodPage() {
  useDocumentTitle(pageTitle('Method and Limits'), 'How this site reads rates, stores settings, and measures aggregate usage.')

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Method and limits</h1>
        <p className="page-lede">How the figures are read and what they can and cannot tell you.</p>
      </section>

      <section className="section prose-grid">
        <h2>Open source</h2>
        <div>
          <p>
            The whole site is open source under the {BRAND.licence} licence: the converter, the rate readers, the fuel
            pipeline, the spreadsheet parser that reads the European Commission's bulletin, and the tests that hold all
            of it to the claims on this page. Nothing here is a trade secret, and nothing about the numbers should have
            to be taken on trust.
          </p>
          <p>
            The code is at {''}
            <a className="text-link" href={BRAND.repo} target="_blank" rel="noreferrer noopener">
              github.com/Tabish955/CurrencyConverter
            </a>
            . If a figure is wrong, or a source has changed its shape, an issue there is the fastest route to a fix —
            and a pull request is welcome.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What is stored and measured</h2>
        <div>
          <p>
            Pair selections and display preferences are stored in local storage. Google Analytics 4 is used to measure
            aggregate page visits and interactions. It may process browser, device and approximate location information.
          </p>
          <p>
            Clearing this site's local data removes its preferences. Separate browser or Google controls may be used to limit analytics.
          </p>
          <p><Link to="/privacy" className="text-link">Read the privacy policy</Link>.</p>
        </div>
      </section>
    </article>
  )
}
