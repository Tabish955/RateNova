// @ts-nocheck — plain JavaScript on purpose; the reason is at the top of api/rates.ts.
/**
 * GET /sitemap.xml
 *
 * The site is a single-page app, so a hand-written sitemap cannot list the pages that
 * matter most: one per country, and they exist because a provider published a price for
 * that country today, not because somebody typed the code into a list. This endpoint is
 * the sitemap instead — it reads the same store the pages read, so a country appears the
 * moment it has a price and disappears if it stops having one.
 *
 * Cached for an hour at the edge: a search engine does not need it faster than that, and
 * the store read costs one query.
 */

import './v1/fuel-prices/_shared.js'
import { readStore } from './v1/fuel-prices/_shared.js'
import { countrySummaries } from '../src/lib/fuel/query.js'

const ORIGIN = 'https://ratenova.vercel.app'

/** The pages that exist whether or not any data does. */
const CORE = [
  { path: '/', priority: '1.0', changefreq: 'daily' },
  { path: '/rates', priority: '0.9', changefreq: 'daily' },
  { path: '/fuel-prices', priority: '0.9', changefreq: 'daily' },
  { path: '/method', priority: '0.5', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.2', changefreq: 'yearly' },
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

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400')

  let countries = []
  try {
    countries = await countrySummaries(readStore())
  } catch {
    // A store that cannot be read still leaves the fixed pages worth indexing.
    countries = []
  }

  const today = new Date().toISOString().slice(0, 10)
  const urls = [
    ...CORE.map(
      (page) =>
        `  <url><loc>${ORIGIN}${page.path}</loc><lastmod>${today}</lastmod>` +
        `<changefreq>${page.changefreq}</changefreq><priority>${page.priority}</priority></url>`,
    ),
    ...countries.map(
      (country) =>
        `  <url><loc>${ORIGIN}/fuel-prices/${escapeXml(country.code)}</loc>` +
        `<lastmod>${day(country.lastVerifiedAt)}</lastmod>` +
        `<changefreq>weekly</changefreq><priority>0.7</priority></url>`,
    ),
  ]

  res.status(200).end(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      `${urls.join('\n')}\n` +
      '</urlset>\n',
  )
}
