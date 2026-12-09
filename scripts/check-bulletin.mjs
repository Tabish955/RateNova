/**
 * Reads the European Commission's bulletin the way production does, and says what it found.
 *
 * The unit tests use a fixture, and a fixture is a promise that the real file still looks
 * like the one somebody typed out. This is the check that keeps that promise: it fetches
 * the live document and runs the same parser over it, so a changed layout, a new column or
 * a date that is no longer an Excel serial shows up here instead of in the ledger at 3am.
 *
 * It is deliberately not part of `npm test`, because it needs the open internet and the
 * Commission's server, and neither belongs in a unit test run.
 *
 *   node --experimental-strip-types scripts/check-bulletin.mjs
 */
import { ecOilBulletin } from '../src/lib/fuel/providers/ec-oil-bulletin.ts'

const started = Date.now()
const observations = await ecOilBulletin.fetchAll({
  now: Date.now(),
  getBytes: async (url) => {
    const response = await fetch(url, { headers: { accept: '*/*' } })
    if (!response.ok) throw new Error(`${url} answered ${response.status}`)
    return new Uint8Array(await response.arrayBuffer())
  },
})

const countries = [...new Set(observations.map((row) => row.country))].sort()
const fuels = [...new Set(observations.map((row) => row.fuel))].sort()
const dated = observations.filter((row) => row.effectiveDate || row.observedAt)
const sample = observations.find((row) => row.country === 'ES')

console.log(`${observations.length} prices, ${countries.length} countries, ${fuels.length} fuels, ${Date.now() - started} ms`)
console.log(`fuels: ${fuels.join(', ')}`)
console.log(`countries: ${countries.join(' ')}`)
console.log(`sample: ${JSON.stringify(sample)}`)

// The traps, asserted again against the live file rather than the fixture.
const problems = []
if (observations.length === 0) problems.push('the file carried no prices at all')
if (countries.length < 20) problems.push(`only ${countries.length} countries: the bulletin publishes 27`)
if (countries.some((code) => code.length !== 2)) problems.push('a country code was not an ISO pair')
if (!fuels.includes('petrol_regular') || !fuels.includes('diesel')) problems.push('petrol or diesel is missing')
if (sample && !sample.observedAt) problems.push('the price carries no date, so the bulletin date was not read')
if (sample && sample.price > 10) problems.push(`a litre of petrol priced at ${sample.price}: the ÷1000 is not happening`)
if (dated.length !== observations.length) problems.push('some prices came out undated')

if (problems.length > 0) {
  console.error(`FAILED\n - ${problems.join('\n - ')}`)
  process.exit(1)
}
console.log('the live bulletin reads cleanly')
