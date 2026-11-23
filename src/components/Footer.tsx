import { Link } from 'react-router-dom'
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
            A reference tool, not a bank, broker or transfer service. Rates are indicative and published once a day.
          </p>
        </div>

        <nav className="footer-nav" aria-label="Footer">
          <p className="label">Pages</p>
          <Link to="/">Convert</Link>
          <Link to="/rates">Rates</Link>
          <Link to="/method">Method and sources</Link>
        </nav>

        <div className="footer-source">
          <p className="label">The data</p>
          <Link to="/method">One reference file a day</Link>
          <p className="footer-small">
            The file is cached in this browser for a few hours. Your pair and pinned codes are stored on this device.
            No account, no analytics.
          </p>
        </div>
      </div>
    </footer>
  )
}
