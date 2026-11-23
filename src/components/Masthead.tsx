import { NavLink } from 'react-router-dom'
import { BRAND } from '../lib/brand'
import { useTheme } from '../theme'

export function Masthead() {
  const { theme, setTheme } = useTheme()

  return (
    <header className="masthead">
      <div className="shell masthead-inner">
        <NavLink to="/" className="brand" aria-label={`${BRAND.name}, home`}>
          <span className="brand-first">Rate</span>
          <span className="brand-second">Sheet</span>
        </NavLink>

        <nav className="primary-nav" aria-label="Primary">
          <NavLink to="/" end className="nav-link">
            Convert
          </NavLink>
          <NavLink to="/rates" className="nav-link">
            Rate sheet
          </NavLink>
          <NavLink to="/method" className="nav-link">
            Method
          </NavLink>
        </nav>

        <div className="theme-switch" role="group" aria-label="Theme">
          <button
            type="button"
            className="theme-btn"
            aria-pressed={theme === 'light'}
            onClick={() => setTheme('light')}
          >
            Light
          </button>
          <button type="button" className="theme-btn" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
            Dark
          </button>
        </div>
      </div>
    </header>
  )
}
