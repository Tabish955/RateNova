import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'

export function PrivacyPage() {
  useDocumentTitle(
    pageTitle('Privacy and Data'),
    'What this site stores, what a request carries, and what reaches Google Analytics and the AI service.',
  )

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Privacy and data</h1>
        <p className="page-lede">
          This page explains what is stored on your device and what limited usage data is collected through Google Analytics.
        </p>
      </section>

      <section className="section prose-grid">
        <h2>What stays on your device</h2>
        <div>
          <p>
            The pair you last looked at, any codes you pinned, your light or dark choice, the weight unit you picked for
            a metal, and the last rate you saw. All of it sits in this browser's local storage and can be removed by clearing this site's data.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Google Analytics</h2>
        <div>
          <p>
            We use Google Analytics 4 to understand aggregate website usage, such as page visits and general interaction with the site.
            Google Analytics may collect and process data including IP-derived approximate location, browser and device information,
            usage events, and identifiers associated with browser cookies. This information is used to measure and improve the site.
          </p>
          <p>
            Google processes this analytics data under Google's own privacy terms. You can limit collection by using a browser
            or network ad blocker, adjusting cookie or privacy settings, or using Google's opt-out tools.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>What a request carries</h2>
        <div>
          <p>
            Hosting and rate requests carry standard IP address and browser details. The written insight panel sends the pair,
            range and daily figures to this site's own function, which may pass those figures to Groq. It sends no account,
            history or local preference, and analytics does not receive the conversion figures.
          </p>
        </div>
      </section>

      <section className="section prose-grid">
        <h2>Questions and removal</h2>
        <div>
          <p>
            To remove local settings, clear this site's data in your browser. Analytics is handled separately through your browser,
            ad blockers, privacy tools, or Google's controls.
          </p>
          <p className="prose-small">
            The <Link to="/method" className="text-link">method page</Link> explains what the numbers mean. This page was last updated on 9 December 2026.
          </p>
        </div>
      </section>
    </article>
  )
}
