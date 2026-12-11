import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Converter, type ConversionValue } from '../components/Converter'
import { PairChart } from '../components/PairChart'
import { CompareList } from '../components/CompareList'
import { RateTable } from '../components/RateTable'
import { useCurrencies, useRates } from '../hooks/data'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { BRAND, pageTitle } from '../lib/brand'
import { readLocal, readPrefs, writePrefs, type Prefs } from '../lib/store'
import { readDisplayCurrency } from '../lib/display-currency'

function initialConversion(params: URLSearchParams, prefs: Prefs): ConversionValue {
  // A first visit opens the pair the other way round for most of the world: your own
  // money first, USD second. Once a pair has been chosen it is the pair, untouched.
  const firstVisit = readLocal('prefs') === null && !params.get('from') && !params.has('to')
  const display = firstVisit ? readDisplayCurrency() : null
  const from = (params.get('from') ?? (display && display !== 'USD' ? display : prefs.from)).toUpperCase()
  const to = (params.get('to') ?? (display && display !== 'USD' ? 'USD' : prefs.to)).toUpperCase()
  const rawAmount = Number(params.get('amount'))
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 1
  return { from, to, amount }
}

export function HomePage() {
  const [params, setParams] = useSearchParams()
  const currenciesState = useCurrencies()
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs())
  const [conversion, setConversion] = useState<ConversionValue>(() => initialConversion(params, readPrefs()))

  useDocumentTitle(pageTitle('Free Currency Converter'), BRAND.description)

  const rates = useRates(conversion.from)
  const saveTimer = useRef<number | null>(null)

  const handleChange = useCallback(
    (value: ConversionValue) => {
      setConversion(value)
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set('from', value.from)
          next.set('to', value.to)
          next.set('amount', String(Number(value.amount.toFixed(6))))
          return next
        },
        { replace: true },
      )

      if (saveTimer.current) window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => {
        const next = { ...readPrefs(), from: value.from, to: value.to }
        writePrefs(next)
        setPrefs(next)
      }, 400)
    },
    [setParams],
  )

  useEffect(() => () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
  }, [])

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

  const addWatch = useCallback((code: string) => toggleWatch(code), [toggleWatch])

  const previewRows = useMemo(() => Object.keys(rates.snapshot?.rates ?? {}).length, [rates.snapshot])

  return (
    <>
      <section className="home-converter section" aria-label="Currency converter">
        <div className="home-converter-head">
          <p className="label">Currency converter</p>
          <p>Choose a pair and convert at the dated reference rate.</p>
        </div>
        <div className="hero-instrument">
          <Converter
            initial={conversion}
            currencies={currenciesState.currencies}
            onChange={handleChange}
          />
        </div>
      </section>

      <a className="insight-discovery" href="#pair-insights">
        <span className="insight-discovery-icon" aria-hidden="true">✦</span>
        <span><strong>AI insights are here</strong><small>Explore a plain-language read of how your currency pair has moved.</small></span>
        <span aria-hidden="true">Explore ↓</span>
      </a>

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Know the rate before you move the money.</h1>
          <p className="hero-lede">
            Every figure here is a daily reference rate: dated, and converted in your browser.
            No account, no markup, no number pretending to be live.
          </p>
          <ul className="hero-list">
            <li>
              <span className="hero-list-title">Dated, not dressed up</span>
              <span>Each result carries the day the rate belongs to.</span>
            </li>
            <li>
              <span className="hero-list-title">Either field edits</span>
              <span>Type in the top box or the bottom one to convert both directions.</span>
            </li>
            <li>
              <span className="hero-list-title">Your settings stay local</span>
              <span>Your pair and pinned codes stay in this browser. There is no account, and the only thing measured is an anonymous page count.</span>
            </li>
          </ul>
        </div>

      </section>

      <section className="section pair-grid" aria-label="Pair trend and alternative amounts">
        <PairChart from={conversion.from} to={conversion.to} />
        <CompareList
          base={conversion.from}
          amount={conversion.amount}
          watchlist={prefs.watchlist}
          rates={rates.snapshot?.rates ?? null}
          status={rates.status}
          currencies={currenciesState.currencies}
          onAdd={addWatch}
          onRemove={toggleWatch}
        />
      </section>

      <section className="section sheet-section" aria-labelledby="home-sheet-title">
        <div className="section-head">
          <div>
            <h2 id="home-sheet-title">The rate sheet</h2>
            <p className="section-note">
              Everything listed for one {conversion.from}
              {previewRows > 0 ? `, ${previewRows} codes today` : ''}.
            </p>
          </div>
          <Link to={`/rates?base=${conversion.from}`} className="text-link">
            Open the full sheet
          </Link>
        </div>

        <RateTable
          base={conversion.from}
          snapshot={rates.snapshot}
          status={rates.status}
          error={rates.error}
          onRetry={rates.retry}
          currencies={currenciesState.currencies}
          watchlist={prefs.watchlist}
          onToggleWatch={toggleWatch}
          limit={8}
        />
      </section>

      <section className="section method-strip" aria-labelledby="home-method-title">
        <div className="method-strip-copy">
          <h2 id="home-method-title">What these numbers are</h2>
          <p>
            One reference rate a day, printed with its date. A single pair is quoted at a time: nothing is
            blended, interpolated or smoothed into a nicer shape.
          </p>
          <Link to="/method" className="text-link">
            Read the method and its limits
          </Link>
        </div>
        <dl className="method-facts">
          <div>
            <dt>Reading</dt>
            <dd>One multiplication per conversion. No spread, no interpolation, no smoothing.</dd>
          </div>
          <div>
            <dt>Cadence</dt>
            <dd>One rate per day. The date it belongs to is shown next to every result.</dd>
          </div>
          <div>
            <dt>What it is not</dt>
            <dd>A tradable quote, a card rate, or a promise of what a bank will hand you at the counter.</dd>
          </div>
        </dl>
      </section>
    </>
  )
}
