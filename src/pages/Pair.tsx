import { useMemo } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Converter, type ConversionValue } from '../components/Converter'
import { CurrencyMark } from '../components/CurrencyMark'
import { PairChart } from '../components/PairChart'
import { useCurrencies, useRates } from '../hooks/data'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { formatAmount, formatDateLong, formatRate } from '../lib/format'
import { BRAND } from '../lib/brand'

const PAIR_PATTERN = /^([a-z0-9]{2,12})-to-([a-z0-9]{2,12})$/i
const AMOUNTS = [1, 10, 50, 100, 500, 1000]

export function PairPage() {
  const { pair } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const currenciesState = useCurrencies()

  const parsed = useMemo(() => {
    const match = PAIR_PATTERN.exec(pair ?? '')
    if (!match) return null
    return { from: match[1].toUpperCase(), to: match[2].toUpperCase() }
  }, [pair])

  const from = parsed?.from ?? 'USD'
  const to = parsed?.to ?? 'EUR'
  const rates = useRates(from)

  const rawAmount = Number(params.get('amount'))
  const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 100

  const known = currenciesState.currencies
  const invalid =
    !parsed ||
    (known !== null &&
      (!known.some((currency) => currency.code === from) || !known.some((currency) => currency.code === to)))
  const sameCurrency = from === to

  useDocumentTitle(
    invalid ? `Pair not found · ${BRAND.name}` : `${from} to ${to} exchange rate · ${BRAND.name}`,
    invalid
      ? 'That currency pair is not in the published file.'
      : `Reference rate for ${from} to ${to}${rates.snapshot?.date ? `, dated ${formatDateLong(rates.snapshot.date)}` : ''}.`,
  )

  const rate = sameCurrency ? 1 : rates.snapshot?.rates[to.toLowerCase()] ?? null

  const handleChange = (value: ConversionValue) => {
    const next = new URLSearchParams()
    next.set('amount', String(Number(value.amount.toFixed(6))))
    navigate(`/convert/${value.from.toLowerCase()}-to-${value.to.toLowerCase()}?${next.toString()}`, {
      replace: true,
    })
  }

  if (invalid) {
    return (
      <section className="page-head">
        <h1>That pair is not in the file</h1>
        <p className="page-lede">
          {parsed
            ? `${from} or ${to} is not among the codes published today. Codes are three letters for currencies, and short symbols for assets.`
            : 'The address does not look like a currency pair. A pair address ends with two codes around the word to, for example usd-to-pkr.'}
        </p>
        <p className="page-meta">
          <Link to="/" className="text-link">
            Back to the converter
          </Link>{' '}
          or{' '}
          <Link to="/rates" className="text-link">
            open the full rate sheet
          </Link>
          .
        </p>
      </section>
    )
  }

  return (
    <>
      <section className="page-head pair-head">
        <h1 className="pair-title">
          <CurrencyMark code={from} size="lg" />
          <span>
            {from} to {to}
          </span>
          <CurrencyMark code={to} size="lg" />
        </h1>
        <p className="page-lede">
          {sameCurrency
            ? 'The same code on both sides, so the rate is one for one.'
            : rate != null
              ? `1 ${from} = ${formatRate(rate)} ${to}${
                  rates.snapshot?.date ? `, reference rate for ${formatDateLong(rates.snapshot.date)}` : ''
                }.`
              : rates.status === 'loading'
                ? 'Reading the published file.'
                : `No published rate for ${from} to ${to} today.`}
        </p>
      </section>

      <section className="pair-converter" aria-label={`Convert ${from} to ${to}`}>
        <Converter
          key={`${from}-${to}`}
          initial={{ from, to, amount }}
          currencies={currenciesState.currencies}
          onChange={handleChange}
        />
      </section>

      <section className="section pair-grid" aria-label="Pair trend and other amounts">
        <PairChart from={from} to={to} />

        <div className="amounts">
          <h2 className="amounts-title">Other amounts</h2>
          {rate == null ? (
            <p className="state-note">
              {rates.status === 'loading' ? 'Reading the published file.' : 'No rate was published for this pair today.'}
            </p>
          ) : (
            <table className="amount-table">
              <caption className="visually-hidden">
                {from} converted to {to} at the reference rate
              </caption>
              <tbody>
                {AMOUNTS.map((value) => (
                  <tr key={value}>
                    <th scope="row">
                      {formatAmount(value, from)} {from}
                    </th>
                    <td className="num">
                      {formatAmount(value * rate, to)} {to}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="amounts-foot">
            <Link
              to={`/convert/${to.toLowerCase()}-to-${from.toLowerCase()}?amount=${amount}`}
              className="text-link"
            >
              See {to} to {from}
            </Link>
          </p>
        </div>
      </section>
    </>
  )
}
