<div align="center">

<img src="docs/screenshots/og-card.png" alt="RateNova — every rate, dated. A currency converter and national fuel price reference." width="100%">

<br>

<h1 align="center">
  <img src="public/mark.svg" width="52" height="52" alt="The RateNova mark: a mint nova over a rising rate tick, set in an ink tile" align="middle">
  RateNova
</h1>

**Every rate, dated.** A currency converter and a national fuel-price reference that puts the date behind every figure, names the source it came from, and counts the independent sources that agree with it.

[![Live site](https://img.shields.io/badge/live-ratenova.vercel.app-0c5c46?style=flat-square)](https://ratenova.vercel.app/)
[![Tests](https://img.shields.io/badge/tests-322%20passing-0c5c46?style=flat-square)](#quality)
[![Bundle](https://img.shields.io/badge/bundle-131%20kB%20gzipped-0c5c46?style=flat-square)](#quality)
[![License](https://img.shields.io/badge/license-MIT-0c5c46?style=flat-square)](LICENSE)
[![Accounts](https://img.shields.io/badge/accounts-none-5b5446?style=flat-square)](#privacy-in-plain-words)
[![Dependencies](https://img.shields.io/badge/runtime%20deps-5-5b5446?style=flat-square)](#quality)

[Live site](https://ratenova.vercel.app/) · [Method](https://ratenova.vercel.app/method) · [Fuel prices](https://ratenova.vercel.app/fuel-prices) · [API](#the-api) · [Run it](#run-it-locally)

</div>

---

## The short version

Most converters show you a number and hope you do not ask when it was true. This one is built the other way round: **the date comes first, the source is named, and nothing is dressed up to look live.**

- **340+ codes** — currencies, digital assets, metals and units of account — converted both ways, with amount steppers, a `⌘K` palette, a printable slip and a copyable message that carries its own date.
- **180 countries** of national petrol, diesel, kerosene and LPG prices, each with its effective date, its price definition, and a verdict: *officially verified*, *corroborated*, *single source*, *disputed* or *stale*.
- **Six providers**, including the European Commission's Weekly Oil Bulletin for all 27 member states, Malaysia's Ministry of Finance, and New Zealand's Commerce Commission.
- **No accounts, no markup, no invented quote.** Preferences stay in your browser; the only thing that reaches a third party is an anonymous aggregate page count, disclosed on the [privacy page](https://ratenova.vercel.app/privacy).

> [!NOTE]
> The screenshots below are not mockups. They are photographs of this repository's build, taken by a real browser with [Playwright](https://playwright.dev). See [how they are made](#the-screenshots-are-real).

<br>

<table>
<tr>
<td width="50%"><img src="docs/screenshots/home-light.png" alt="The converter: 1,000 US dollars converts to 281,420 Pakistani rupees at the 9 December 2026 reference rate"><br><sub><b>The desk.</b> Both sides editable, the date attached to the result, and the raw rate one click away.</sub></td>
<td width="50%"><img src="docs/screenshots/home-dark.png" alt="The same converter in dark mode"><br><sub><b>The same page at night.</b> One token set, two themes, no second stylesheet.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/rates.png" alt="The rate sheet: sortable rows, one per currency, with inverse rates"><br><sub><b>The rate sheet.</b> Sortable, searchable, downloadable as CSV, with the inverse rate beside every row.</sub></td>
<td><img src="docs/screenshots/fuel-prices.png" alt="Fuel prices by country, with evidence badges"><br><sub><b>Fuel, by country.</b> One row per country, the fuels it publishes, and how sure we are.</sub></td>
</tr>
<tr>
<td><img src="docs/screenshots/fuel-country.png" alt="Spain: petrol at 1.497 euros per litre, officially verified, with a 90 day chart"><br><sub><b>One country, in full.</b> Every grade it publishes, with history, confidence and the evidence behind it.</sub></td>
<td><img src="docs/screenshots/method.png" alt="The method page, including the open source section"><br><sub><b>The method.</b> Where each figure comes from, what it is not, and the licence it is used under.</sub></td>
</tr>
</table>

<div align="center">
<img src="docs/screenshots/home-mobile.png" alt="The converter on a phone" width="360">
<br><sub><b>390 × 844.</b> The same page on the device most people will actually use.</sub>
</div>

---

## Contents

[What it does](#what-it-does) · [Fuel prices](#fuel-prices-and-the-evidence-behind-them) · [The API](#the-api) · [Run it locally](#run-it-locally) · [How it works](#how-it-works) · [Quality](#quality) · [The screenshots are real](#the-screenshots-are-real) · [Docs](#documentation) · [Deploy](#deploy-to-vercel) · [Licence](#licence-and-credits)

---

## What it does

### A desk, not a search box

Type in either field and the other side follows. The amount steppers scale with the figure — 1 by 1, 250 by 10, 27,000 by 100 — and so do <kbd>↑</kbd> and <kbd>↓</kbd>, with <kbd>Shift</kbd> for ten steps. Every result carries the date it belongs to, the mirror that answered (*via jsDelivr*), and when the page last looked (*checked just now*).

### It knows what day it is, and says so when it is behind

"Today" never comes from the visitor's device. `GET /api/clock` returns the server's time, and every dated decision is made from that — which file to ask for, whether the newest one is today's, when the next is due, the timestamps on a printed slip. A wrong device clock cannot make the page call yesterday's rate today's.

When the newest published day is behind the visitor's day, the desk says so instead of pretending:

> *Reference rate for 23 Nov 2026 · newest published day; today is 24 Nov*
> *The 24 Nov file: due between 10:03 AM and 12:02 PM your time (GMT+5) — usually around 10:32 AM*

Those windows are the measured spread of the publisher's own history, printed in the reader's zone on the corrected clock, so a phone in Karachi reads 10:03 where a laptop in New York reads 00:03 for the same instants.

### It moves when the file moves

A page left open holds one request against the day *after* the one on screen. The moment the publisher writes it, the table, the date line and the figure change together — no reload, no flicker. An idle tab costs one held request per twenty seconds, not a poll per second, and the hold is dropped while the tab is hidden.

### Everything else that earns its place

- **Command palette** — <kbd>⌘K</kbd> or `/` searches a code, a name, a pair or a page.
- **Since your last visit** — each pair remembers the rate this browser last saw, and says how far it has moved. A live ticker cannot tell you what changed while you were away.
- **Chart with a written readout** — 7D, 30D, 90D and 1Y windows, a smoothed line, dotted rules, a marker on the latest point, and a strip of daily moves so the quiet days are visible next to the loud ones.
- **AI insights in eight shapes** — the window described in prose, pointing at whichever fact is most distinctive that day. With no model key configured the same facts come back as an arithmetic readout computed in the browser, which is the intended fallback rather than a failure.
- **A slip you can print or export** — the pair, the amounts, the rate, the publication date and the caveat that a bank adds its own spread, plus up to six more pairs converted from the same day's table. Drawn in the browser; nothing about it leaves the page.
- **Marks for every code** — 202 currencies show their country's flag, 123 digital assets their coin logo, four metals a bullion mark, units of account a globe. All local SVG, so a row never waits on a third party.
- **Honest states** — loading, empty, stale and error each say what happened, and a stored copy is labelled with the date it was stored.
- **Accessibility that is not an afterthought** — a skip link, real landmarks, labelled controls, visible focus, `prefers-reduced-motion` honoured, and a boot splash that never blocks the reader.

## Fuel prices, and the evidence behind them

National prices are harder than exchange rates, because a country's price is a claim about a policy, not a quote from a market. So every figure carries four things: **the price**, **the unit its source uses**, **the date it took effect**, and **the definition** — *notified maximum*, *national average*, or *market reported*. Then it carries a verdict.

| Verdict | What it means |
| --- | --- |
| **Officially verified** | A government or regulator publishes this number, and a second source agrees within tolerance |
| **Corroborated** | Two independent publishers agree, neither of them official |
| **Single source** | One publisher, honestly labelled as one publisher |
| **Disputed** | Sources disagree by more than tolerance — both figures are shown, neither is preferred silently |
| **Stale** | The publisher has not restated it inside its own cadence |

### Six providers, four categories

| Provider | Covers | Category | What makes it usable |
| --- | --- | --- | --- |
| **European Commission** — Weekly Oil Bulletin | 27 EU member states | A | National consumer prices reported under COM(2013) 8737, in EUR per 1000 litres, published every Thursday |
| **data.gov.my** — Ministry of Finance | Malaysia | A | The government's own weekly retail prices as open data, a full history since 2017 |
| **Commerce Commission** | New Zealand | B | A regulator's national mean of station prices, fortnightly |
| **OilPrices.pk** | Pakistan | B | OGRA's notified maximum ex-depot prices, transcribed from the notification PDFs |
| **AutoOnes** | Pakistan | B | Corroboration only: its effective dates have been seen to disagree with its own stamp |
| **OpenVan.camp** | 170+ countries, globally | E | An aggregator that names its own sources per country, which we keep in the record |

Category **A** is a government or regulator publishing its own figure; **B** is an official figure republished by somebody else; **E** is an aggregator. The tier decides who wins a disagreement, and the rule is written down in [docs/fuel-prices.md](docs/fuel-prices.md).

### The bulletin was the interesting one

The Weekly Oil Bulletin is the largest single jump available to this project — one 17 KB spreadsheet, twenty-seven countries, four products — and it is full of traps that a parser written in a hurry gets wrong:

- **The weighted averages are not countries.** The file ends with `EUR27_2020` and `Euro Area 20` rows. They are dropped, because an EU-wide average presented as somebody's national price is exactly the mistake to avoid.
- **The date comes from inside the file**, not from the link or the clock. The Commission's download names go stale; the day in the sheet does not.
- **The date is an Excel serial.** What reaches the parser is `46356`, not `2026-11-30`. Production said so, loudly — *"the bulletin does not state the day its prices belong to"* — while the date sat in cell A2 in plain sight. The fixture now carries the serial, so a regression fails the way production did.
- **Products are found by their headings**, which are printed in three languages in one cell. A parser counting columns would put heating oil in the diesel field the first time the sheet was reordered.
- **Heavy fuel oil is skipped**: priced per tonne, and a tonne is not a litre without a density the file does not publish.

`scripts/check-bulletin.mjs` runs the same parser against the live file and asserts the things a fixture cannot: twenty-seven countries, ISO pairs, petrol and diesel present, a date on every price, and a litre that costs less than ten euros rather than a thousand.

## The API

Every page is built on a public, read-only JSON API. No key, no sign-up, CORS open, quoted freely with attribution.

```bash
# Today's reference rates for one base
curl -s https://ratenova.vercel.app/api/rates?base=USD | jq '.data.rates.pkr'

# The server's date, so your clock never decides what "today" is
curl -s https://ratenova.vercel.app/api/clock

# National fuel prices, one row per country and fuel
curl -s 'https://ratenova.vercel.app/api/v1/fuel-prices?country=ES'

# One country in full: every grade, its history, its sources
curl -s https://ratenova.vercel.app/api/v1/fuel-prices/country/ES

# What the store holds right now, and who last failed
curl -s https://ratenova.vercel.app/api/v1/fuel-prices/status
```

| Endpoint | Answers |
| --- | --- |
| `GET /api/rates?base=USD` | The day's table for one base, with mirror reports |
| `GET /api/rate?base=USD&target=PKR` | One pair, with its date |
| `GET /api/clock` | Server time and date |
| `GET /api/watch?base=USD&date=…` | Long-poll: answers when a newer day exists |
| `GET /api/insights?…` | A written readout of a chart window, or the arithmetic one |
| `GET /api/v1/fuel-prices` | Resolved prices; filters `country`, `fuel`, `status`, `q`, `limit` |
| `GET /api/v1/fuel-prices/countries` | One row per country, for the index |
| `GET /api/v1/fuel-prices/country/{code}` | One country: grades, history, sources |
| `GET /api/v1/fuel-prices/history/{code}` | The raw history of one price |
| `GET /api/v1/fuel-prices/types` | The fuel catalogue |
| `GET /api/v1/fuel-prices/status` | Store, version, provider ledger, freshness |
| `POST /api/v1/fuel-prices/sync` | Runs a sweep — token only, and closed entirely when no token is set |

## Run it locally

```bash
node --version   # 22 or newer
npm ci
npm run dev      # http://localhost:5173
```

```bash
npm run build    # typecheck, then a production build (~400 kB, 131 kB gzipped)
npm run preview  # serve the build
npm test         # 322 tests across 33 files, including a deployment rehearsal
```

`npm run dev` runs the functions in `api/` through a small Vite middleware, so every endpoint can be exercised locally with the same code Vercel runs. With no keys configured the site works end to end: rates come from the public CDN, insights fall back to arithmetic, and fuel prices come from memory or Postgres if you point it there. Copy [`.env.example`](.env.example) to `.env` only if you want the optional pieces.

<details>
<summary><b>Environment variables</b></summary>

| Variable | Needed? | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | No | Turns on written readouts; without it the arithmetic one is used |
| `GROQ_MODEL`, `GROQ_API_URL` | No | Override the model or the endpoint |
| `FUEL_SUPABASE_URL`, `FUEL_SUPABASE_KEY` | No | Durable fuel storage (service role, server-side only). Without them an in-memory store is used and the page says so |
| `FUEL_SYNC_TOKEN` | No | The token the scheduler presents to `POST /sync`. With this unset the endpoint refuses to run rather than being open |
| `FUEL_PROVIDERS` | No | A comma-separated allowlist of provider ids |

</details>

## How it works

```
                        ┌── /api/clock ────────────► server date, the only "today"
public CDN file ────────┤
 (one per day, per base)└── browser direct ────────► src/lib/api.ts ──► store ──► hooks ──► components
                                                       │
                                                       └── mirror fallback: jsDelivr → pages.dev → unpkg

providers ──► sweep ──► Postgres ──► resolve ──► /api/v1/fuel-prices/…──► pages
 (EC, MY, NZ, PK,       (one row     (tier, tolerance,
  PK, world)             per source)  agreement)
```

- A rates file for a base currency is cached for three hours and pruned to the eight most recent bases.
- A chart series is assembled from one file per day, six requests at a time, cached for six hours; the 90-day view samples every second day and the 1-year view every fourth, and the caption says so.
- Fuel prices are stored one row per provider and resolved on read, so a new provider's opinion changes a label without migrating a price, and a disagreement stays visible instead of freezing whichever value arrived first.
- Settings (pair, pinned codes, theme) live under the `rn.` prefix in local storage. Nothing else about you is kept anywhere.

### Why `api/` is plain JavaScript

The thirteen files under `api/` carry no type annotations and every relative import ends in `.js`. That is not a style choice: Vercel assembles each function by parsing the entrypoint **as plain JavaScript** and following its imports. One annotation makes that parse fail, and it fails silently — the entrypoint uploads, the modules it imports do not, and the endpoint returns `500 FUNCTION_INVOCATION_FAILED`. Nothing local reproduces it, because Vite strips types happily.

`tests/deploy-bundle.test.ts` therefore does what the deployer does: trace with `@vercel/nft`, compile each traced file to `.js` under the name Vercel gives it, and load every handler in a bare Node process **from that bundle alone**. Reintroducing an annotation fails the test with the same error the live site once showed. The logic stays fully typed in `src/lib`; only the handler shells are plain.

## Quality

| | |
| --- | --- |
| **322 tests**, 33 files | Parsers, XLSX reading, tier resolution, the converter, chart, palette, routing, theme, the fuel API, the security headers, the CSP hashes, and a full deployment rehearsal |
| **`tsc --noEmit`** | Strict TypeScript across the app and the libraries behind the functions |
| **5 runtime dependencies** | React, React DOM, React Router, and two variable fonts. No UI kit, no chart library, no analytics SDK |
| **~400 kB / 131 kB gzipped** | One entry chunk, one stylesheet, local SVG marks |
| **CSP, report-only** | `default-src 'self'`, no `unsafe-inline` for scripts (the one inline snippet is allowed by its SHA-256 hash), `frame-ancestors 'none'` |
| **No secrets in the repository** | Every key is an environment variable; `.env*` is ignored |

The suite includes tests that would normally live in a staging environment: the deploy rehearsal above, a check that every file in the fuel library is traced into the bundle (listed or not), and a check that the sitemap and robots files agree with the routes.

## The screenshots are real

[`scripts/capture-screenshots.mjs`](scripts/capture-screenshots.mjs) opens the site in a real browser and photographs it: light and dark, desktop and mobile, the rate sheet, the fuel index, a country page and the method page. The social card in `public/og.png` is composed from that same photograph and the site's own `.woff2` typeface, so a shared link looks like the page behind it.

```bash
npm install --no-save playwright
npx playwright install chromium
node scripts/capture-screenshots.mjs        # against https://ratenova.vercel.app
BASE_URL=http://localhost:4173 node scripts/capture-screenshots.mjs
```

The captures in this repository were taken in a sandbox with no internet, so the API answers were replayed from a fixture file (`FIXTURES=/path/to/fixtures.json`). The markup, the styles, the fonts, the interactions and the layout are the real ones; the numbers come out of a drawer. Run the same script with no `FIXTURES` set and it photographs whatever is deployed, live data and all.

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/fuel-prices.md](docs/fuel-prices.md) | Providers, licences, caching, the sweep engine and its schedule |
| [docs/fuel-coverage.md](docs/fuel-coverage.md) | Country-by-country coverage, and what is still missing |
| [docs/seo.md](docs/seo.md) | Search Console, IndexNow, structured data, AI crawlers, and what the code already does |
| [SECURITY.md](SECURITY.md) | Reporting a vulnerability, scope, and the checks the test suite enforces |
| [docs/announcement.md](docs/announcement.md) | The open-sourcing post, in three lengths, for wherever this gets shared |
| [DESIGN.md](DESIGN.md) | The design doctrine: palette, type, composition, motion |
| [sql/fuel-prices.sql](sql/fuel-prices.sql) | The Postgres schema behind the fuel pages |
| [ops/fuel-cron](ops/fuel-cron) | The Cloudflare Worker that owns the sweep schedule |
| [public/marks/README.md](public/marks/README.md) | Where every flag and coin mark comes from |

## Structure

```
api/                    13 handler shells, plain JavaScript on purpose
  rate(s).ts, clock.ts, watch.ts, insights.ts
  v1/fuel-prices/       list, countries, country/{code}, history/{code}, types, status, sync
src/
  lib/api.ts            fetch, mirror fallback, history assembly
  lib/rate-source.ts    mirrors, parsing, reports
  lib/fuel/             providers, xlsx reader, tier resolution, store, sync
  lib/insight-*.ts      window statistics, the brief, the guard, the client
  lib/store.ts          caches, ranges, preferences
  hooks/                data, theme, return rate, document title
  components/           Masthead, Converter, CurrencyPicker, PairChart, InsightPanel,
                        RateTable, CompareList, CommandPalette, Ticker, Footer
  pages/                Home, Rates, Pair, FuelPrices, FuelCountry, Method, Faq,
                        Sources, Privacy, Terms, NotFound
public/
  flags/ (180)  marks/  logo, mark, favicon, social card, manifest, robots, llms.txt
  .well-known/security.txt  the disclosure contact, where a scanner looks for it
scripts/                capture-screenshots.mjs, check-bulletin.mjs
docs/                   seo.md, fuel-prices.md, fuel-coverage.md, announcement.md
tests/                  deployment rehearsal, SEO files
docs/screenshots/       the images in this README
```

## Deploy to Vercel

`vercel.json` states the settings explicitly rather than relying on detection: framework `vite`, install `npm ci`, build `npm run build`, output `dist`, one region, a rewrite of every unknown path to `index.html`, immutable caching for hashed assets, `nosniff`, a referrer policy, `X-Frame-Options: DENY`, a `Permissions-Policy` that turns off camera, microphone, location, payment, USB and browsing topics, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy`, and a `Content-Security-Policy-Report-Only` that names every host the page talks to and hashes both inline scripts.

1. Fork or clone, then import the repository in Vercel.
2. Keep the root directory empty and confirm **Vite**, `npm ci`, `npm run build`, `dist`.
3. Optional: add `GROQ_API_KEY` and the `FUEL_*` variables for production data.
4. Deploy. Every push to `main` redeploys; every other branch gets a preview URL marked `noindex`.

Any static host works too, as long as unknown paths rewrite to `index.html` — the readout then falls back to arithmetic, which is the intended behaviour without a function.

## Privacy in plain words

No accounts, no sign-in, no cookies for preferences (local storage, `rn.` prefix, clearable at any time). The only third party that hears from a visit is Google Analytics 4, for aggregate page counts, disclosed on the [privacy page](https://ratenova.vercel.app/privacy) and named in the CSP — and if your browser sends Do Not Track or Global Privacy Control, the tag is never requested at all. The converter itself sends nothing anywhere: the arithmetic happens in your browser.

## Security

There is no account to take over and no payment to divert, which removes most of what usually goes wrong. The rest is written down rather than assumed:

- [SECURITY.md](SECURITY.md) — what is in scope, how to report, and what happens next.
- [`/.well-known/security.txt`](public/.well-known/security.txt) — the same contact, where a scanner expects to find it.
- **No secret reaches a browser.** Every key is a server environment variable; `tests/security.test.ts` fails the build if a credential shape appears in `src/`, `api/`, `public/` or `index.html`.
- **The database is not on the internet.** Postgres has row-level security on, no policies, and no table privileges for `anon`.
- **Every public read is rate-limited per address**, and the only write endpoint requires a token compared in constant time.
- **Both inline scripts are pinned by SHA-256** in the Content-Security-Policy, so an injected script cannot run even if it gets into the markup.

If you find a figure that is wrong — or a source that has changed its shape — an issue here is the fastest route to a fix, and a pull request is welcome. The method page says the same thing, in the product: [ratenova.vercel.app/method](https://ratenova.vercel.app/method).

## Licence and credits

MIT — see [LICENSE](LICENSE). The data belongs to the people who publish it, and each source is used under its own terms, listed on the method page and in [docs/fuel-prices.md](docs/fuel-prices.md).

Country flags are public-domain artwork from [flag-icons](https://github.com/lipis/flag-icons) (MIT). Coin logos come from [web3icons](https://github.com/0xa3k5/web3icons) (MIT) and [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) (MIT). Metal, unit and monogram marks are drawn for this project. Type is [Newsreader](https://fonts.google.com/specimen/Newsreader) and [Libre Franklin](https://fonts.google.com/specimen/Libre+Franklin), both SIL Open Font License, served locally.

<div align="center">
<br>
<sub>Built with Vite, React, TypeScript and hand-written CSS. The nova is the star; the line is the rate.</sub>
</div>
