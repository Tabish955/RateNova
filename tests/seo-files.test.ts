import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The files a search engine reads before it will index anything.
 *
 * None of these are visible on the page, so a typo in one of them fails silently: the
 * site looks fine and Search Console simply refuses to verify it. Reading them here,
 * with the exact strings Google and Bing publish, is cheaper than discovering it in a
 * dashboard a week later.
 */

// The suite runs from the repository root, which is where `npm test` puts it.
const read = (name: string) => readFileSync(join(process.cwd(), 'public', name), 'utf8')

describe('search engine files', () => {
  it('answers Google file verification with the exact line they issued', () => {
    // Google serves this file under its own name and checks the body verbatim. Renaming
    // either half of it fails verification.
    expect(read('googlebacda8490f0b897b.html').trim()).toBe(
      'google-site-verification: googlebacda8490f0b897b.html',
    )
  })

  it('points crawlers at the sitemap without letting them into the API', () => {
    const robots = read('robots.txt')
    expect(robots).toContain('Sitemap: https://ratenova.vercel.app/sitemap.xml')
    expect(robots).toContain('Disallow: /api/')
  })

  it('leaves the verification file crawlable', () => {
    // A blanket `Disallow: /` would stop the crawler fetching the very file that proves
    // the site is the site.
    expect(read('robots.txt')).not.toMatch(/^Disallow: \/$/m)
  })
})
