<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logo-inverse.svg">
  <img src="public/logo.svg" alt="ratenova" height="52">
</picture>

# ratenova

A reference currency converter for 340+ published codes: currencies, digital assets, metals and units of account. Every figure is a dated daily rate, not a live quote dressed up as one.

Two-way converter, pair chart with a written readout, a sortable rate sheet you can download, and a page that states the method and its limits.

Built with Vite, React 19, TypeScript and hand-written CSS. No UI kit, no chart library, no analytics, no accounts.

## What it does

- **Every code carries its mark.** 202 currencies show their country's flag, 123 digital assets show the coin logo, the four metals show a bullion mark, and units of account show a globe. Codes the API adds later fall back to a monogram tile instead of a broken image. All marks are local SVG files, so a row never waits on a third party.
- **The readout.** Under the chart, the published window is described in two or three sentences: change, range, average daily move. The arithmetic version is computed from the daily files; if a model key is configured, the same facts are written as prose and labelled as such.
- **A rate sheet, not cards.** Sortable columns, CSV download, pinned comparisons, and a search that understands codes and names.
- **Honest states.** Loading, empty, stale and error each say what happened. A stored copy is labelled with the date it was stored.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck and production build
npm run preview    # serve the build
npm test           # 36 tests: parsing, marks, converter, table, chart, readout, routing, theme
```

`npm run dev` has no serverless functions, so the readout uses the arithmetic version. That is the intended fallback, not a failure.

## Where the rates come from

The site reads the daily JSON files published by [currency-api](https://github.com/fawazahmed0/exchange-api) (`@fawazahmed0/currency-api`), which the project documents as 200+ codes, updated daily. Every request falls back from jsDelivr to the project's pages.dev mirror, because the project's own documentation asks clients to do exactly that.

The browser talks to the CDN directly. Rates never pass through a server of ours.

## The readout endpoint

`api/insights.ts` is a Vercel function. It takes the pair and the daily points, validates them, computes the window statistics server-side, and then:

1. calls the AI gateway for two sentences when `LOVABLE_API_KEY` (or `AI_API_KEY`) is set, or
2. returns the arithmetic readout when it is not.

Optional environment variables:

| Variable | Purpose |
|---|---|
| `LOVABLE_API_KEY` | Key for `ai.gateway.lovable.dev`, the gateway the reference project uses |
| `AI_API_KEY` | Same key under a different name |
| `AI_GATEWAY_URL` | Point at a different chat-completions endpoint |
| `AI_MODEL` | Override `google/gemini-2.5-flash` |

The function never returns a failure to the page: if the model is missing, rate-limited or slow, the response carries the computed readout with `source: 'local'`. Answers are cached for six hours per pair, window and latest rate, and in the browser for the same period.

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
  components/         Masthead, Logo, Ticker, Converter, CurrencyPicker, CurrencyMark,
                      PairChart, InsightPanel, RateTable, CompareList
  pages/              Home, Rates, Pair, Method, NotFound
  styles.css          tokens, base, components, breakpoints
```

## Marks and where they come from

Country flags are public-domain artwork from [flag-icons](https://github.com/lipis/flag-icons) (MIT), vendored into `public/flags` as SVG so nothing is hotlinked. Coin logos come from [web3icons](https://github.com/0xa3k5/web3icons) (MIT) and [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) (MIT), vendored into `public/marks/coins`. Metal, unit and monogram marks are drawn for this project. Details in `public/marks/README.md`.

## Deploy to Vercel

`vercel.json` states the settings explicitly instead of relying on detection:

- framework `vite`, install `npm ci`, build `npm run build`, output `dist`
- a rewrite of every unknown path to `index.html`, so `/rates`, `/method` and `/convert/usd-to-pkr` work on a hard load or a shared link
- one year of immutable caching for hashed files in `/assets`, plus `nosniff` and a referrer policy

`api/` is picked up as serverless functions automatically.

1. Merge the working branch into `main` (production deploys from `main`).
2. In Vercel, choose **Add New > Project** and import `Tabish955/CurrencyConverter`.
3. Keep the root directory empty, framework preset **Vite**, and confirm install `npm ci`, build `npm run build`, output `dist`.
4. Optional: add `LOVABLE_API_KEY` under **Settings > Environment Variables** to turn on written readouts.
5. Deploy. Every later push to `main` redeploys, and every other branch gets its own preview URL.

Other static hosts work the same way, as long as they rewrite unknown paths to `index.html` (and the readout falls back to arithmetic without the function).

## Identity

The mark is a rising rate tick under a nova: the line is the rate, the four-point star is the "nova". Ink tile, paper line, mint spark. It ships as `public/mark.svg`, `public/logo.svg` (with the Newsreader wordmark as outlines), and matching dark variants. On the site the same mark is drawn as a component (`src/components/Logo.tsx`) so it inherits the theme tokens.

Naming, tagline and asset paths live in `src/lib/brand.ts`.
