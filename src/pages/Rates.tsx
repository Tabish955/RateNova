import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RateTable } from '../components/RateTable'
import { useCurrencies, useRates } from '../hooks/data'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { formatDateLong } from '../lib/format'
import { readPrefs, writePrefs, type Prefs } from '../lib/store'
import { readDisplayCurrency } from '../lib/display-currency'
import { pageTitle } from '../lib/brand'

export function RatesPage() {
  const [params, setParams] = useSearchParams()
  // A link with no `?base=` opens on the reader's own currency rather than on USD:
  // the sheet is the one page where the base is the whole question.
  const base = (params.get('base') ?? readDisplayCurrency()).toUpperCase()
  const rates = useRates(base)
  const currenciesState = useCurrencies()
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs())

  const date = rates.snapshot?.date
  const count = rates.snapshot ? Object.keys(rates.snapshot.rates).length : 0

  useDocumentTitle(
    pageTitle(`Every Rate for 1 ${base}, Stated With Its Date`),
    `Reference rates for every listed code against ${base}${
      date ? `, dated ${formatDateLong(date)}` : ''
    }. Sort, search and download the full sheet.`,
  )

  const toggleWatch = useCallback((code: string) => {
    setPrefs((current) => {
      const exists = current.watchlist.includes(code)
      const watchlist = exists
        ? current.watchlist.filter((item) => item !== code)
        : [...current.watchlist, code].slice(0, 12)
      const next = { ...current, watchlist }
      writePrefs(next)
      return next
    })
  }, [])

  const changeBase = (code: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('base', code)
        return next
      },
      { replace: true },
    )
  }

  return (
    <>
      <section className="page-head">
        <h1>The rate sheet</h1>
        <p className="page-lede">
          Every code in the sheet, priced against one base currency.
          {date ? ` Dated ${formatDateLong(date)}.` : ' Reading the date.'}
        </p>
        <p className="page-meta">
          {count > 0 ? `${count} codes today. ` : ''}
          Names and codes are listed as they are; assets are crypto or metals, not currencies.
        </p>
      </section>

      <section className="section sheet-section" aria-label={`Rates against ${base}`}>
        <RateTable
          base={base}
          snapshot={rates.snapshot}
          status={rates.status}
          error={rates.error}
          onRetry={rates.retry}
          currencies={currenciesState.currencies}
          watchlist={prefs.watchlist}
          onToggleWatch={toggleWatch}
          onChangeBase={changeBase}
          showTools
        />
        {rates.stale && rates.snapshot ? (
          <p className="state-note">
            This copy was stored on this device and the fresh request failed. The date above is the rate's own
            date.
          </p>
        ) : null}
      </section>
    </>
  )
}
