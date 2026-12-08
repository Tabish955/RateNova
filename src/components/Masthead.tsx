import { NavLink } from 'react-router-dom'
import { BRAND } from '../lib/brand'
import { useTheme } from '../theme'
import { Logo } from './Logo'
import { PALETTE_EVENT } from './CommandPalette'
import { SearchIcon } from './icons'

export function Masthead() {
  const { theme, setTheme } = useTheme()

  return (
    <header className="masthead">
      <div className="shell masthead-inner">
        <NavLink to="/" className="brand" aria-label={`${BRAND.name}, home`}>
          <Logo size={30} />
        </NavLink>

        <nav className="primary-nav" aria-label="Primary">
          <NavLink to="/" end className="nav-link">
            Convert
          </NavLink>
          <NavLink to="/rates" className="nav-link">
            Rates
          </NavLink>
          <NavLink to="/fuel-prices" className="nav-link">
            Fuel
          </NavLink>
          <NavLink to="/method" className="nav-link">
            Method
          </NavLink>
        </nav>

        <button
          type="button"
          className="search-trigger"
          onClick={() => window.dispatchEvent(new Event(PALETTE_EVENT))}
          aria-label="Search codes and pages, Command or Control K"
        >
          <SearchIcon />
          <span className="search-trigger-label">Search</span>
          <kbd className="search-trigger-key">⌘K</kbd>
        </button>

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
