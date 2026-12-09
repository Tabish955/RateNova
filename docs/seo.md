# Getting RateNova indexed

Two jobs: make the site findable, and make the repository findable. The repository half is
in the README; this file is the site half, in the order that gets results fastest.

## What the code already does

| Thing | Where | Why |
| --- | --- | --- |
| Title and description per page | `src/hooks/useDocumentTitle.ts`, called by every page | A single-page app that never changed its title would present six pages as one |
| Static `<title>`, description, canonical | `index.html` | What a crawler sees before any JavaScript runs |
| Open Graph and Twitter cards | `index.html` | A shared link renders as a card, not a bare URL |
| Structured data (`WebSite`, `Organization`, `WebApplication`, `Dataset`) | `index.html`, in one `application/ld+json` block | Names the site, the app and the fuel dataset as things, not as text |
| `robots.txt` | `public/robots.txt` | Allows everything but `/api/`, and points at the sitemap |
| Sources page | `/sources`, from `/api/v1/fuel-prices/types?registry=1` | Says who is behind every price, which is the page a sceptical reader and a search engine both want |
| `sitemap.xml` | `/api/v1/fuel-prices/countries?sitemap=1`, rewritten from `/sitemap.xml` in `vercel.json` | One URL per country, generated from the live store, cached an hour. It shares the country-index function because the Hobby plan allows twelve serverless functions per deployment, and a sitemap is a country index |
| `X-Robots-Tag: noindex` on every host except the real one | `vercel.json` | Preview and branch deployments serve the same pages; without this they compete with the site in the index |
| Questions page with `FAQPage` structured data | `/faq`, `src/pages/Faq.tsx` | Answers the questions people search for, in markup a search engine can quote |
| Terms page | `/terms` | A reader can see what the site does and does not promise before relying on a figure |
| Verification file for Google | `public/googlebacda8490f0b897b.html` | File-method ownership proof, served verbatim |
| Security headers | `vercel.json` | CSP and friends; nothing here blocks a crawler |

Two things the code cannot do for you: prove you own the site to a search engine, and ask
for a first crawl. Both are console jobs.

## 1. Google Search Console

1. Go to `search.google.com/search-console` and sign in with the Google account you want
   to own the property.
2. **Add property**. Choose **URL prefix** (simplest) and enter
   `https://ratenova.vercel.app/` — with the trailing slash. Choose **Domain** instead if
   you later buy a custom domain and want it to cover every subdomain; that method needs a
   DNS TXT record, and a `*.vercel.app` name has no DNS zone you control, so URL prefix is
   the right choice today.
3. Verification. **Already done, by the HTML file method.**

   `public/googlebacda8490f0b897b.html` holds one line, exactly as Google issued it:

   ```text
   google-site-verification: googlebacda8490f0b897b.html
   ```

   `src/test/seo-files.test.ts` reads the file and fails if either half of that string is
   ever changed, because a renamed file or an edited body fails verification silently.
   Vercel serves existing files before it applies the SPA rewrite, so the path resolves at
   the site root; no route was needed.

   If a future property needs verifying again, both remaining methods still work: the
   `<meta name="google-site-verification" ...>` tag has a commented placeholder in
   `index.html`, and a new HTML file only needs dropping into `public/`.

4. **Sitemaps** (left menu) → *Add a new sitemap* → enter `sitemap.xml` → **Submit**. Status
   should read *Success* within a day.
5. **URL inspection** (top bar) → paste `https://ratenova.vercel.app/` → wait for the
   check → **Request indexing**. Do the same once for `/rates`, `/fuel-prices`,
   `/method` and a couple of `/fuel-prices/PK` style pages. Do not request more than a few
   a day; it is a queue, not a button.
6. Come back in a week. *Pages* tells you what is indexed; *Experience* and *Core Web
   Vitals* fill in once there is traffic.

## 2. Bing Webmaster Tools

1. Go to `bing.com/webmasters` and sign in (a Microsoft account).
2. The fastest route: **Import from Google Search Console**. It copies the site, its
   verification and its sitemap in one step.
3. Otherwise, add the site manually and paste the `<meta name="msvalidate.01" ...>` line
   into `index.html` beside the Google one — the placeholder is already there, commented.
4. **Sitemaps** → submit `https://ratenova.vercel.app/sitemap.xml`.
5. Bing powers DuckDuckGo and powers ChatGPT's browsing, so its index is worth the five
   minutes even if its own traffic is small.

## 3. IndexNow (optional, ten minutes)

Bing, Yandex and Seznam accept instant URL notifications. The key is a file you host:

