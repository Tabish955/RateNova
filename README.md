# Rate Sheet

A reference currency converter for 300+ published codes: currencies, crypto and metals. Dated daily rates, a two-way converter, a pair chart, a sortable rate sheet you can download, and a page that states the method and its limits.

Built with Vite, React 19, TypeScript and hand-written CSS. No UI kit, no chart library, no analytics, no accounts.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck and production build
npm run preview    # serve the build
npm test           # 25 tests: parsing, converter, table, chart, routing, theme
```

## Where the rates come from

The site reads the daily JSON files published by [currency-api](https://github.com/fawazahmed0/exchange-api) (`@fawazahmed0/currency-api`), which the project documents as 200+ codes, updated daily. Every request falls back from jsDelivr to the project's pages.dev mirror, because the project's own documentation asks clients to do exactly that.

The browser talks to the CDN directly. There is no server of ours in the path and no API key involved.

## Data flow

```
CDN file  ->  src/lib/api.ts  ->  src/lib/store.ts  ->  src/hooks/data.ts  ->  components
             parse + mirror      memory + localStorage      loading/ready/error
```

- A rates file for a base currency is cached for three hours and pruned to the eight most recent bases.
- A chart series is assembled from one file per day, six requests at a time, and cached for six hours. The 90 day view samples every second day, the 1 year view every fourth day, and the caption says so.
- If a request fails and a stored copy exists, the UI shows the stored date and says the copy is stored. If nothing is stored, the UI shows an error state with a retry control.
- Settings (pair, pinned codes, theme) live in local storage under the `rs.` prefix.

## Structure

```
src/
  lib/api.ts          fetch, mirror fallback, history assembly
  lib/store.ts        caches, ranges, preferences
  lib/format.ts       locale-aware amount parsing, rate and date formatting
  lib/currencies.ts   fiat vs asset grouping, popular order
  hooks/data.ts       useCurrencies, useRates, useHistory
  components/         Masthead, Ticker, Converter, CurrencyPicker, PairChart, RateTable, CompareList
  pages/              Home, Rates, Pair, Method, NotFound
  styles.css          tokens, base, components, breakpoints
```

## Deploy to Vercel

The repo is ready to import. `vercel.json` states the settings explicitly instead of relying on detection:

- framework `vite`, install `npm ci`, build `npm run build`, output `dist`
- a rewrite of every unknown path to `index.html`, so `/rates`, `/method` and `/convert/usd-to-pkr` work on a hard load or a shared link
- one year of immutable caching for hashed files in `/assets`, plus `nosniff` and a referrer policy

There are no environment variables and no server functions. The rate files are fetched in the browser.

1. Merge the working branch into `main` (production deploys from `main`).
2. In Vercel, choose **Add New > Project** and import `Tabish955/CurrencyConverter`.
3. Keep the root directory empty, framework preset **Vite**, and confirm install `npm ci`, build `npm run build`, output `dist`.
4. Deploy. Every later push to `main` redeploys, and every other branch gets its own preview URL.

Other static hosts work the same way, as long as they rewrite unknown paths to `index.html`.

## Naming

"Rate Sheet" is a working title. The wordmark and page titles read from `src/lib/brand.ts`, so renaming is one edit.
