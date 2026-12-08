# Fuel prices

National pump prices, country by country, with the evidence behind each figure.

- Page: `/fuel-prices`, country detail at `/fuel-prices/PK`
- API: `/api/v1/fuel-prices/…` (public reads, protected sync)
- Code: `src/lib/fuel/`, `src/components/fuel/`, `src/pages/FuelPrices.tsx`, `src/pages/FuelCountry.tsx`
- Schema: `sql/fuel-prices.sql`

## What it publishes

Country level only. No city, province or station prices, and no averages across
countries. A country appears the moment a provider publishes something for it, and not
before: there is no list of 249 countries padded out with blanks.

Eleven fuel categories: regular, premium and super petrol, diesel, premium diesel, LPG,
CNG, E85, kerosene, light diesel oil and a catch-all for nationally reported fuels. The
provider's own grade label is kept verbatim beside the category ("Motor Spirit
(Petrol)", "gasoline_regular"), because a category is our word and the label is theirs.

Each price carries the local currency figure, a USD equivalent, the unit the source
uses, the date it took effect, when we last checked it, the source, and a status saying
how much evidence stands behind it.

## The statuses

| Status | What it means |
| --- | --- |
| Officially verified | A government or a source transcribing a government notification published this figure |
| Independently corroborated | Two independent sources agree within 2 percent |
| Single source | One source only; nothing to compare it with yet |
| Disputed | Sources disagree beyond 2 percent; both figures are shown |
| Stale | The newest evidence is more than 21 days old |
| Unavailable | Monitored, but nothing usable has been published |

Confidence is computed, not asserted: a tier-based starting point (0.94 official, 0.82
licensed national service, 0.62 aggregator), plus up to 0.05 for agreement, minus 0.25
for a dispute, minus 0.30 for staleness, minus 0.05 when the effective date is still in
the future.

## Rules the engine follows

1. Compare only like with like. Same country, same fuel, same price definition, same
   currency, same unit. A regulated price and a national average are different
   quantities and are never reconciled, even for the same fuel.
2. Authority first, then freshness, then a stable id for determinism. A tier 3 figure
   can never displace a tier 1 one.
3. A disagreement is published, not smoothed. Two figures more than 2 percent apart
   make the price `disputed` and both are shown with their sources. There is no code
   path anywhere that averages two providers.
4. Age is separate from authority. An old official figure stays official and is also
   called stale. Freshness is measured from what the *provider* said (its observation
   stamp, else the effective date, else when we first retrieved that value) and never
   from our own re-check, which happens every fifteen minutes and would make everything
   look new.
5. Nothing is invented. An unrecognised grade, a country with no data, or a currency
   with no exchange rate produces an absence, not a number.

## Providers

Verified live on 8 and 9 December 2026 by fetching each endpoint.

| Provider | Tier | Endpoint | Coverage | Cadence | Licence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| OilPrices.pk | 1 | `https://oilprices.pk/api/latest`, `/api/price-history` | Pakistan: petrol, HSD, kerosene, LPG | Within minutes of each OGRA notification | CC BY 4.0, attribution required | **Connected** |
| AutoOnes | 2 | `https://api2.autoones.com/api/fuel-prices`, `/history` | Pakistan: petrol, diesel | Nightly | Free to use, credit appreciated | **Connected** (corroboration only) |
| OpenVan.camp | 3 | `https://openvan.camp/api/fuel/prices` (`?country=XX`) | ~160–171 countries | Reported hourly; 6-hour cache requested | CC BY 4.0, visible attribution required | **Connected** |
| OGRA (Pakistan) | — | `https://ogra.org.pk/price-publications` (PDF per effective date) | Pakistan, authoritative | Near-daily | Public record | **Documented, not parsed** |

Notes that matter:

- **OilPrices.pk** is the machine-readable route to OGRA's own numbers: it publishes the
  notified products with the OGRA document id, under a licence that permits
  republication. We treat it as tier 1 because the figures *are* the notification; the
  transcription is the only weak link, which is why the source row keeps and links the
  document.
