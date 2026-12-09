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
uses, the date it took effect and a status saying how much evidence stands behind it.

The list shows **one row per country**, with that country's own flag and up to four of its
grades on the row; anything beyond four is on the country page, where every grade,
its change against the previous price and its history live. A flat list of prices would
repeat Pakistan once per grade and make a visitor scan five rows for one diesel figure.

Upstream services are not named in the fuel interface. The figures, the units, the dates
and the evidence stay; the attribution that the open data licences require lives on the
[method page](/method) (Fuel data credits) and in every API response, which keeps the
licence satisfied without turning the page into a list of providers.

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
| European Commission Weekly Oil Bulletin | 1 | `energy.ec.europa.eu/document/download/264c2d0f…` (XLSX) | 27 member states: Euro-super 95, automotive gas oil, heating gas oil, LPG motor fuel | Weekly; prices dated the Monday collected, published Thursday | DG Energy; data.europa.eu marks access public, no explicit licence | **Connected** (category A) |
| data.gov.my | 1 | `storage.data.gov.my/commodities/fuelprice.csv` | Malaysia: RON95, RON97, Peninsular diesel | Weekly | CC BY 4.0 | **Connected** (category A) |
| OilPrices.pk | 1 | `https://oilprices.pk/api/latest`, `/api/price-history` | Pakistan: petrol, HSD, kerosene, LPG | Within minutes of each OGRA notification | CC BY 4.0, attribution required | **Connected** |
| AutoOnes | 2 | `https://api2.autoones.com/api/fuel-prices`, `/history` | Pakistan: petrol, diesel | Nightly | Free to use, credit appreciated | **Connected** (corroboration only) |
| OpenVan.camp | 3 | `https://openvan.camp/api/fuel/prices` (`?country=XX`) | ~160–171 countries | Reported hourly; 6-hour cache requested | CC BY 4.0, visible attribution required | **Connected** |
| Commerce Commission (New Zealand) | 2 | `comcom.govt.nz/…/Fuel-price-monitoring-Data-to-<date>.xlsx` | New Zealand: Regular 91, Premium 95, diesel | Fortnightly | CC BY 4.0 NZ | **Connected** (category B, national mean) |
| OGRA (Pakistan) | — | `https://ogra.org.pk/price-publications` (PDF per effective date) | Pakistan, authoritative | Near-daily | Public record | **Documented, not parsed** |
| MBIE (New Zealand) | — | `mbie.govt.nz/…/weekly-table.csv` | New Zealand, authoritative | Weekly | CC BY 4.0 NZ | **Blocked**: whole domain behind an Imperva challenge since May 2026 |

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

`/api/v1/fuel-prices/countries?sitemap=1` answers the same rows as XML, and `vercel.json`
rewrites `/sitemap.xml` onto it. A sitemap is a country index for a crawler, so it shares
the country-index function: the Hobby plan allows **twelve serverless functions per
deployment**, and every file under `api/` is one. A new endpoint means folding it into an
existing handler, not adding a file.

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

1. **Scheduled.** Whichever clock is deployed: the Cloudflare Worker cron in
   `ops/fuel-cron/` every fifteen minutes, or the GitHub Action in
   `.github/workflows/fuel-sync.yml` every two hours, at :23 because GitHub's scheduler is
   busiest and latest at the top of the hour. Either is sufficient alone; running both
   costs one extra request and cannot produce a wrong number, because a sweep with nothing
   due does nothing. Vercel Hobby cron is once a day, which is why it is not used.
2. **Visitor-triggered.** A request answers from the store immediately and starts a sweep
   only if a provider is due, awaiting it for at most six seconds. A slow provider cannot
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

## History

