import { Link } from 'react-router-dom'
import { BRAND } from '../lib/brand'
import { COMMIT } from '../lib/build'
import { Logo } from './Logo'

export function Footer() {
  return (
    <footer className="footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <p className="footer-wordmark"><Logo size={24} /></p>
          <p className="footer-note">A reference tool, not a bank, broker or transfer service. Rates are indicative and dated once a day.</p>
          <p className="footer-small footer-open">
            <a href={BRAND.repo} target="_blank" rel="noreferrer noopener" className="footer-repo">
              <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="currentColor">
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8 8 0 0 0 8 0Z" />
              </svg>
              Open source, {BRAND.licence}
            </a>
          </p>
        </div>

        <nav className="footer-nav" aria-label="Footer">
          <p className="label">Pages</p>
          <Link to="/">Convert</Link><Link to="/rates">Rates</Link><Link to="/api">API docs</Link>
          <Link to="/method">Method and limits</Link><Link to="/faq">Questions</Link>
          <Link to="/sources">Sources</Link><Link to="/privacy">Privacy and data</Link><Link to="/terms">Terms</Link>
        </nav>

        <div className="footer-source">
          <p className="label">The rate</p>
          <Link to="/method">One reference rate a day</Link>
          <p className="footer-small">
            Refreshed whenever you open the site. Pair and pinned codes stay on this device. We also use Google Analytics
            to measure aggregate site use. <Link to="/privacy">What that means</Link>.
          </p>
          <p className="footer-small footer-build">Build {COMMIT}</p>
        </div>
      </div>
    </footer>
  )
}
