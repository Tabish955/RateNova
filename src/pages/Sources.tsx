import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { pageTitle } from '../lib/brand'

/**
 * The source registry, as a page.
 *
 * Three groups, in this order and for a reason: what we actually read, what we have
 * documented but do not read, and what a key or a permission currently blocks. A reader
 * deciding whether to trust a figure needs that difference more than they need a list of
 * every regulator whose website mentions fuel.
 */

type Row = {
  id: string
  name: string
  countryCode: string | null
  category: string
  coverage: string
  sourceUrl: string
  fuels: string | null
  priceDefinition: string | null
  updateFrequency: string | null
  licence: string | null
  status: 'live' | 'documented' | 'blocked' | 'retired'
  statusNote: string | null
  integrated: boolean
}

type Payload = {
  registry?: {
    sources: Row[]
    coverage: { integrated: number; byCategory: Record<string, number>; countriesCovered: number }
  }
}

const CATEGORY_MEANING: Record<string, string> = {
  A: 'government publishes it',
  B: 'government publishes it, an outside party collects or transcribes',
  C: 'authorised station-level feed',
  D: 'independent corroboration',
  E: 'one private aggregator',
}

const GROUP_TITLE: Record<string, string> = {
  live: 'Read on every sweep',
  documented: 'Documented, not yet read',
  blocked: 'Blocked by a key or a permission',
  retired: 'Retired',
}

export function SourcesPage() {
  useDocumentTitle(
    pageTitle('Where Every Price Comes From'),
    'The source registry: every government, regulator and aggregator behind the fuel prices, which of them are actually read, and which are only documented.',
  )

  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; data?: Payload }>({ status: 'loading' })

  useEffect(() => {
    let alive = true
    fetch('/api/v1/fuel-prices/types?registry=1')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: { data: Payload }) => {
        if (alive) setState({ status: 'ready', data: body.data })
      })
      .catch(() => {
        if (alive) setState({ status: 'error' })
      })
    return () => {
      alive = false
    }
  }, [])

  const rows = state.data?.registry?.sources ?? []
  const summary = state.data?.registry?.coverage
  const groups: Array<[Row['status'], Row[]]> = ['live', 'documented', 'blocked', 'retired'].map((status) => [
    status as Row['status'],
    rows.filter((row) => row.status === status && (status !== 'live' || row.integrated)),
  ])

  return (
    <article className="prose">
      <section className="page-head">
        <h1>Sources</h1>
        <p className="page-lede">
          Every fuel price on this site is one source&rsquo;s reading, and this page names it. What we actually read,
          what we have only documented, and what a key currently blocks are three different things, so they are listed
          as three different things.
        </p>
        {summary ? (
          <p className="page-meta">
            {summary.integrated} sources read on every sweep, covering {summary.countriesCovered} countries directly.
            The rest of the world&rsquo;s {Object.keys(CATEGORY_MEANING).length > 0 ? 'coverage' : ''} comes from the
            aggregator named below.
          </p>
        ) : null}
      </section>

      {state.status === 'error' ? (
        <section className="section">
          <div className="state-note" role="alert">
            The registry could not be read. The <Link to="/method">method page</Link> lists the sources behind the
            figures in the meantime.
          </div>
        </section>
      ) : state.status === 'loading' ? (
        <section className="section sheet-skeleton" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((row) => (
            <span key={row} className="skeleton-line" />
          ))}
          <span className="visually-hidden" role="status">
            Loading sources
          </span>
        </section>
      ) : (
        groups.map(([status, list]) =>
          list.length === 0 ? null : (
            <section className="section" key={status} aria-labelledby={`sources-${status}`}>
              <h2 id={`sources-${status}`}>{GROUP_TITLE[status]}</h2>
              <table className="sheet fuel-table sources-table">
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Definition</th>
                    <th scope="col">Update</th>
                    <th scope="col">Licence</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((row) => (
                    <tr key={row.id}>
                      <th scope="row" className="row-name">
                        <a href={row.sourceUrl} rel="noreferrer noopener" target="_blank">
                          {row.name}
                        </a>
                        <span className="rate-soft">
                          {row.countryCode ?? 'Worldwide'}
                          {row.fuels ? ` · ${row.fuels}` : ''}
                        </span>
                        {row.statusNote ? <span className="sources-note">{row.statusNote}</span> : null}
                      </th>
                      <td>
                        <span className="sources-cat" title={CATEGORY_MEANING[row.category]}>
                          {row.category}
                        </span>
                        <span className="rate-soft"> {CATEGORY_MEANING[row.category]}</span>
                      </td>
                      <td>{row.priceDefinition ?? '—'}</td>
                      <td>{row.updateFrequency ?? '—'}</td>
                      <td>{row.licence ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ),
        )
      )}

      <section className="section prose-grid">
        <h2>What the letters mean</h2>
        <div>
          <p>
            <strong>A</strong> means a government or regulator publishes the price itself. <strong>B</strong> means a
            government publishes the figure but an outside party collects the observations or transcribes the notice,
            which is why a price can be the government&rsquo;s and the pipeline still not be. <strong>C</strong> is an
            authorised station-level feed, where any national figure would be ours and would be labelled as calculated.{' '}
            <strong>D</strong> is an independent source kept to check an official one, and <strong>E</strong> is one
            private aggregator with nothing to check it against.
          </p>
          <p>
            A country can have a trustworthy price and a weak category. The two are shown separately rather than
            collapsed into one word, because &ldquo;verified&rdquo; that means either thing means nothing.
          </p>
        </div>
      </section>
    </article>
  )
}
