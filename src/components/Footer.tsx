import { Link } from 'react-router-dom'
import { COMMIT } from '../lib/build'
import { Logo } from './Logo'

export function Footer() {
  return (
    <footer className="footer">
      <div className="shell footer-inner">
        <div className="footer-brand">
          <p className="footer-wordmark">
            <Logo size={24} />
          </p>
          <p className="footer-note">
            A reference tool, not a bank, broker or transfer service. Rates are indicative and dated once a day.
          </p>
        </div>

        <nav className="footer-nav" aria-label="Footer">
          <p className="label">Pages</p>
          <Link to="/">Convert</Link>
          <Link to="/rates">Rates</Link>
          <Link to="/method">Method and limits</Link>
          <Link to="/faq">Questions</Link>
          <Link to="/sources">Sources</Link>
          <Link to="/privacy">Privacy and data</Link>
          <Link to="/terms">Terms</Link>
        </nav>

        <div className="footer-source">
          <p className="label">The rate</p>
          <Link to="/method">One reference rate a day</Link>
          <p className="footer-small">
            Refreshed whenever you open the site. Your pair and pinned codes are stored on this device. No account, no
            analytics. <Link to="/privacy">What that means</Link>.
          </p>
          {/* Which deploy is on screen. If this does not match the release you were
              told about, the browser is showing an older build. */}
          <p className="footer-small footer-build">Build {COMMIT}</p>
        </div>
      </div>
    </footer>
  )
}
