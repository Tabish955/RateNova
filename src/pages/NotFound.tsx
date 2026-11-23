import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BRAND } from '../lib/brand'

export function NotFoundPage() {
  useDocumentTitle(`Page not found · ${BRAND.name}`)

  return (
    <section className="page-head">
      <h1>That page is not here</h1>
      <p className="page-lede">
        The converter, the full rate sheet and the method page are the only pages on this site. Nothing was moved
        somewhere more clever.
      </p>
      <p className="page-meta">
        <Link to="/" className="text-link">
          Back to the converter
        </Link>
      </p>
    </section>
  )
}