The country page draws each fuel's own recorded prices over a chosen window: 30 days,
90 days, or everything on record. The window is measured from today, not from the newest
point, so a price that has not moved in a year does not look busy because the axis
stretches. A window with fewer than two changes is stated as such ("only one price in the
last 30 days") rather than drawn as a line or padded with interpolation. Points are the
dates a price took effect, joined by straight segments; the table underneath lists them.

History is only as deep as the store behind it. With Supabase configured, every change is
kept as a superseded row. A store that is younger than the window is filled once from a
provider that publishes its own archive: OilPrices.pk carries every OGRA notification
back to 2015 with the document id, so the last 120 days of Pakistan's notified prices can
be written as history on the first sweep. Those rows are never current, never carry a
dollar figure (the rate on that day is not known), and a notification that repeated the
previous price is folded into the day the price started, which is what "took effect"
means here. The archive is fetched only while the stored series is thin, so it is one
request, once.

Countries whose provider publishes today's figure and nothing else start their history
when their price first moves, and the page says exactly that rather than drawing a line
through a single point. On the in-memory store there is no history at all, and the page
says so.

## Live updates

The page long-polls `/api/v1/fuel-prices/status?since=<version>&wait=8`. The version moves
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

## Where it runs

The Supabase project is in `ap-south-1` (Mumbai) and the functions are pinned to `bom1` in
`vercel.json` so a read and its database are in the same city. Left at the platform default
(`iad1`, Washington) every round trip crossed an ocean, and a route that asks the store three
questions paid for three of them: a one-country read measured 2.0s, of which the rows were
almost nothing.

## Load, caching, and ten thousand visitors at once

The question this answers: what happens when a link is shared and 10,000 people open the
site in the same minute, and does any of it exhaust the providers, the functions or the
database.

Four layers, each with a job:

1. **The CDN holds the answers.** `/api/rates`, `/api/rate` and the fuel read endpoints
   are sent with `s-maxage` (120 s for rates, 60 s for fuel lists, 300 s for history,
   24 h for the fuel catalogue) plus `stale-while-revalidate`, so a crowd is answered by
   the edge, not by a function. Vercel's CDN collapses concurrent identical requests, so
   a thousand people asking at once cost one origin read.
2. **One upstream round per minute per instance.** `collectNewest` is shared inside the
   function: the first request asks the mirrors, everyone else within the minute waits on
   the same promise, and `checkedAt` reports when the mirrors were actually read rather
   than when the response was written. `?fresh=1` bypasses both layers and is marked
   uncacheable.
3. **The store is read once per cached answer.** Supabase's free tier has no request
   quota, but the point is to not ask it a thousand times for the same row.
4. **Providers are asked by the scheduler, not by visitors.** The 15-minute Worker (or
   the 6-hourly GitHub Action) does the sweeping; a visitor-triggered sweep happens only
   when a provider is genuinely overdue and is capped at 4 seconds.

The live channel stays uncached on purpose: `/api/v1/fuel-prices/status` and `/api/watch`
are `no-store`, because a long poll that is cached is not a long poll. Their cost is one
concurrent invocation per open page, which is bounded by Vercel's concurrency limit, not
by the number of visitors who have ever loaded the page.

What this does not do: it does not make an infinite crowd free. It makes the common case
(one daily number, one country list, a hundred thousand readers) cost the origin a
handful of reads per minute. The honest ceiling is stated under Limits.

## Free tiers, as of 23 November 2026

| Service | Allowance | What this uses |
| --- | --- | --- |
| Vercel Hobby | 100 GB bandwidth a month, function invocations included | Unchanged site plus ~7 small endpoints |
| Cloudflare Workers free | 100,000 requests/day, 5 cron triggers/account, 10 ms CPU per cron | 96 requests/day, 1 trigger |
| Supabase free | 500 MB database, 5 GB egress, unlimited API requests, 2 projects, paused after a week of inactivity | A few MB; the cron keeps the project active |
| GitHub Actions | 2,000 minutes/month private, free on public repos | 12 runs/day, about a minute each |

No card is required for any of them. Nothing here claims to be free forever: these are
today's published allowances and they change.

Is the free database enough? Yes, with room to spare. The table keeps one current row per
provider, country and fuel, plus a superseded row per change. Even a pessimistic year —
170 countries, five fuels each, a change every day, kept for 90 days — is about 76,500
history rows at roughly 150 to 250 bytes, so 11 to 19 MB against the 500 MB allowance.
Reads are unlimited on the free plan, so the traffic pattern does not matter to the
quota; the constraint that does matter is the 5 GB egress and the pause after a week of
inactivity, which the sweep schedule prevents. The numbers were checked on 23 November
2026 and are Supabase's published limits, not a promise.

## Setup: what is done, and what is left

Done on 23 November 2026, from this repository:

1. **Supabase free project created** for this feature: `ratenova-fuel`, project ref
   `fqobirkccdwczogeamvj`, region `ap-south-1` (Mumbai), free plan. It is a dedicated
   project, not a table inside somebody else's database.
2. **Schema applied** from `sql/fuel-prices.sql` (four tables, four partial indexes, RLS
   enabled with no policies). Verified: `fuel_prices` 25 columns, `fuel_source_runs`,
   `fuel_sync_locks`, `fuel_meta` present.
3. **Vercel environment variables set** on the project, for production, preview and
   development: `FUEL_SUPABASE_URL` (plain) and `FUEL_SUPABASE_KEY` (the service role key,
   stored as a sensitive variable), so the deployed functions read and write Postgres.
4. **`FUEL_SYNC_TOKEN` set** in Vercel as a sensitive variable, so `POST
   /api/v1/fuel-prices/sync` is open to the scheduler and to nobody else.

Still to do, and only the account owner can do it. Only the first is required; the second
is the same job done by a different clock, and either one alone is enough:

1. **Add the repository secret** `FUEL_SYNC_TOKEN` (Settings → Secrets → Actions) so
   `.github/workflows/fuel-sync.yml` can post a sweep every two hours. Vercel keeps that
   variable write-only, so the reliable route is a fresh one: `openssl rand -hex 32`, put
   it in Vercel's `FUEL_SYNC_TOKEN`, redeploy, then paste the same string into the secret.
2. **Optionally deploy the Cloudflare Worker** in `ops/fuel-cron` with that same token as
   a Worker secret, for quarter-hourly sweeps instead of two-hourly ones. Without it the
   data still moves: on the Action above, and on visitor-triggered sweeps.
3. **Rotate the database password** if you ever want to connect with `psql`: it was
   generated during provisioning and is not stored in this repository.

### The three manual steps, click by click

**First: make one token yourself.** Vercel stores `FUEL_SYNC_TOKEN` as a *sensitive*
variable, which means it can never be read back, by the dashboard or by anything else.
That is the point of it, and it also means a fresh token is easier than recovering the
old one. In a terminal:

    openssl rand -hex 32        # macOS, Linux, Git Bash on Windows
    # PowerShell:
    $b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString('x2') }) -join ''

