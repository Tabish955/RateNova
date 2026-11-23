import { useEffect, useMemo, useRef, useState } from 'react'
import { useRates } from '../hooks/data'
import { nameFor, type Currency } from '../lib/currencies'
import {
  formatAmount,
  formatDateLong,
  formatDateTimeLocal,
  formatRate,
  parseAmount,
  sanitizeAmountInput,
} from '../lib/format'
import { BRAND } from '../lib/brand'
import { CurrencyMark } from './CurrencyMark'
import { CurrencyPicker } from './CurrencyPicker'
import { ChevronDown, CopyIcon, RefreshIcon, SwapIcon } from './icons'

export type ConversionValue = { from: string; to: string; amount: number }

type Props = {
  initial: ConversionValue
  currencies: Currency[] | null
  onChange?: (value: ConversionValue) => void
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the selection method below.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

export function Converter({ initial, currencies, onChange }: Props) {
  const [from, setFrom] = useState(initial.from.toUpperCase())
  const [to, setTo] = useState(initial.to.toUpperCase())
  const [fromRaw, setFromRaw] = useState(() => formatAmount(initial.amount, initial.from.toUpperCase()))
  const [toRaw, setToRaw] = useState('')
  const [source, setSource] = useState<'from' | 'to'>('from')
  const [picker, setPicker] = useState<'from' | 'to' | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  const rates = useRates(from)
  const rate = from === to ? 1 : rates.snapshot?.rates[to.toLowerCase()] ?? null

  const fromValue = parseAmount(fromRaw)
  const toValue = parseAmount(toRaw)

  const amountInFrom = source === 'from' ? fromValue : rate && toValue != null ? toValue / rate : null

  const fromDisplay =
    source === 'to' ? (rate && toValue != null ? formatAmount(toValue / rate, from) : '') : fromRaw
  const toDisplay =
    source === 'from' ? (rate && fromValue != null ? formatAmount(fromValue * rate, to) : '') : toRaw

  const fromName = nameFor(currencies, from)
  const toName = nameFor(currencies, to)

  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!onChangeRef.current) return
    if (amountInFrom == null) return
    if (from !== to && rate == null) return
    onChangeRef.current({ from, to, amount: amountInFrom })
  }, [from, to, rate, amountInFrom])

  useEffect(() => {
    if (copyState === 'idle') return
    const timer = window.setTimeout(() => setCopyState('idle'), 2400)
    return () => window.clearTimeout(timer)
  }, [copyState])

  const rateLabel = useMemo(() => {
    if (from === to) return null
    if (rate == null) return null
    return { forward: formatRate(rate), inverse: formatRate(1 / rate) }
  }, [from, to, rate])

  const handleFromChange = (raw: string) => {
    setSource('from')
    setFromRaw(sanitizeAmountInput(raw))
    setCopyState('idle')
  }

  const handleToChange = (raw: string) => {
    setSource('to')
    setToRaw(sanitizeAmountInput(raw))
    setCopyState('idle')
  }

  const handleSwap = () => {
    const base = source === 'to' ? (rate && toValue != null ? toValue / rate : fromValue) : fromValue
    const nextAmount = base != null && rate ? base * rate : base
    const nextFrom = to
    setFrom(to)
    setTo(from)
    setSource('from')
    setToRaw('')
    setFromRaw(nextAmount != null ? formatAmount(nextAmount, nextFrom) : '')
    setCopyState('idle')
  }

  const handlePick = (code: string) => {
    if (picker === 'from') {
      if (source === 'from') {
        setFromRaw(amountInFrom != null ? formatAmount(amountInFrom, code) : '')
      }
      setFrom(code)
    } else if (picker === 'to') {
      if (source === 'to') {
        setToRaw(toValue != null ? formatAmount(toValue, code) : '')
      }
      setTo(code)
    }
    setCopyState('idle')
  }

  const handleCopy = async () => {
    if (amountInFrom == null) return
    const value = source === 'to' && toValue != null ? toValue : amountInFrom * (rate ?? 1)
    const ok = await copyText(`${formatAmount(value, to)} ${to}`)
    setCopyState(ok ? 'copied' : 'failed')
  }

  const loading = rates.status === 'loading'
  const failed = rates.status === 'error'
  const missingRate = from !== to && rates.status === 'ready' && rate == null
  const canCopy = amountInFrom != null && from !== to && rate != null

  return (
    <div className="desk">
      <div className="field">
        <div className="field-head">
          <label className="label" htmlFor="convert-from-amount">
            You convert
          </label>
          <span className="field-hint">Either side can be edited</span>
        </div>
        <div className="amount-row">
          <input
            id="convert-from-amount"
            className="amount-input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            value={fromDisplay}
            onChange={(event) => handleFromChange(event.target.value)}
            onBlur={() => {
              if (source === 'from' && fromValue != null) setFromRaw(formatAmount(fromValue, from))
            }}
            onFocus={() => setSource('from')}
          />
          <button
            type="button"
            className="ccy-trigger"
            onClick={() => setPicker('from')}
            aria-haspopup="dialog"
          >
            <CurrencyMark code={from} size="lg" />
            <span className="ccy-code">{from}</span>
            <span className="ccy-name">{fromName ?? 'Currency'}</span>
            <ChevronDown />
            <span className="visually-hidden">Change the currency you convert from</span>
          </button>
        </div>
      </div>

      <div className="swap-row">
        <button type="button" className="swap-btn" onClick={handleSwap} aria-label={`Swap ${from} and ${to}`}>
          <SwapIcon />
        </button>
      </div>

      <div className="field">
        <div className="field-head">
          <label className="label" htmlFor="convert-to-amount">
            You receive
          </label>
          <span className="field-hint">
            at the reference rate
          </span>
        </div>
        <div className="amount-row">
          <input
            id="convert-to-amount"
            className="amount-input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            value={toDisplay}
            onChange={(event) => handleToChange(event.target.value)}
            onBlur={() => {
              if (source === 'to' && toValue != null) setToRaw(formatAmount(toValue, to))
            }}
            onFocus={() => setSource('to')}
          />
          <button
            type="button"
            className="ccy-trigger"
            onClick={() => setPicker('to')}
            aria-haspopup="dialog"
          >
            <CurrencyMark code={to} size="lg" />
            <span className="ccy-code">{to}</span>
            <span className="ccy-name">{toName ?? 'Currency'}</span>
            <ChevronDown />
            <span className="visually-hidden">Change the currency you convert to</span>
          </button>
        </div>
      </div>

      <div className="desk-meta">
        <p className="rate-line" aria-live="polite">
          {loading && <span>Reading the published file</span>}

          {failed && !loading && (
            <span>
              Rates could not be read.{' '}
              <button type="button" className="link-button" onClick={rates.retry}>
                Try again
              </button>
            </span>
          )}

          {!loading && !failed && rateLabel && (
            <>
              <span className="rate-strong">
                1 {from} = {rateLabel.forward} {to}
              </span>
              <span className="rate-sep" aria-hidden="true">
                /
              </span>
              <span className="rate-soft">
                1 {to} = {rateLabel.inverse} {from}
              </span>
            </>
          )}

          {!loading && !failed && from === to && <span>Same currency on both sides</span>}

          {missingRate && <span>No rate was published for {to} today</span>}

          {!loading && !failed && rates.snapshot?.date && rate != null && from !== to && (
            <span className="rate-date">Reference rate for {formatDateLong(rates.snapshot.date)}</span>
          )}

          {rates.stale && rates.snapshot && (
            <span className="rate-flag">
              Stored copy from {formatDateTimeLocal(rates.snapshot.fetchedAt)}
            </span>
          )}
        </p>

        <div className="desk-actions">
          <button type="button" className="btn-quiet btn-compact" onClick={rates.retry} disabled={loading}>
            <RefreshIcon className={loading ? 'spin' : undefined} />
            <span>{loading ? 'Refreshing' : 'Refresh'}</span>
          </button>
          <button type="button" className="btn-quiet btn-compact" onClick={handleCopy} disabled={!canCopy}>
            <CopyIcon />
            <span aria-live="polite">
              {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy result'}
            </span>
          </button>
        </div>
      </div>

      <p className="desk-note">
        Reference rates, published once a day by{' '}
        <a href={BRAND.source.url} target="_blank" rel="noreferrer">
          {BRAND.source.label}
        </a>
        . A bank, card or exchange counter sets its own price, and fees are not part of this number.
      </p>

      <CurrencyPicker
        open={picker !== null}
        title={picker === 'from' ? 'Currency you convert from' : 'Currency you receive'}
        selected={picker === 'from' ? from : to}
        onSelect={handlePick}
        onClose={() => setPicker(null)}
      />
    </div>
  )
}
