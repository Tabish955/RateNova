import { useEffect, useState } from 'react'
import {
  DISPLAY_EVENT,
  readDisplayCurrency,
  writeDisplayCurrency,
} from '../lib/display-currency'

/**
 * The display currency, shared by every page that shows a figure.
 *
 * The stored choice lives in `localStorage`; this keeps a component in step with it when
 * the control changes it in another part of the tree, which is how the masthead and the
 * fuel pages stay in agreement without threading a provider through the whole app.
 */
export function useDisplayCurrency() {
  const [code, setCode] = useState<string>(() => readDisplayCurrency())

  useEffect(() => {
    const onLocal = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail
      if (typeof detail === 'string' && detail) setCode(detail.toUpperCase())
    }
    // Another tab changing it is the same event as this one changing it.
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'rn.display') setCode(readDisplayCurrency())
    }
    window.addEventListener(DISPLAY_EVENT, onLocal)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(DISPLAY_EVENT, onLocal)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const choose = (next: string) => {
    writeDisplayCurrency(next)
    setCode(next.toUpperCase())
  }

  return { code, choose }
}
