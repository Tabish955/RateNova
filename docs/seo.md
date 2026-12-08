# Getting Rate Nova indexed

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
| `sitemap.xml` | `/api/v1/fuel-prices/countries?sitemap=1`, rewritten from `/sitemap.xml` in `vercel.json` | One URL per country, generated from the live store, cached an hour. It shares the country-index function because the Hobby plan allows twelve serverless functions per deployment, and a sitemap is a country index |
| Security headers, `X-Robots-Tag` free | `vercel.json` | Nothing here blocks a crawler |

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

## 5. What not to do

- Do not buy links or submit to "1,000 directories". It is the fastest way to be ignored.
- Do not add hidden text or a wall of keywords. The pages already say what they are.
- Do not expect `vercel.app` subdomains to rank for competitive terms such as "currency
  converter". They can rank for long-tail, specific queries ("petrol price in Pakistan
  today", "USD to PKR rate 8 December 2026") because those match what the site uniquely
  has: a dated, sourced number. A custom domain later is worth more than any on-page trick.

## 6. Measuring it

- Search Console → **Performance**: queries, impressions, click-through. Give it two weeks
  before drawing conclusions.
- Bing Webmaster → **Search performance**, same idea.
- Both consoles accept a second owner. If you want an analytics tool as well, Vercel
  Analytics is one switch in the project dashboard and needs no script tag.
