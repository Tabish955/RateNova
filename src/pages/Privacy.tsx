import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'

export function PrivacyPage() {
  useDocumentTitle(
    pageTitle('Privacy and Data'),
    'What this site stores, what a request carries, and what reaches the AI service. Short, because there is very little.',
  )

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Privacy and data</h1>
        <p className="page-lede">
          A short page, because the site collects almost nothing. There is no account, no sign-in and no cookie banner
          to dismiss.
        </p>
      </section>

      <section className="section prose-grid">
        <h2>What stays on your device</h2>
        <div>
          <p>
            The pair you last looked at, any codes you pinned, your light or dark choice, the weight unit you picked for
            a metal, and the last rate you saw. That last one is what lets the desk say how far a pair has moved since
            your previous visit.
          </p>
          <p>
            All of it sits in this browser&rsquo;s local storage. None of it is uploaded, and clearing site data removes
            it completely. Opening the site without it works exactly the same, just with fewer conveniences.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What a request carries</h2>
        <div>
          <p>
            Like any website, the request that delivers this page carries your IP address and your browser&rsquo;s
            details to the host serving the files. Asking for the day&rsquo;s rate carries the same two things to the
            service that answers it. Nothing is added to identify you: no tracking parameter, no cookie, no device
            fingerprint.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>The written insight under the chart</h2>
        <div>
          <p>
            The panel sends the pair, the range you picked and the daily figures to this site&rsquo;s own function. That
            function may pass the pair and those figures to a third-party AI service (Groq) to write two sentences. The
            figures are the only thing shared: the request carries no account, no identifier and no history, and the
            answer is not stored against you.
          </p>
          <p>
            If no model key is configured, no call is made at all and the panel prints the sentence it can work out from
            the same numbers.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What is not collected</h2>
        <div>
          <p>
            No analytics, no advertising, no tracking pixels, no session recording and no third-party scripts. Nothing
            you type is sent anywhere except the figures needed for the conversion you asked for. Nothing is sold,
            because nothing is gathered.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Questions and removal</h2>
        <div>
          <p>
            To remove everything the site keeps, clear this site&rsquo;s data in your browser. For anything else, open
            an issue on the project&rsquo;s repository, which is the same address used for security reports.
          </p>
          <p className="prose-small">
            The <Link to="/method" className="text-link">method page</Link> explains what the numbers mean. This page was
            last updated on 23 November 2026.
          </p>
        </div>
      </section>
    </article>
  )
}
