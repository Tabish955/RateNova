import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { BRAND } from '../lib/brand'
import { useTheme } from '../theme'
import { Logo } from './Logo'
import { PALETTE_EVENT } from './CommandPalette'
import { MoonIcon, SearchIcon, SunIcon } from './icons'

export function Masthead() {
  const { theme, setTheme } = useTheme()
  // The rail condenses once the page has moved. Read on a frame, and only when the
  // answer changes, so a long scroll costs a handful of renders rather than one per
  // event.
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    let frame = 0
    // jsdom and the oldest browsers have no animation frame; a timeout is the same
    // idea at a worse resolution, and nothing depends on which one ran.
    const schedule = window.requestAnimationFrame ?? ((run: () => void) => window.setTimeout(run, 16))
    const cancel = window.cancelAnimationFrame ?? ((handle: number) => window.clearTimeout(handle))
    const read = () => {
      frame = 0
      const next = window.scrollY > 6
      setStuck((previous) => (previous === next ? previous : next))
    }
    const onScroll = () => {
      if (!frame) frame = schedule(read)
    }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) cancel(frame)
    }
  }, [])

  return (
    <header className="masthead" data-stuck={stuck ? 'true' : undefined}>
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

        {/* Two icons rather than two words: the control is a state, and a sun and a
            moon say which one without spending the width of the word on it. The
            accessible name still spells it out for a screen reader. */}
        <div className="theme-switch" role="group" aria-label="Colour theme">
          <button
            type="button"
            className="theme-btn"
            aria-pressed={theme === 'light'}
            aria-label="Light theme"
            title="Light theme"
            onClick={() => setTheme('light')}
          >
            <SunIcon />
          </button>
          <button
            type="button"
            className="theme-btn"
            aria-pressed={theme === 'dark'}
            aria-label="Dark theme"
            title="Dark theme"
            onClick={() => setTheme('dark')}
          >
            <MoonIcon />
          </button>
        </div>
      </div>
    </header>
  )
}