Keep the 64 character result somewhere safe for the next few minutes. It is used in
three places and nowhere else.

**1. Vercel.** Project → Settings → Environment Variables → `FUEL_SYNC_TOKEN` → edit →
paste → Save for production, preview and development. Then Deployments → newest → ⋯ →
Redeploy, because a changed variable only reaches a new deployment.

**2. Cloudflare, without a terminal.** Sign in to `dash.cloudflare.com` (free, no card) →
Workers & Pages → Create → **Start with Hello World!** → name `ratenova-fuel-cron` →
Deploy → **Edit code** → delete the sample → paste `ops/fuel-cron/worker.js` → Deploy.
Not *Upload your static files*: that box is for pre-built static assets and refuses a
JavaScript file as "a project that requires a build process". A Worker is pasted, never
uploaded. Then Settings → Variables
and Secrets → add a **secret** named `FUEL_SYNC_TOKEN` with the token, and (optional)
a plain variable `SYNC_URL` = `https://ratenova.vercel.app/api/v1/fuel-prices/sync`.
Then Settings → Trigger Events → Cron Triggers → Add → `*/15 * * * *`.

Open the Worker's `workers.dev` URL once: it runs a sweep and answers JSON. A body with
`"ok": true` means the token matches. Then, to stop anyone else using that URL, add a
second secret `CRON_TOKEN` with any other random string; after that the manual trigger
needs an `x-cron-token` header and the cron still runs by itself.

With `wrangler` instead: `cd ops/fuel-cron`, `npx wrangler login`,
`npx wrangler secret put FUEL_SYNC_TOKEN`, `npx wrangler deploy`, `npx wrangler tail`.

**3. GitHub.** Repository → Settings → Secrets and variables → Actions → New repository
secret → name `FUEL_SYNC_TOKEN`, value the same token → Add secret. Test it from the
Actions tab: "Fuel price sweep" → Run workflow. The job posts to the sync endpoint and
prints the HTTP status; `HTTP 200` is success.

**Rotating the database password** (Supabase dashboard → project `ratenova-fuel` →
Project Settings → Database → Reset database password). The site does not use that
password: the functions talk to PostgREST with the service role key. Resetting it
changes only what `psql` and other direct connections use, so nothing on the site needs
redeploying afterwards.

**When something is wrong**, the endpoint says which part: `503` means
`FUEL_SYNC_TOKEN` is not set on the deployment, `401` means the caller's token is not
the one the deployment expects (the two were updated at different times), and `200` with
`"ran": false` means the sweep had nothing due, which is normal between intervals.

Nobody needs to run any SQL by hand: the tables are already there. If the project is ever
paused for a week of inactivity, the cron wakes it; if it is deleted, the site falls back
to the in-memory store and says so on the page.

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
- The long poll holds a function invocation open for up to 8 seconds, and every open page
  holds one. Cached reads scale with the CDN; open long polls scale with the plan's
  concurrency. A hundred simultaneous readers is fine on Hobby; a hundred thousand is the
  point at which a paid function plan or a hosted realtime channel is the honest next step.
- Cached answers are up to a minute old (two for rates). That is a deliberate trade
  against a crowd, and it is why the live channel exists: an open page still learns about
  a change within seconds.

## Tests

`src/test/fuel-verify.test.ts` (accuracy rules), `fuel-sync.test.ts` (adapters, sweep,
store, locking, backoff, USD join), `fuel-units.test.ts` (units, names, search),
`fuel-api.test.ts` (every endpoint, including the protected one), `fuel-page.test.tsx`
(overview, search, filters, disputed evidence, live update, country page), and
`tests/deploy-bundle.test.ts` (every handler loads from only the files Vercel uploads).
