import { useState } from 'react'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BRAND, pageTitle } from '../lib/brand'
import './ApiDocs.css'

const RATE_URL = 'https://ratenova.vercel.app/api/rates?base=USD&target=PKR'
const PAIR_URL = 'https://ratenova.vercel.app/api/rate?from=USD&to=PKR'

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // The endpoint remains selectable if clipboard permission is unavailable.
    }
  }
  return <button className="api-copy no-print" type="button" onClick={copy}>{copied ? 'Copied' : 'Copy URL'}</button>
}

function Endpoint({ method = 'GET', path, description, example }: { method?: string; path: string; description: string; example: string }) {
  return (
    <article className="api-endpoint">
      <div className="api-endpoint-top">
        <div><span className="api-method">{method}</span><code className="api-path">{path}</code></div>
        <CopyButton value={example} />
      </div>
      <p>{description}</p>
      <a className="api-example-link" href={example} target="_blank" rel="noreferrer noopener">Try this request <span aria-hidden="true">↗</span></a>
    </article>
  )
}

export function ApiDocsPage() {
  useDocumentTitle(pageTitle('Public Currency API Documentation'), 'Public RateNova currency rate API documentation: endpoints, parameters, responses, data source, limits and examples.')
  return (
    <article className="api-docs">
      <section className="page-head api-hero">
        <p className="api-eyebrow">PUBLIC API · NO API KEY</p>
        <h1>Currency data, ready to use.</h1>
        <p className="page-lede">Dated reference exchange rates in a small, public JSON API. Choose a single pair or retrieve the full rate table for a base currency.</p>
        <div className="api-hero-actions no-print">
          <a className="button button-primary" href={PAIR_URL} target="_blank" rel="noreferrer noopener">Try the API <span aria-hidden="true">↗</span></a>
          <button className="button button-secondary" type="button" onClick={() => window.print()}>Print / Save as PDF</button>
        </div>
        <p className="api-note">No registration or credential is required. Keep credentials out of public requests and browser code.</p>
        <div className="api-hero-foot"><span><i aria-hidden="true" /> Public JSON</span><span>HTTPS · GET</span><span>Rate-limited</span><span>No API key</span></div>
      </section>
      <nav className="api-toc no-print" aria-label="API documentation sections">
        <a href="#endpoints">Endpoints</a><a href="#parameters">Parameters</a><a href="#response">Response</a><a href="#upstream">Data sources</a><a href="#usage">Usage</a>
      </nav>

      <section className="api-section" id="endpoints">
        <div className="api-section-heading"><span>01</span><div><h2>RateNova endpoints</h2><p>Both return JSON over HTTPS and accept GET requests.</p></div></div>
        <Endpoint path="/api/rate?from=USD&to=PKR" description="The compact response for one currency pair. Accepts `from` and `to`; `base` and `target` are accepted as aliases. Add `fresh=1` to request a fresh upstream check." example={PAIR_URL} />
        <Endpoint path="/api/rates?base=USD&target=PKR" description="Returns the full table for `base`. The optional `target` adds a convenient single-pair rate. Add `fresh=1` to bypass the short-lived shared cache and ask the public mirrors now." example={RATE_URL} />
      </section>

      <section className="api-section" id="parameters">
        <div className="api-section-heading"><span>02</span><div><h2>Parameters and behavior</h2><p>Currency codes are case-insensitive; examples use ISO-style uppercase codes.</p></div></div>
        <div className="api-param-table" role="table" aria-label="Currency endpoint parameters">
          <div className="api-param-row api-param-head" role="row"><span role="columnheader">Parameter</span><span role="columnheader">Applies to</span><span role="columnheader">Meaning</span></div>
          <div className="api-param-row" role="row"><code>from</code><span> /api/rate</span><span>Base code for the pair, e.g. <code>USD</code>.</span></div>
          <div className="api-param-row" role="row"><code>to</code><span> /api/rate</span><span>Quote code for the pair, e.g. <code>PKR</code>.</span></div>
          <div className="api-param-row" role="row"><code>base</code><span> /api/rates</span><span>Base currency for the returned rate table. Defaults to <code>USD</code>.</span></div>
          <div className="api-param-row" role="row"><code>target</code><span>Either</span><span>Optional quote code. In <code>/api/rates</code>, adds a single-pair <code>rate</code> field.</span></div>
          <div className="api-param-row" role="row"><code>fresh=1</code><span>Either</span><span>Asks the upstream mirrors for a fresh check; response is not cached.</span></div>
        </div>
        <p className="api-caveat">These are reference rates, not guaranteed transaction, bank, card, or remittance prices. Files are published daily; a file may still be dated the previous day when today's has not appeared yet. Respect HTTP status codes and do not treat a missing rate as zero.</p>
      </section>

      <section className="api-section api-code-section" id="response">
        <div className="api-section-heading"><span>03</span><div><h2>Example response</h2><p>Compact pair response from <code>/api/rate</code>.</p></div></div>
        <pre className="api-code"><code>{`{
  "date": "2026-11-23",
  "rate": 278.42,
  "source": "jsDelivr",
  "fetchedAt": "2026-11-23T09:30:00.000Z",
  "upstreamUrl": "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@2026-11-23/v1/currencies/usd.json",
  "from": "usd",
  "to": "pkr",
  "today": "2026-11-23",
  "behind": false,
  "commit": "deployment identifier"
}`}</code></pre>
        <p className="api-footnote">Illustrative shape only; values, dates, and deployment identifiers change. The actual response is authoritative.</p>
        <dl className="api-response-fields">
          <div><dt><code>date</code></dt><dd>Publication date carried by the winning rate file (UTC calendar day).</dd></div>
          <div><dt><code>rate</code></dt><dd>Units of <code>to</code> per one unit of <code>from</code>; null if that code is not present.</dd></div>
          <div><dt><code>source</code> / <code>upstreamUrl</code></dt><dd>Public mirror that supplied the winning dated data and its exact file URL.</dd></div>
          <div><dt><code>fetchedAt</code> / <code>today</code></dt><dd>When RateNova checked and the server's current UTC date; use these with <code>behind</code> to interpret freshness.</dd></div>
        </dl>
        <p className="api-caveat"><code>/api/rates</code> returns these diagnostics plus <code>base</code>, optional <code>target</code> and <code>rate</code>, a complete <code>rates</code> object, per-mirror results in <code>mirrors</code>, and the mirror names checked in <code>checked</code>.</p>
        <div className="api-status-codes"><strong>HTTP responses</strong><span><code>200</code> success</span><span><code>400</code> invalid currency code</span><span><code>405</code> method other than GET/HEAD</span><span><code>429</code> rate limit; wait for <code>Retry-After</code></span><span><code>502</code> no upstream mirror answered</span></div>
      </section>

      <section className="api-section" id="upstream">
        <div className="api-section-heading"><span>04</span><div><h2>Public upstream files</h2><p>RateNova compares these public, keyless mirrors of the same dated currency dataset. They are not private services.</p></div></div>
        <div className="api-upstream-list">
          <a href="https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json" target="_blank" rel="noreferrer noopener"><strong>jsDelivr</strong><code>cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json</code></a>
          <a href="https://latest.currency-api.pages.dev/v1/currencies/usd.json" target="_blank" rel="noreferrer noopener"><strong>Cloudflare Pages</strong><code>latest.currency-api.pages.dev/v1/currencies/usd.json</code></a>
          <a href="https://unpkg.com/@fawazahmed0/currency-api@latest/v1/currencies/usd.json" target="_blank" rel="noreferrer noopener"><strong>unpkg</strong><code>unpkg.com/@fawazahmed0/currency-api@latest/v1/currencies/usd.json</code></a>
        </div>
        <p className="api-caveat">The public directory of currency codes and display names is available from each mirror at <code>/v1/currencies.json</code>. For exchange rates, replace <code>usd</code> in the path with the lowercase base code, for example <code>/v1/currencies/eur.json</code>. For a fixed release, replace <code>latest</code> with its published date (for example <code>@2026-11-23</code> on jsDelivr); the dataset's own <code>date</code> field remains the source of truth.</p>
        <p className="api-caveat">Upstream `latest` aliases can lag behind. For reproducible results, use the date in the JSON response to request a dated file. The API's `source` and `upstreamUrl` fields identify the winning public mirror.</p>
      </section>

      <section className="api-section api-usage" id="usage">
        <div className="api-section-heading"><span>05</span><div><h2>Use and attribution</h2><p>Built for transparent, modest public use.</p></div></div>
        <ul>
          <li>No API key, account, or secret is needed.</li>
          <li>Responses include the source date and mirror so clients can display freshness accurately.</li>
          <li>Standard requests: at most <strong>30 per minute and 1,000 per day</strong> per caller. Requests with <code>fresh=1</code> also have a tighter cap of <strong>5 per minute and 100 per day</strong>.</li>
          <li>Exceeding a cap returns <code>429 Too Many Requests</code> with <code>Retry-After</code> in seconds. Cache results and back off rather than retrying in a tight loop.</li>
          <li>These application counters are per IP and per running function instance; serverless instances can scale or restart, so this is a best-effort application guard, not an account-level or global quota.</li>
          <li>Please cache responses where appropriate, identify RateNova in your application, and link to <a href={`https://${BRAND.site}/api`}>{BRAND.site}/api</a>.</li>
          <li>Do not represent reference rates as guaranteed executable quotes.</li>
        </ul>
        <p className="api-source-credit">Data: <a href="https://github.com/fawazahmed0/currency-api" target="_blank" rel="noreferrer noopener">currency-api by fawazahmed0</a>. See its repository for the dataset's terms and currency coverage.</p>
      </section>

      <footer className="api-doc-footer"><span>RateNova · Public API documentation · {BRAND.site}/api</span><button className="button button-secondary no-print" type="button" onClick={() => window.print()}>Print / Save as PDF</button></footer>
    </article>
  )
}