- **AutoOnes** disagrees with the notification (312 against 315 for 8 December) and lagged
  days behind its own effective date. It is tier 2 and corroboration only.
- **OGRA's own site** is a PDF per day. Parsing PDFs reliably inside a serverless function
  is not something this project does, so the regulator is the authority of record and
  is linked from every Pakistan row rather than scraped.
- **OpenVan.camp** is an aggregator mixing official bulletins and its own station data, so
  its prices are `market_reported`, never `regulated`, and can never outrank a
  notification. Its attribution is a visible link, honoured in the page footer of every
  list and country view, and requests carry `?source=ratenova.vercel.app` as requested.
- Not connected: none were found free and permitted for republication beyond these. No
  paid or trial API is used, and no site is scraped against its terms.

## API

Public reads, `Cache-Control: no-store`, `CORS: *`, and a per-instance ceiling of 120
requests a minute per client.

| Route | Purpose |
| --- | --- |
| `GET /api/v1/fuel-prices` | Every resolved price. `?country=PK&fuel=diesel&status=disputed&availability=verified&q=pak&limit=` |
| `GET /api/v1/fuel-prices/countries` | One row per country with its strongest status and fuel count |
| `GET /api/v1/fuel-prices/types` | Fuel catalogue, provider list, licence and attribution strings |
| `GET /api/v1/fuel-prices/country/PK` | Every fuel for a country, with previous price, history and sources |
| `GET /api/v1/fuel-prices/history/PK?fuel=diesel` | Price history, newest first |
| `GET /api/v1/fuel-prices/status` | Store, version, coverage counts, provider ledger. `?since=<version>&wait=10` long-polls |
| `POST /api/v1/fuel-prices/sync` | Protected: runs a sweep. `Authorization: Bearer $FUEL_SYNC_TOKEN` |

The sync endpoint returns **503 when no token is configured** rather than falling open.

Every response carries `meta.generatedAt`, the store description and whether the data is
durable. The list response also says whether a sweep was started for that request and
what came of it.

## Data model

Four tables, created by `sql/fuel-prices.sql`, all additive:

- `fuel_prices` — one **current** row per provider, country and fuel, with superseded rows
  kept. A re-read of an unchanged price updates `verified_at` only; a changed price
  writes a new row and marks the old one superseded. `retrieved_at` is when the value was
  first seen and does not move, because staleness is measured from it.
- `fuel_source_runs` — one row per provider per sweep: ok or not, how many records, how
  long, and the error if there was one. Source-check logs live here, separate from prices.
- `fuel_sync_locks` — the sweep lock, with an expiry.
- `fuel_meta` — the version counter and the last sweep time.

Row level security is enabled with no policies: only the service role key reaches these
tables, and only from the server.

Unique partial index `fuel_prices_one_current` enforces "one current row" in the database,
not in application code.

## Freshness

Three mechanisms, one engine (`src/lib/fuel/sync.ts`):

1. **Scheduled.** A Cloudflare Worker cron calls the sync endpoint every 15 minutes
   (`ops/fuel-cron/`), with a GitHub Action every 6 hours as a fallback. Vercel Hobby
   cron is once a day, which is why it is not used.
2. **Visitor-triggered.** A request answers from the store immediately and starts a sweep
   only if a provider is due, awaiting it for at most 4 seconds. A slow provider cannot
   turn a page view into a timeout, and the unfinished work is picked up next time.
3. **Event-ish.** The providers publish on a schedule, not a webhook, so "as soon as they
   publish" becomes "ask often enough": 15 minutes for Pakistan, 6 hours for the
   international sweep (quote of the cache the aggregator asks for).

Per provider: its own interval, exponential backoff from 2 minutes to an hour after a
failure, and full isolation — one provider's exception is caught, logged and does not
touch another's rows. One sweep at a time: a store lock with a 90-second expiry, plus an
in-instance promise so two visitors share one sweep.