1. Generate any 32+ character hex string, e.g. `openssl rand -hex 16`.
2. Put it in a file named `<the key>.txt` in `public/`, containing the key itself.
3. Submit `https://ratenova.vercel.app/<the key>.txt` once to
   `https://api.indexnow.org/indexnow` with the URL list. After that, a deployment that
   changes prices can ping it again. Not required for Search Console; skip it if you are
   short on patience.

## 4. On-page checklist, already satisfied

- One `<h1>` per page, real headings under it, no keyword stuffing.
- Every country page has a stable, readable URL: `/fuel-prices/PK`, not `?c=PK`.
- Text a person would read: the method page explains where numbers come from and what they
  are not, which is what a search engine uses to judge the page.
- Fast by construction: the list answers from the store in about a second, and the static
  bundle is 398 kB (128 kB gzipped).
- No cookie banner, no interstitials, no autoplay: nothing between a reader and the page.
- `lang="en"` on `<html>`, which is what tells a crawler the page's language.

## 5. A checklist from outside, audited

A widely shared "micro-tool website checklist" asks for ten things. Here is what this
repository does about each, including the two that were deliberately refused.

| Asked for | State |
| --- | --- |
| Logo and favicon, generated properly | Done: `public/logo.svg`, `favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `site.webmanifest` |
| Mobile responsive | Done by hand, one stylesheet, no framework |
| On-page SEO copy | Done: a lede and real prose on every page, not a keyword block |
| FAQ section with `FAQPage` JSON-LD | Done: `/faq`, eight questions and answers that match the code |
| Privacy policy | Done: `/privacy` |
| About page | Done: `/method` carries it, including the licences |
| Terms and conditions | Done: `/terms` |
| Contact page | Not a page: an issue on the repository is the contact route, and it is stated on `/terms` |
| Error pages (404, 500) | 404 done: `/anything-else` renders a real page with a way back. A 500 is a server failure the SPA never sees; Vercel answers it, and inventing a client page for it would not help |
| `robots.txt` | Done: allows everything but `/api/`, points at the sitemap |
| `sitemap.xml` | Done: generated from the live store, one URL per country |
| Google Analytics | **Used, and disclosed.** GA4 measures aggregate page visits only, is named on the privacy page, and is allowed by its own hosts in the report-only CSP. It receives no conversion figures and nothing that identifies a visitor; Search Console still carries the search-side reporting |
| `_headers` file for Cloudflare Pages | Not applicable: this deploys to Vercel, where the equivalent is `vercel.json` `headers`. The useful half of that idea is kept: preview hosts now send `X-Robots-Tag: noindex` |

## 6. What not to do

- Do not buy links or submit to "1,000 directories". It is the fastest way to be ignored.
- Do not add hidden text or a wall of keywords. The pages already say what they are.
- Do not expect `vercel.app` subdomains to rank for competitive terms such as "currency
  converter". They can rank for long-tail, specific queries ("petrol price in Pakistan
  today", "USD to PKR rate 8 December 2026") because those match what the site uniquely
  has: a dated, sourced number. A custom domain later is worth more than any on-page trick.

## 7. Measuring it

- Search Console → **Performance**: queries, impressions, click-through. Give it two weeks
  before drawing conclusions.
- Bing Webmaster → **Search performance**, same idea.
- Both consoles accept a second owner. If you want an analytics tool as well, Vercel
  Analytics is one switch in the project dashboard and needs no script tag.

## 8. Answer engines, in 2026

Search is no longer the only door. A large share of "what is the dollar rate today"
questions now end in a generated answer, and a generated answer quotes whatever it can
read cleanly. Three things make this site easy to quote, and all three are in the repo:

- **`/llms.txt`** — one plain-text page describing the site, its API, its licence and how
  to cite a figure *with its date*. Cheap to maintain, and it is what a model crawler
  reads when it wants a summary rather than a scrape.
- **`robots.txt` names the crawlers explicitly.** `GPTBot`, `OAI-SearchBot`,
  `ChatGPT-User`, `ClaudeBot`, `Claude-SearchBot`, `PerplexityBot` and `Google-Extended`
  each get `Allow: /` and `Disallow: /api/`, so a blocked-by-default bot policy cannot
  quietly remove the site from the answers people read.
- **Structured data that matches the pages.** `WebSite`, `Organization`,
  `SoftwareSourceCode`, `WebApplication` and a `Dataset` that carries its two API
  distributions, its spatial and temporal coverage and the variables it measures — plus a
  `FAQPage` emitted by the FAQ page itself from its own content, never hand-written twice.

The one rule that matters for a rate site: **every quotable figure carries its date in the
same sentence.** A citation without the date is a citation of the wrong number, and the
method page says so before a reader has to ask.
