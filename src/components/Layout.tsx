import type { ReactNode } from 'react'
import { Masthead } from './Masthead'
import { Ticker } from './Ticker'
import { Footer } from './Footer'
import { CommandPalette } from './CommandPalette'

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="site">
      <Masthead />
      <Ticker />
      <main id="main" className="shell main">
        {children}
      </main>
      <Footer />
      <CommandPalette />
    </div>
  )
}
