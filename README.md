<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logo-inverse.svg">
  <img src="public/logo.svg" alt="ratenova" height="52">
</picture>

# ratenova

[![Live site](https://img.shields.io/badge/live-ratenova.vercel.app-0c5c46?style=flat-square)](https://ratenova.vercel.app/)
<<<<<<< HEAD
[![Tests](https://img.shields.io/badge/tests-276%20passing-0c5c46?style=flat-square)](#run-it)
=======
[![Tests](https://img.shields.io/badge/tests-273%20passing-0c5c46?style=flat-square)](#run-it)
>>>>>>> origin/main
[![Bundle](https://img.shields.io/badge/bundle-133%20kB%20gzipped-0c5c46?style=flat-square)](#run-it)
[![License](https://img.shields.io/badge/license-MIT-0c5c46?style=flat-square)](LICENSE)
[![No accounts](https://img.shields.io/badge/accounts-none-5b5446?style=flat-square)](#privacy)

**A free currency converter and country-by-country fuel price tracker built on dated, sourced reference rates.** 340+ codes — currencies, digital assets, metals and units of account — plus national petrol, diesel, kerosene and LPG prices with the evidence behind each figure.

Every number carries the date it belongs to, the file it came from, and the count of independent sources that agree on it. No accounts, no tracking, no invented "live" quote.

- **Convert** anything to anything with a two-way desk, amount steppers, a command palette (`⌘K`), and a printable slip.
- **Chart** the pair over 7 or 30 days with a written readout and a strip of daily moves.
- **Prices** for 180 monitored countries, one row per country, each showing the fuels it publishes, the date the price took effect, and whether it is official, corroborated, single-source or disputed.
- **You** choose the currency figures are shown in — guessed from your locale once, then yours to change for good — so a fuel price arrives in your money, not in someone else's.
- **Method** stated in full: where each figure comes from, what it is not, and the licences the sources are used under.

Two-way converter, pair chart with a written readout, a sortable rate sheet you can download, and a page that states the method and its limits.

Built with Vite, React 19, TypeScript and hand-written CSS. No UI kit, no chart library, no analytics, no accounts.

### Documentation

| Document | What it covers |
| --- | --- |
| [docs/fuel-prices.md](docs/fuel-prices.md) | Fuel providers, licences, caching, the sweep engine, and the schedules |
| [docs/seo.md](docs/seo.md) | Google Search Console, Bing Webmaster Tools, IndexNow, and what the code already does |
| [DESIGN.md](DESIGN.md) | The design doctrine: palette, type, composition, motion |
| [sql/fuel-prices.sql](sql/fuel-prices.sql) | The Postgres schema behind the fuel pages |
| [ops/fuel-cron](ops/fuel-cron) | The Cloudflare Worker that owns the sweep schedule |

## Fuel prices

National fuel prices for every country with a verifiable source, with the evidence
behind each figure, are served at `/fuel-prices` and under
`/api/v1/fuel-prices/…`. Providers, licences, free-tier limits and the setup steps
still required are documented in [docs/fuel-prices.md](docs/fuel-prices.md), and the
database schema is [sql/fuel-prices.sql](sql/fuel-prices.sql).

## What it does

- **Amount steppers.** The converter opens at 1 unit. Hovering the amount field reveals up and down arrows that move the figure by a step that scales with it (1 by 1, 250 by 10, 27,000 by 100); ArrowUp and ArrowDown do the same from the keypad, Shift for ten steps.
- **Command palette.** Press `⌘K` (or `/`) anywhere to search a code, a name, a pair or a page. Arrow keys move, Enter opens.
- **Since your last visit.** Each pair remembers the rate this browser last saw it at, and the converter states how far it has moved since. A live ticker cannot tell you what changed while you were away.
- **Say what it stores.** A privacy page linked in the footer states the local storage keys, what a request carries, and the only thing that reaches the AI service.
- **Copy the conversion, not just a number.** The copy control on the desk writes a message that can stand on its own: `💱 USD 🇺🇸 100.00 → PKR 🇵🇰 27,638.23`, the rate, the date it belongs to, a line saying it is not a quote, and the address. Flags come from the same country map the page uses; digital assets and metals get a coin and a balance instead.
- **Print or export a slip.** Both actions open the slip first, so nothing is exported that was not asked for: the pair, the amounts, the rate, the publication date and the caveat that a bank adds its own spread. Up to six more pairs can be added there — KWD to PKR, USD to EUR, a gram of gold into rupees — each converted from its own first currency and priced off the same day's table, so no second request is made. A seventh pair is refused with a line saying the slip holds six, and a pair already listed is refused the same way. Every row carries both of its marks, on screen and in the PDF; codes without artwork get a monogram tile, the artwork is drawn in the browser, and nothing about the slip leaves the page.
- **Every code carries its mark.** 202 currencies show their country's flag, 123 digital assets show the coin logo, the four metals show a bullion mark, and units of account show a globe. Codes the API adds later fall back to a monogram tile instead of a broken image. All marks are local SVG files, so a row never waits on a third party.
- **AI insights, in eight shapes.** Under the chart, the published window is described in prose, and the shape changes with every ask: a range-led line, an average-led one, the path against the net change, a run of days, the sharpest day, the last few days, a question answered, or a one-line figure strip. Regenerate moves the shape as well as the figures, a new pair starts from its own shape, and an answer that opens with the same words as the one on screen is thrown back and rewritten. The arithmetic version is computed from the daily files and is on screen from the first render; when a model key is configured the same facts come back as prose and the tag says so. A copy control puts the readout on the clipboard with its pair and date attached.
- **A rate sheet, not cards.** Sortable columns, CSV download, pinned comparisons, and a search that understands codes and names.
- **A chart built for seven and thirty days.** 7D and 30D windows over a smoothed line with a gradient under it, dotted rules, a marker on the latest point, and a strip of daily moves so the quiet days are visible next to the loud ones.
- **It moves when the file moves.** A page left open holds one request that asks the mirrors for the day *after* the one on screen, four times a second. The moment the publisher writes it, the table, the date line and the figure change together — no reload, no waiting for a refresh, and no visible flicker. An idle tab costs one held request per twenty seconds, not a poll a second.
- **It says when the next file is due.** Showing yesterday's rate on a morning when that is simply what has been published looks broken, however right it is. So when the newest published day is behind the visitor's day, the desk adds a line naming the missing file and the window it is expected in — *"The 25 Nov file: due between 10:03 AM and 12:02 PM your time (GMT+5) — usually around 10:32 AM"* — and says so differently once the window is open (*due any moment*) or past (*late … this page is listening*). The times are the measured spread of the publisher's own history, and they are printed in the reader's zone on the corrected clock, so a phone in Karachi reads 10:03 where a laptop in New York reads 00:03 for the same instants.
- **Honest states.** Loading, empty, stale and error each say what happened. A stored copy is labelled with the date it was stored.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck and production build
npm run preview    # serve the build
<<<<<<< HEAD
npm test           # 276 tests: parsing, marks, converter, table, chart, insights, brief, share text, palette, routing, theme, plus the deploy rehearsal
=======
npm test           # 273 tests: parsing, marks, converter, table, chart, insights, brief, share text, palette, routing, theme, plus the deploy rehearsal
>>>>>>> origin/main
```

`npm run dev` serves the five functions in `api/` — `insights`, `clock`, `rates`, `rate` and `watch` — through a small Vite middleware, so all of them can be tested locally with the same code Vercel runs. With no key configured the panel shows the arithmetic version — the intended fallback, not a failure.

## Why `api/` is plain JavaScript (maintainer note)

The five files in `api/` carry no type annotations, no `import type` and no `as` casts, and every relative import in them ends in `.js`. That is not a style choice; it is the only way a multi-file function survives deployment.

Vercel assembles each function by parsing the entrypoint **as plain JavaScript**, following its imports, and only then compiling what it found. A single annotation makes that parse fail, and the failure is silent: the entrypoint itself is still uploaded, the modules it imports are not, and every request to the endpoint dies as `500 FUNCTION_INVOCATION_FAILED`. Nothing local reproduces it, because `npm run dev` and the test suite resolve the same files with Vite, which strips types happily.

`tests/deploy-bundle.test.ts` therefore does what the deployer does — trace with `@vercel/nft`, compile each traced file to `.js` under the name Vercel gives it, and load each handler in a bare Node process from that bundle alone. Reintroducing a type annotation in `api/` fails that test with the same `ERR_MODULE_NOT_FOUND` the live site showed.

The logic stays in `src/lib`, in full TypeScript; only the handler shells are plain. `api/clock.ts` has no imports at all, so it answers even if the tracer ever stops finding things again.

## Where the rates come from (maintainer note)

The site reads the daily JSON files published by [currency-api](https://github.com/fawazahmed0/exchange-api) (`@fawazahmed0/currency-api`), which the project documents as 200+ codes, updated daily. Every request falls back from jsDelivr to the project's pages.dev mirror, because the project's own documentation asks clients to do exactly that.

Each daily file is also published under a tag named for its date, so the site asks for today's file first. The alias that serves "latest" is resolved and then cached by the CDN, and it can keep answering with yesterday's version for hours after today's is published — which is how a page ends up a day behind while a site reading the same files is current.

So the day's file is requested from **three independent mirrors at once** — jsDelivr, the project's Cloudflare host and unpkg — and the reply whose own `date` field is the latest wins. The first host to answer does not win, and a stale reply cannot beat a fresh one. When no mirror has today's file yet, the aliases are asked and compared the same way, with the request scoped to the day (`?d=YYYY-MM-DD`) so a cached reply from yesterday cannot be reused. A manual refresh adds a per-second cache buster on top.

The page also asks **our own endpoint**, `/api/rates`, in the same breath. `api/rates.ts` runs the identical comparison on Vercel's network (`src/lib/rate-source.ts` is shared by both, so the two paths cannot drift), and returns the winning file with its provenance. Two independent answers, one from the visitor's network and one from ours, mean a single stale cache — at a CDN edge, on the visitor's line, or in a function instance — cannot hold the page back.

The publish times matter as much as the dates. The day's file is never live at midnight: measured over the sixty published days to 27 Nov 2026, it appeared at 04:08 UTC one day in ten, 05:03 a quarter of the time, 05:32 at the median, 06:05 three days in four, 07:02 nine days in ten, and as late as 09:23. In Pakistan (UTC+5, no daylight saving) that is 09:08 to 12:02, usually about 10:32, occasionally after 14:00. Until it lands, yesterday's file is the newest one that exists — so a figure can legitimately change mid-morning, and the desk says which day it is showing rather than implying it is today's.

Those minutes are the only numbers in the arrival line, kept as `PUBLISH_UTC` in `src/lib/freshness.ts` (a quarter, the median, nine in ten). They are instants, not times of day: `arrivalNote` formats them in the reader's zone with `Intl`, so one window reads as 10:03–12:02 in Karachi, 00:03–02:02 in New York and 05:03–07:02 in London in winter. The zone comes from the browser because a zone is a place, not a clock; the *instant* it is rendered against comes from `/api/clock`, never from the device.

That endpoint is also the receipt. Opened in a browser it prints, in order: a sentence naming the pair, the figure, the day the file belongs to and the minute we looked; the whole table; then one line per mirror with its status, the date inside its reply and how long it took; then the deploy the function is running. Nothing is cached (`Cache-Control: no-store`). The desk links to it as *"check the raw rate"*, so a figure can always be traced to the thing that produced it:

```
https://ratenova.vercel.app/api/rates?base=USD&target=PKR
```

Its compact twin answers one pair in five fields — `date`, `rate`, `source`, `fetchedAt`, `upstreamUrl` — which is what another service's diagnostic endpoint can be compared against field by field, from a phone:

```
https://ratenova.vercel.app/api/rate?from=USD&to=PKR
```

A page left open watches for the next day instead of waiting for a clock. `api/watch.ts` holds one request for up to twenty seconds and, inside it, asks the fast mirrors for the day *after* the one on screen every 250 ms — a file that does not exist yet, so the answer is a miss in milliseconds until the publisher writes it, at which point one mirror answers with a file whose own `date` is later. Every probe carries a cache buster, so an edge holding yesterday's miss cannot hide today's file. The reply carries the whole table, so the page applies it without a second round trip. One channel per base serves every component watching the same currency (`src/lib/live.ts`), the hold is dropped while the tab is hidden, and a deployment without the endpoint goes quiet after one attempt rather than retrying. The function is given `maxDuration: 30` in `vercel.json` to sit above its twenty-second hold.

The desk prints when it last looked — *"checked just now"*, then *"checked 8 min ago"* — the mirror that answered (*"via unpkg"*), and a failed request says so: *"Could not refresh just now — stored copy from 13:05"*. The footer carries the deployed commit, so "am I looking at the release I was told about" has an answer on the page itself.

The browser still talks to the CDNs directly as well; the endpoint is a second, independent path rather than a proxy in front of them.

"Today" does not come from the visitor's device. `GET /api/clock` returns the server's time, the page keeps the offset, and every dated decision — which file to ask for, whether the newest one is today's, when the next file is due, the timestamps on a printed slip — is made from that. A wrong device clock cannot make the page call yesterday's rate today's, and when the newest published day is behind the visitor's day the desk says which day it is showing and when the next one is expected: *"Reference rate for 23 Nov 2026 · newest published day; today is 24 Nov"*, then *"The 24 Nov file: due between 10:03 AM and 12:02 PM your time (GMT+5) — usually around 10:32 AM"*. A stored copy from before the day's file appeared is re-checked after fifteen minutes rather than three hours.

The interface does not name the upstream project: the method page, footer and converter describe the file as one public daily reference file. This section is the maintainer record of what that file is.

## Asking the other app

`LOVABLE.md` holds a paste-ready brief for the Lovable project that reports different figures from
the same published files: it asks for one upstream URL, one raw body, and one public read-only
endpoint, and it asks for no key of any kind. Nothing in this repository depends on that app.

## The AI insights endpoint

`api/insights.ts` is a Vercel function that talks to [Groq](https://console.groq.com). It takes the pair and the daily points, validates them, computes the window statistics server-side, and then:

1. asks Groq (`llama-3.3-70b-versatile`) for two sentences built only from those numbers, or
2. returns the arithmetic readout when no key is set, or when the answer is rejected.

**Where the key goes.** The key is only ever an environment variable; no key is written into the repository, so nothing secret can be committed, pushed or copied out.

- Local: copy `.env.example` to `.env` and set `GROQ_API_KEY`. Vite hands server code its environment, and only names without the `VITE_` prefix stay off the client bundle.
- Vercel: **Settings → Environment Variables** → `GROQ_API_KEY`, for Production and Preview, then redeploy.

The endpoint is a serverless function, so the key never reaches a browser. `GET /api/insights` reports whether one is configured without revealing it.

| Variable | Purpose |
|---|---|
| `GROQ_API_KEY` | The Groq key. Set it here and nowhere else. |
| `GROQ_MODEL` | Override `llama-3.3-70b-versatile` |
| `GROQ_API_URL` | Point at a different OpenAI-compatible chat-completions endpoint |

**Why the answers stay on topic.** `src/lib/insight-prompt.ts` writes the brief: the pair, both dates, the open, close, high, low and average, the change, the average daily move, the largest single day, the up and down day counts, the last five days, the current run, where the latest rate sits in its range, and the most distinctive feature of the window. The answer is then checked before it is shown — it has to name the pair, quote at least two figures, stay within 40–600 characters, and avoid markdown, refusals and any mention of models, data or sources. A rejected answer is asked once more with the reason; if it fails again the arithmetic readout is used.

The function never returns a failure to the page: if the model is missing, rate-limited, slow (12 s) or off-topic, the response carries the computed readout with `source: 'local'` and a short `reason`. Answers are held server-side for ten minutes per pair, window and latest rate, and a request marked `fresh` (the Regenerate control) skips that cache. Nothing is cached in the browser, so a reload always asks again.

**Limits.** The endpoint answers at most 8 requests a minute and 150 a day per address, before it looks at the body, so malformed traffic is capped too. A refused caller gets `429` with `Retry-After`, and the panel quietly prints the computed readout instead. Point dates must be real `YYYY-MM-DD` calendar days, and a window carries at most 120 points. The counters live in the running instance's memory — Vercel may run several and recycle them, so this is a first line rather than a guarantee; the durable stop is a spending cap on the model key.

`GET /api/insights` answers `{ configured: true | false }` so a deployment can be checked without spending a token, and without naming the model to a stranger.

## Data flow

```
CDN file  ->  src/lib/api.ts  ->  src/lib/store.ts  ->  src/hooks/data.ts  ->  components
             parse + mirror      memory + localStorage      loading/ready/error

daily points -> src/lib/insight-core.ts -> /api/insights -> src/lib/insight.ts -> InsightPanel
                statistics + readout      model or maths      fetch + cache
```

- A rates file for a base currency is cached for three hours and pruned to the eight most recent bases.
- A chart series is assembled from one file per day, six requests at a time, and cached for six hours. The 90 day view samples every second day, the 1 year view every fourth day, and the caption says so.
- If a request fails and a stored copy exists, the UI shows the stored date and says the copy is stored. If nothing is stored, the UI shows an error state with a retry control.
- Settings (pair, pinned codes, theme) live in local storage under the `rn.` prefix.

## Structure

```
api/insights.ts       serverless readout, model or arithmetic
public/flags/         180 country flags (ISO-3166, 4:3)
public/marks/         coin logos, metal marks, unit mark
public/*.svg|png      logo, mark, favicon, social card, manifest
src/
  lib/api.ts          fetch, mirror fallback, history assembly
  lib/store.ts        caches, ranges, preferences
  lib/units.ts        code → kind, flag country, mark availability
  lib/insight-core.ts window statistics and the arithmetic readout
  lib/insight.ts      endpoint call, cache, fallback
  lib/format.ts       locale-aware amount parsing, rate and date formatting
  lib/currencies.ts   currency list, popularity order
  hooks/data.ts       useCurrencies, useRates, useHistory
  hooks/useReturnRate.ts  last-seen rate per pair, for the since-your-last-visit delta
  components/         Masthead, Logo, CommandPalette, Ticker, Converter, CurrencyPicker,
                      CurrencyMark, PairChart, InsightPanel, RateTable, CompareList
  pages/              Home, Rates, Pair, Method, NotFound
  styles.css          tokens, base, components, breakpoints
```

## Marks and where they come from

Country flags are public-domain artwork from [flag-icons](https://github.com/lipis/flag-icons) (MIT), vendored into `public/flags` as SVG so nothing is hotlinked. Coin logos come from [web3icons](https://github.com/0xa3k5/web3icons) (MIT) and [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) (MIT), vendored into `public/marks/coins`. Metal, unit and monogram marks are drawn for this project. Details in `public/marks/README.md`.

## Deploy to Vercel

`vercel.json` states the settings explicitly instead of relying on detection:

- framework `vite`, install `npm ci`, build `npm run build`, output `dist`
- a rewrite of every unknown path to `index.html`, so `/rates`, `/method` and `/convert/usd-to-pkr` work on a hard load or a shared link
- one year of immutable caching for hashed files in `/assets`, plus `nosniff`, a referrer policy, `X-Frame-Options: DENY`, a `Permissions-Policy` that turns off camera, microphone, location, payment and USB, and a `Content-Security-Policy-Report-Only` policy that names the two rate hosts in `connect-src` (start in report-only, tighten once it is quiet)

`api/` is picked up as serverless functions automatically.

1. Merge the working branch into `main` (production deploys from `main`).
2. In Vercel, choose **Add New > Project** and import `Tabish955/CurrencyConverter`.
3. Keep the root directory empty, framework preset **Vite**, and confirm install `npm ci`, build `npm run build`, output `dist`.
4. Optional: add `GROQ_API_KEY` under **Settings > Environment Variables** (Production and Preview) to turn on written readouts. No key belongs in the code.
5. Deploy. Every later push to `main` redeploys, and every other branch gets its own preview URL.

Other static hosts work the same way, as long as they rewrite unknown paths to `index.html` (and the readout falls back to arithmetic without the function).

## Identity

The mark is a rising rate tick under a nova: the line is the rate, the four-point star is the "nova". Ink tile, paper line, mint spark. It ships as `public/mark.svg`, `public/logo.svg` (with the Newsreader wordmark as outlines), and matching dark variants. On the site the same mark is drawn as a component (`src/components/Logo.tsx`) so it inherits the theme tokens.

Naming, tagline and asset paths live in `src/lib/brand.ts`.
