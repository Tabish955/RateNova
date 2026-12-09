// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /api/v1/fuel-prices/countries — the country index.
 *
 * One row per country that has at least one published price, with the strongest
 * status it holds and the number of fuels it covers. A country is never listed with
 * no prices: absence is honest, an empty row pretending to be coverage is not.
 *
 * `?sitemap=1` answers the same question in XML instead of JSON, and `vercel.json`
 * rewrites `/sitemap.xml` onto it. A sitemap is a country index for a crawler, and the
 * Hobby plan allows twelve serverless functions per deployment — this shares one rather
 * than spending the thirteenth on a second list of the same rows.
 */

import { LIST_GRACE_MS, openJson, guard, readQuery, firstValue, readStore, withFreshData } from './_shared.js'
import { countrySummaries } from '../../../src/lib/fuel/query.js'
import { matchesQuery } from '../../../src/lib/fuel/countries.js'

const ORIGIN = 'https://ratenova.vercel.app'

/** The pages that exist whether or not any data does. */
const CORE_PAGES = [
  { path: '/', priority: '1.0', changefreq: 'daily' },
  { path: '/rates', priority: '0.9', changefreq: 'daily' },
  { path: '/api', priority: '0.7', changefreq: 'monthly' },
  { path: '/fuel-prices', priority: '0.9', changefreq: 'daily' },
  { path: '/method', priority: '0.5', changefreq: 'monthly' },
  { path: '/faq', priority: '0.6', changefreq: 'monthly' },
  { path: '/sources', priority: '0.6', changefreq: 'weekly' },
  { path: '/privacy', priority: '0.2', changefreq: 'yearly' },
  { path: '/terms', priority: '0.2', changefreq: 'yearly' },
]

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** A date, or today when a row has none. `<lastmod>` must be a valid W3C date. */
function day(value) {
  const stamp = typeof value === 'string' ? Date.parse(value) : NaN
  return new Date(Number.isFinite(stamp) ? stamp : Date.now()).toISOString().slice(0, 10)
}

/** The index as a sitemap: the fixed pages, then one URL per country. */
function sitemapXml(rows) {
  const today = new Date().toISOString().slice(0, 10)
  const urls = [
    ...CORE_PAGES.map(
      (page) =>
        `  <url><loc>${ORIGIN}${page.path}</loc><lastmod>${today}</lastmod>` +
        `<changefreq>${page.changefreq}</changefreq><priority>${page.priority}</priority></url>`,
    ),
    ...rows.map(
      (row) =>
        `  <url><loc>${ORIGIN}/fuel-prices/${escapeXml(row.code)}</loc>` +
        `<lastmod>${day(row.lastVerifiedAt)}</lastmod>` +
        `<changefreq>weekly</changefreq><priority>0.7</priority></url>`,
    ),
  ]
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${urls.join('\n')}\n` +
    '</urlset>\n'
  )
}

export default async function handler(req, res) {
  const wantsSitemap = ['1', 'true', 'yes'].includes(String(firstValue(readQuery(req).sitemap)).toLowerCase())

  if (wantsSitemap) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8')
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400')
    let rows = []
    try {
      rows = await countrySummaries(readStore())
    } catch {
      // A store that cannot be read still leaves the fixed pages worth indexing.
      rows = []
    }
    res.status(200).end(sitemapXml(rows))
    return
  }

  openJson(res, 'list')
  if (!guard(req, res)) return
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Use GET.' })
    return
  }

  const began = Date.now()
  const store = readStore()
  // A list is a page, not a refresh: it answers from the store and lets the sweep run on.
  const freshness = await withFreshData(store, { grace: LIST_GRACE_MS })
  const summaries = await countrySummaries(store)
  const search = firstValue(readQuery(req).q)
  const rows = search ? summaries.filter((row) => matchesQuery(row.code, row.name, search)) : summaries

  res.status(200).json({
    ok: true,
    data: rows,
    meta: {
      total: rows.length,
      generatedAt: new Date().toISOString(),
      store: store.describe(),
      // How long the function itself took, so a slow route can be seen rather than
      // guessed at from a browser's network panel.
      tookMs: Date.now() - began,
      freshness,
    },
  })
}