Source latency and our latency are separate claims: the page shows the effective date
(the government's timing), the observation time where the provider gives one, and when we
last checked. Nothing says "live" about a price that changes once a day.

## Live updates

The page long-polls `/api/v1/fuel-prices/status?since=<version>&wait=9`. The version moves
only when a stored price actually changed, so a re-read that confirms the same figure
does not wake anyone up. When it moves, the page refetches and flashes only the cells
that changed. No websocket, because the data changes a few times a day.

## Currency and units

Local figure as published, USD via the same daily rate file the converter uses, with the
rate's own date stored on the row (`usd_rate_date`) and shown beside the figure. No rate,
no dollar number: an em dash, not a guess.

Units are the source's own. A US gallon price stays a gallon price and carries an exact
per-litre figure beside it (divide by 3.785411784). LPG and CNG per kilogram or cubic
metre get no litre figure at all, because the conversion needs a density we do not have.

## Free tiers, as of 23 November 2026

| Service | Allowance | What this uses |
| --- | --- | --- |
| Vercel Hobby | 100 GB bandwidth a month, function invocations included | Unchanged site plus ~7 small endpoints |
| Cloudflare Workers free | 100,000 requests/day, 5 cron triggers/account, 10 ms CPU per cron | 96 requests/day, 1 trigger |
| Supabase free | 500 MB database, 5 GB egress, unlimited API requests, 2 projects, paused after a week of inactivity | A few MB; the cron keeps the project active |
| GitHub Actions | 2,000 minutes/month private, free on public repos | 4 runs/day, seconds each |

No card is required for any of them. Nothing here claims to be free forever: these are
today's published allowances and they change.

## Setup still to do

1. Create a free Supabase project, run `sql/fuel-prices.sql` in the SQL editor, and set
   `FUEL_SUPABASE_URL` and `FUEL_SUPABASE_KEY` (service role) in Vercel. Without them the
   site runs on an in-memory store that forgets everything on restart, and says so.
2. Set `FUEL_SYNC_TOKEN` in Vercel (`openssl rand -hex 32`). Until then the sync endpoint
   answers 503 and the page depends on visitor-triggered sweeps only.
3. Deploy `ops/fuel-cron` and set the same token as a Worker secret.
4. Optional: add `FUEL_SYNC_TOKEN` as a repository secret for the GitHub fallback.

Verified data path: on 8 December 2026 the cycle ran end to end against live providers
during development and produced petrol 315, HSD 341, SKO 260 and LPG 294.08 for Pakistan
for effective date 2026-12-08, matching the OGRA notification.

## Limits, stated plainly

- Country level only, by design. A regulated price is a ceiling, not what every pump
  charges; freight is added with distance from the depot.
- Only three providers are connected, so coverage is wide but shallow: one aggregator
  opinion for most countries, two independent ones for Pakistan.
- OGRA's own PDFs are not parsed. If OilPrices.pk or AutoOnes stopped publishing, the
  Pakistan data would go stale and be labelled stale, not filled in from elsewhere.
- OpenVan's figures are observations with no effective date, so their history is dated by
  observation and cannot be compared with a notification.
- The dataset is not a fuel-price index: no volumes, no taxes, no subsidies broken out.
- With no database configured, the memory store is per-instance and is labelled as such.
- The long poll holds a function invocation open for up to 12 seconds. On the hobby plan's
  concurrency that is fine for this traffic; it would not be fine for thousands of
  simultaneous visitors, which is the point at which a paid function plan or a hosted
  realtime channel would be the honest next step.

## Tests

`src/test/fuel-verify.test.ts` (accuracy rules), `fuel-sync.test.ts` (adapters, sweep,
store, locking, backoff, USD join), `fuel-units.test.ts` (units, names, search),
`fuel-api.test.ts` (every endpoint, including the protected one), `fuel-page.test.tsx`
(overview, search, filters, disputed evidence, live update, country page), and
`tests/deploy-bundle.test.ts` (every handler loads from only the files Vercel uploads).
