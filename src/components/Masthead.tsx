import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { BRAND } from '../lib/brand'
import { useDisplayCurrency } from '../hooks/display-currency'
import { useTheme } from '../theme'
import { Logo } from './Logo'
import { CurrencyPicker } from './CurrencyPicker'
import { PALETTE_EVENT } from './CommandPalette'
import { ChevronDown, MoonIcon, SearchIcon, SunIcon } from './icons'

export function Masthead() {
  const { theme, setTheme } = useTheme()
  const { code: displayCode, choose: chooseDisplay } = useDisplayCurrency()
  const [pickerOpen, setPickerOpen] = useState(false)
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
          <NavLink to="/api" className="nav-link">
            API
          </NavLink>
          <NavLink to="/method" className="nav-link">
            Method
          </NavLink>
        </nav>

        {/* One word, not a menu: the currency every converted figure on the site is
            shown in. It is a display setting, so it sits with the theme rather than
            inside any one page, and the full list only opens when asked for. */}
        <button
          type="button"
          className="display-currency"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
          aria-label={`Figures are shown in ${displayCode}. Choose another currency`}
          title={`Figures are shown in ${displayCode}`}
        >
          <span className="display-currency-code">{displayCode}</span>
          <ChevronDown />
        </button>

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

      <CurrencyPicker
        open={pickerOpen}
        title="Show figures in"
        selected={displayCode}
        onSelect={(code) => {
          chooseDisplay(code)
          setPickerOpen(false)
        }}
        onClose={() => setPickerOpen(false)}
      />
    </header>
  )
}
