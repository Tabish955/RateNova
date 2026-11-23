import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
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
import {
  METAL_UNIT_KEYS,
  METAL_UNITS,
  applyUnits,
  unitLabel,
  type MetalUnit,
} from '../lib/metal-units'
import { unitKind } from '../lib/units'
import { CurrencyMark } from './CurrencyMark'
import { CurrencyPicker } from './CurrencyPicker'
import { ChevronDown, CopyIcon, DownloadIcon, PrinterIcon, RefreshIcon, SwapIcon } from './icons'
import { buildSlipPdf, downloadPdf, type SlipDocument } from '../lib/slip-pdf'
import { LogoMark } from './Logo'
import { useReturnRate } from '../hooks/useReturnRate'

export type ConversionValue = { from: string; to: string; amount: number }

/** A slip stays readable on one page, so it carries a handful of extra rows. */
const SLIP_LIMIT = 6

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

/**
 * How much one press of a stepper moves the amount. It scales with the figure,
 * so 1 becomes 2 but 27,638 moves by a hundred, the way a rate desk would nudge it.
 */
export function stepperSize(value: number): number {
  const magnitude = Math.abs(value) || 1
  return Math.max(1, 10 ** Math.max(0, Math.floor(Math.log10(magnitude)) - 1))
}

export function Converter({ initial, currencies, onChange }: Props) {
  const [from, setFrom] = useState(initial.from.toUpperCase())
  const [to, setTo] = useState(initial.to.toUpperCase())
  const [fromRaw, setFromRaw] = useState(() => formatAmount(initial.amount, initial.from.toUpperCase()))
  const [toRaw, setToRaw] = useState('')
  const [source, setSource] = useState<'from' | 'to'>('from')
  const [picker, setPicker] = useState<'from' | 'to' | 'slip' | null>(null)
  const [slipCodes, setSlipCodes] = useState<string[]>([])
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [fromUnit, setFromUnit] = useState<MetalUnit>('ozt')
  const [toUnit, setToUnit] = useState<MetalUnit>('ozt')

  const rates = useRates(from)
  const fromIsMetal = unitKind(from) === 'metal'
  const toIsMetal = unitKind(to) === 'metal'

  // The quote is per troy ounce. Weights on either side scale it, so a pair of
  // currencies is untouched and a tola of gold is priced as 11.66 grams of gold.
  const ounceRate = from === to ? 1 : rates.snapshot?.rates[to.toLowerCase()] ?? null
  const rate =
    ounceRate == null
      ? null
      : applyUnits(ounceRate, { fromUnit, toUnit, fromIsMetal, toIsMetal })

  const fromValue = parseAmount(fromRaw)
  const toValue = parseAmount(toRaw)

  const amountInFrom = source === 'from' ? fromValue : rate && toValue != null ? toValue / rate : null

  const fromDisplay =
    source === 'to' ? (rate && toValue != null ? formatAmount(toValue / rate, from) : '') : fromRaw
  const toDisplay =
    source === 'from' ? (rate && fromValue != null ? formatAmount(fromValue * rate, to) : '') : toRaw

  const fromName = nameFor(currencies, from)
  const toName = nameFor(currencies, to)
  const returnRate = useReturnRate(from, to, rate, rates.snapshot?.date ?? null)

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
    setFromUnit(toUnit)
    setToUnit(fromUnit)
    setSource('from')
    setToRaw('')
    setFromRaw(nextAmount != null ? formatAmount(nextAmount, nextFrom) : '')
    setCopyState('idle')
  }

  const nudge = (side: 'from' | 'to', direction: 1 | -1, multiplier = 1) => {
    if (side === 'from') {
      const current = (source === 'from' ? fromValue : amountInFrom) ?? 0
      const next = Math.max(0, current + direction * stepperSize(current) * multiplier)
      setSource('from')
      setFromRaw(formatAmount(next, from))
      setToRaw('')
    } else {
      const current = (source === 'to' ? toValue : rate && fromValue != null ? fromValue * rate : null) ?? 0
      const next = Math.max(0, current + direction * stepperSize(current) * multiplier)
      setSource('to')
      setToRaw(formatAmount(next, to))
    }
    setCopyState('idle')
  }

  const handleAmountKeyDown =
    (side: 'from' | 'to') =>
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      nudge(side, event.key === 'ArrowUp' ? 1 : -1, event.shiftKey ? 10 : 1)
    }

  const handlePick = (code: string) => {
    if (picker === 'slip') {
      // The pair already has its own rows, so only other currencies are added.
      if (code !== from && code !== to) {
        setSlipCodes((current) =>
          current.includes(code) || current.length >= SLIP_LIMIT ? current : [...current, code],
        )
      }
    } else if (picker === 'from') {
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

  // A slip never lists the pair twice: switching currency drops the clash.
  useEffect(() => {
    setSlipCodes((current) => {
      const next = current.filter((code) => code !== from && code !== to)
      return next.length === current.length ? current : next
    })
  }, [from, to])

  // One row per currency the reader added to the slip. The rate is the same
  // conversion the desk shows, taken from the base amount in its own unit.
  const slipExtras = useMemo(() => {
    const table = rates.snapshot?.rates
    if (!table || amountInFrom == null) return []
    return slipCodes.flatMap((code) => {
      if (code === from || code === to) return []
      const raw = table[code.toLowerCase()]
      if (raw == null) return []
      const unitRate = applyUnits(raw, { fromUnit, toUnit: 'ozt', fromIsMetal, toIsMetal: false })
      return [
        {
          code,
          name: nameFor(currencies, code) ?? code,
          rate: formatRate(unitRate),
          amount: formatAmount(amountInFrom * unitRate, code),
        },
      ]
    })
  }, [amountInFrom, currencies, from, fromIsMetal, fromUnit, rates.snapshot, slipCodes, to])

  const slipDocument = (): SlipDocument => ({
    eyebrow: 'Reference conversion',
    title: `${from} to ${to}`,
    subtitle: rates.snapshot?.date ? `Reference rate for ${formatDateLong(rates.snapshot.date)}` : 'Reference rate',
    rows: [
      { label: 'You convert', value: `${fromDisplay || '0'} ${unitLabel(from, fromUnit, fromIsMetal)}` },
      { label: 'You receive', value: `${toDisplay || '0'} ${unitLabel(to, toUnit, toIsMetal)}` },
      {
        label: 'Rate',
        value: `1 ${unitLabel(from, fromUnit, fromIsMetal)} = ${rateLabel?.forward ?? '0'} ${unitLabel(to, toUnit, toIsMetal)}`,
      },
    ],
    extras: slipExtras.map(({ code, name, rate, amount }) => ({ code, name, rate, amount })),
    note:
      'Reference rate only. Banks, cards and exchange counters add their own spread and fees, ' +
      'so the price you get will differ. Nothing on this slip is a quote or an offer.',
    footer: `Prepared ${formatDateTimeLocal(Date.now())} with ${BRAND.wordmark}`,
  })

  const handleExportPdf = () => {
    if (!rateLabel) return
    const stamp = (rates.snapshot?.date ?? new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '')
    downloadPdf(buildSlipPdf(slipDocument()), `${BRAND.wordmark}-${from}-${to}-${stamp}.pdf`)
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
          {fromIsMetal ? (
            <div className="unit-picker" role="group" aria-label="Weight unit for the amount you convert">
              {METAL_UNIT_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="unit-chip"
                  aria-pressed={fromUnit === key}
                  title={METAL_UNITS[key].label}
                  onClick={() => setFromUnit(key)}
                >
                  {METAL_UNITS[key].short}
                </button>
              ))}
            </div>
          ) : (
            <span className="field-hint">Either side can be edited</span>
          )}
        </div>
        <div className="amount-row">
          <div className="amount-field">
            <input
              id="convert-from-amount"
              className="amount-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              value={fromDisplay}
              onChange={(event) => handleFromChange(event.target.value)}
              onKeyDown={handleAmountKeyDown('from')}
              onBlur={() => {
                if (source === 'from' && fromValue != null) setFromRaw(formatAmount(fromValue, from))
              }}
              onFocus={() => setSource('from')}
            />
            <span className="stepper">
              <button
                type="button"
                className="stepper-btn"
                aria-label={`Increase the ${from} amount`}
                onClick={() => nudge('from', 1)}
              >
                <ChevronDown className="stepper-up" />
              </button>
              <button
                type="button"
                className="stepper-btn"
                aria-label={`Decrease the ${from} amount`}
                onClick={() => nudge('from', -1)}
              >
                <ChevronDown />
              </button>
            </span>
          </div>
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
          {toIsMetal ? (
            <div className="unit-picker" role="group" aria-label="Weight unit for the amount you receive">
              {METAL_UNIT_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="unit-chip"
                  aria-pressed={toUnit === key}
                  title={METAL_UNITS[key].label}
                  onClick={() => setToUnit(key)}
                >
                  {METAL_UNITS[key].short}
                </button>
              ))}
            </div>
          ) : (
            <span className="field-hint">at the reference rate</span>
          )}
        </div>
        <div className="amount-row">
          <div className="amount-field">
            <input
              id="convert-to-amount"
              className="amount-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              value={toDisplay}
              onChange={(event) => handleToChange(event.target.value)}
              onKeyDown={handleAmountKeyDown('to')}
              onBlur={() => {
                if (source === 'to' && toValue != null) setToRaw(formatAmount(toValue, to))
              }}
              onFocus={() => setSource('to')}
            />
            <span className="stepper">
              <button
                type="button"
                className="stepper-btn"
                aria-label={`Increase the ${to} amount`}
                onClick={() => nudge('to', 1)}
              >
                <ChevronDown className="stepper-up" />
              </button>
              <button
                type="button"
                className="stepper-btn"
                aria-label={`Decrease the ${to} amount`}
                onClick={() => nudge('to', -1)}
              >
                <ChevronDown />
              </button>
            </span>
          </div>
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
          {loading && <span>Reading the rate</span>}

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
                1 {unitLabel(from, fromUnit, fromIsMetal)} = {rateLabel.forward}{' '}
                {unitLabel(to, toUnit, toIsMetal)}
              </span>
              <span className="rate-sep" aria-hidden="true">
                /
              </span>
              <span className="rate-soft">
                1 {unitLabel(to, toUnit, toIsMetal)} = {rateLabel.inverse}{' '}
                {unitLabel(from, fromUnit, fromIsMetal)}
              </span>
            </>
          )}

          {!loading && !failed && from === to && <span>Same currency on both sides</span>}

          {missingRate && <span>No rate for {to} today</span>}

          {!loading && !failed && rates.snapshot?.date && rate != null && from !== to && (
            <span className="rate-date">Reference rate for {formatDateLong(rates.snapshot.date)}</span>
          )}

          {rateLabel && (fromIsMetal || toIsMetal) && (
            <span className="rate-ounce">
              A metal is priced per troy ounce (31.103 g); the weight you pick scales it.
            </span>
          )}

          {returnRate && Math.abs(returnRate.delta) >= 0.01 && (
            <span className={`rate-return rate-return-${returnRate.delta > 0 ? 'up' : 'down'}`}>
              {returnRate.delta > 0 ? '+' : ''}
              {returnRate.delta.toFixed(2)}% since your last visit
            </span>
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
          <button type="button" className="btn-quiet btn-compact" onClick={() => window.print()} disabled={!rateLabel}>
            <PrinterIcon />
            <span>Print slip</span>
          </button>
          <button type="button" className="btn-quiet btn-compact" onClick={handleExportPdf} disabled={!rateLabel}>
            <DownloadIcon />
            <span>Export PDF</span>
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
        A reference rate for the day, stated with its date. A bank, card or exchange counter sets its own price,
        and fees are not part of this number.
      </p>

      <div className="slip-row">
        <span className="slip-row-label">Also on the slip</span>
        <div className="slip-chips">
          {slipExtras.map((extra) => (
            <button
              key={extra.code}
              type="button"
              className="slip-chip"
              onClick={() => setSlipCodes((current) => current.filter((code) => code !== extra.code))}
              aria-label={`Remove ${extra.code} from the slip`}
              title={`${extra.name}: ${extra.amount} ${extra.code}`}
            >
              <span>{extra.code}</span>
              <span className="slip-chip-x" aria-hidden="true">
                ×
              </span>
            </button>
          ))}
          {slipCodes.length < SLIP_LIMIT && (
            <button type="button" className="slip-add" onClick={() => setPicker('slip')}>
              + Add a currency
            </button>
          )}
        </div>
      </div>

      <div className="print-slip" aria-hidden="true">
        <div className="slip-head">
          <LogoMark size={26} />
          <span className="slip-word">{BRAND.wordmark}</span>
          <span className="slip-kind">Reference conversion</span>
        </div>
        <div className="slip-pair">
          {from} to {to}
        </div>
        <dl className="slip-lines">
          <div>
            <dt>You convert</dt>
            <dd>
              {fromDisplay || '0'} {unitLabel(from, fromUnit, fromIsMetal)}
            </dd>
          </div>
          <div>
            <dt>You receive</dt>
            <dd>
              {toDisplay || '0'} {unitLabel(to, toUnit, toIsMetal)}
            </dd>
          </div>
          <div>
            <dt>Rate</dt>
            <dd>
              1 {unitLabel(from, fromUnit, fromIsMetal)} = {rateLabel?.forward ?? '0'}{' '}
              {unitLabel(to, toUnit, toIsMetal)}
            </dd>
          </div>
          <div>
            <dt>Reference date</dt>
            <dd>{rates.snapshot?.date ? formatDateLong(rates.snapshot.date) : 'not available'}</dd>
          </div>
          {slipExtras.map((extra) => (
            <div key={extra.code}>
              <dt>
                {extra.code} · {extra.name}
              </dt>
              <dd>
                1 {unitLabel(from, fromUnit, fromIsMetal)} = {extra.rate} {extra.code} · {extra.amount} {extra.code}
              </dd>
            </div>
          ))}
        </dl>
        <p className="slip-note">
          Reference rate only. Banks, cards and exchange counters add their own spread and fees, so the price you get
          will differ.
        </p>
        <p className="slip-foot">
          Printed {formatDateTimeLocal(Date.now())} · ratenova
        </p>
      </div>

      <CurrencyPicker
        open={picker !== null}
        title={
          picker === 'from'
            ? 'Currency you convert from'
            : picker === 'to'
              ? 'Currency you receive'
              : 'Add a currency to the slip'
        }
        selected={picker === 'from' ? from : picker === 'to' ? to : ''}
        onSelect={handlePick}
        onClose={() => setPicker(null)}
      />
    </div>
  )
}
