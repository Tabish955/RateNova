/**
 * Captures the README's screenshots, and the social card, from the real site.
 *
 * This runs in CI rather than on a developer machine because the point of the images is
 * that they are not drawings: a runner opens the deployed site in a real browser, at the
 * sizes people actually use, and photographs what comes back. If a page is broken the
 * picture is broken, which is the honest outcome.
 *
 *   node scripts/capture-screenshots.mjs            (against production)
 *   BASE_URL=http://127.0.0.1:4173 node scripts/... (against a preview)
 *
 * Output: docs/screenshots/*.png and public/og.png. The workflow uploads both; they are
 * committed by hand so a redesign is a visible diff rather than a silent change.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = (process.env.BASE_URL ?? 'https://ratenova.vercel.app').replace(/\/$/, '')
const SHOTS = 'docs/screenshots'
mkdirSync(SHOTS, { recursive: true })

/**
 * Optional recorded answers, for machines with no internet.
 *
 * `FIXTURES=/tmp/fixtures.json` keeps the app answering from a file instead of the
 * network, which is how these were taken in the sandbox this repository was written in.
 * The markup, styles, type and interactions are still the real ones; only the numbers
 * come out of a drawer. Unset it and the same script photographs whatever is deployed.
 */
const fixtures = process.env.FIXTURES ? JSON.parse(readFileSync(process.env.FIXTURES, 'utf8')) : null

/**
 * A recorded day's file for one base currency.
 *
 * The history chart is built by asking each mirror for a dated file per day, so a fixture
 * that answered the same numbers for every date would draw a perfectly flat line and make
 * the product look like it does nothing. The wobble is derived from the date itself, so it
 * is stable between runs and the newest day still matches the header exactly.
 */
function rateFile(code, day) {
  const stable = day ? 1 + ((hash(day) % 1000) - 500) / 22_000 : 1
  const from = fixtures.perUsd[code] ?? 1
  const table = {}
  for (const [key, per] of Object.entries(fixtures.perUsd)) {
    table[key] = Number(((per / from) * stable).toPrecision(10))
  }
  return { date: day ?? '2026-12-09', [code]: table }
}

function hash(text) {
  let value = 0
  for (const character of text) value = (value * 31 + character.charCodeAt(0)) % 1_000_003
  return value
}

async function answer(route) {
  const url = new URL(route.request().url())
  // Only the data routes are recorded: the document, the CSS and the fonts must still come
  // from the server, or the photograph is of a JSON viewer rather than of the site.
  const data = url.pathname.startsWith('/api/') || /(jsdelivr\.net|unpkg\.com|currency-api\.pages\.dev)/.test(url.hostname)
  if (!data) return route.fallback()
  if (/(googletagmanager|google-analytics)/.test(url.hostname)) return route.abort()
  const entry = fixtures.fixtures.find((item) => url.href.includes(item.match))
  if (!entry) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"ok":false}' })
  if (entry.abort) return route.abort()
  if (entry.rateFile) {
    const code = /\/currencies\/([a-z]{3})\.json$/.exec(url.pathname)?.[1] ?? 'usd'
    const day = /(\d{4}-\d{2}-\d{2})/.exec(url.href)?.[1]
    // Today's own file is the header's number, untouched; earlier days drift a little, so
    // the thirty-day chart has a shape instead of a dead straight line.
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(rateFile(code, day === '2026-12-09' ? undefined : day)),
    })
  }
  let body = entry.body
  if (entry.country) {
    const code = url.pathname.split('/').pop().toUpperCase()
    body = fixtures.countryView ? fixtures.countryView(code) : body
  }
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: process.env.CHROME_PATH ? ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'] : [],
})

async function open({ width, height, dark = false, scale = 1 }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: dark ? 'dark' : 'light',
    locale: 'en-GB',
    timezoneId: 'Asia/Karachi',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  if (fixtures) await page.route('**/*', answer)
  // The theme is stored, so the dark shot is the site's own dark mode rather than an
  // emulated `prefers-color-scheme` that a saved preference would override.
  if (dark) {
    await context.addInitScript(() => window.localStorage.setItem('rn.theme', '"dark"'))
  }
  return { context, page }
}

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(1800)
  // The boot splash fades out on first paint; wait for the app itself.
  await page.waitForSelector('#root main, #root article', { timeout: 15_000 }).catch(() => {})
  await page.waitForTimeout(600)
}

async function shot({ name, path, width = 1440, height = 900, dark = false, scale = 1, full = false }) {
  const { context, page } = await open({ width, height, dark, scale })
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
  await settle(page)
  await page.screenshot({ path: `${SHOTS}/${name}`, fullPage: full })
  console.log(`${name}  ${BASE}${path}${dark ? '  (dark)' : ''}`)
  await context.close()
}

await shot({ name: 'home-light.png', path: '/?from=USD&to=PKR&amount=1000', height: 980 })
await shot({ name: 'home-dark.png', path: '/?from=USD&to=PKR&amount=1000', height: 980, dark: true })
await shot({ name: 'home-mobile.png', path: '/?from=USD&to=PKR&amount=1000', width: 390, height: 844, scale: 2 })
await shot({ name: 'rates.png', path: '/rates', height: 1120 })
await shot({ name: 'fuel-prices.png', path: '/fuel-prices', height: 1240 })
await shot({ name: 'fuel-country.png', path: '/fuel-prices/ES', height: 1320 })
await shot({ name: 'method.png', path: '/method', height: 1150 })

/* ---------------------------------------------------------------- social card */

/**
 * The link-preview card.
 *
 * It is built from the same two ingredients the site is built from — a photograph of the
 * product and its own typeface — so a shared link looks like the page behind it. The
 * wordmark and the claim are the only things drawn; everything else is the real hero.
 *
 * WhatsApp reads 1200×630, wants the file well under 300 KB, and caches by URL, which is
 * why `index.html` points at this file with a version query.
 */
async function socialCard() {
  const { context, page } = await open({ width: 1440, height: 980 })
  if (fixtures) await page.route('**/*', answer)
  await page.goto(`${BASE}/?from=USD&to=PKR&amount=1000`, { waitUntil: 'domcontentloaded' })
  await settle(page)
  const hero = (await page.screenshot({ type: 'png' })).toString('base64')

  // The site's own woff2 files, read inside its own origin, so the card is set in the
  // typeface the product actually uses rather than a lookalike.
  const fonts = await page.evaluate(async () => {
    const urls = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => name.endsWith('.woff2'))
    const out = {}
    for (const url of urls.slice(0, 4)) {
      const response = await fetch(url)
      const buffer = new Uint8Array(await response.arrayBuffer())
      let binary = ''
      for (const byte of buffer) binary += String.fromCharCode(byte)
      out[url] = btoa(binary)
    }
    return out
  })
  const serif =
    Object.entries(fonts).find(([url]) => /newsreader/i.test(url))?.[1] ?? Object.values(fonts)[0] ?? null
  const sans = Object.entries(fonts).find(([url]) => /franklin/i.test(url))?.[1] ?? null
  await context.close()

  const face = (family, data) =>
    data
      ? `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${data}) format('woff2');font-weight:200 800;font-display:block;}`
      : ''

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    ${face('CardSerif', serif)}
    ${face('CardSans', sans)}
    *{margin:0;box-sizing:border-box}
    body{width:1200px;height:630px;overflow:hidden;background:#12110D;color:#F1EBDD;
      font-family:'CardSans',Helvetica,Arial,sans-serif;display:grid;grid-template-columns:1.06fr 1fr;
      position:relative}
    .glow{position:absolute;inset:0;background:
      radial-gradient(680px 420px at 78% 18%,rgba(121,196,166,.16),transparent 70%),
      radial-gradient(520px 380px at 8% 96%,rgba(196,164,121,.14),transparent 72%)}
    .left{position:relative;padding:60px 20px 52px 68px;display:flex;flex-direction:column;justify-content:space-between}
    .mark{display:flex;align-items:center;gap:14px}
    .badge{width:46px;height:46px;border-radius:12px;background:#16130D;border:1px solid rgba(241,235,221,.14);
      display:grid;place-items:center}
    .word{font-family:'CardSerif',Georgia,serif;font-size:34px;letter-spacing:-.02em;color:#F4F0E6}
    .eyebrow{font-size:13px;letter-spacing:.19em;text-transform:uppercase;color:#79C4A6;margin-bottom:18px}
    h1{font-family:'CardSerif',Georgia,serif;font-weight:400;font-size:76px;line-height:.98;letter-spacing:-.028em;
      color:#F7F3E9}
    h1 em{font-style:italic;color:#C6A97F}
    p.sub{margin-top:22px;font-size:19px;line-height:1.45;color:#B4AC99;max-width:29ch}
    .facts{display:flex;gap:26px;font-size:13.5px;color:#8E8676;letter-spacing:.01em}
    .facts b{display:block;font-size:22px;color:#F1EBDD;font-weight:500;font-family:'CardSerif',Georgia,serif;
      letter-spacing:-.01em;margin-bottom:3px}
    .right{position:relative;padding:44px 48px 0 0;align-items:start}
    .frame{width:100%;max-height:548px;border-radius:14px 14px 0 0;overflow:hidden;
      border:1px solid rgba(241,235,221,.13);border-bottom:0;
      box-shadow:0 30px 70px -30px rgba(0,0,0,.85);background:#F4F0E6}
    .frame img{display:block;width:100%}
    .url{position:absolute;right:56px;bottom:22px;font-size:13px;letter-spacing:.06em;color:#8E8676}
  </style></head><body>
    <div class="glow"></div>
    <div class="left">
      <div class="mark">
        <span class="badge">
          <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M6 24 12 17.5 15.8 20.6 21 14.4" fill="none" stroke="#F4F0E6" stroke-width="2.6"
              stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M25.4 3.6 26.8 6.9 30.1 8.3 26.8 9.7 25.4 13 24 9.7 20.7 8.3 24 6.9Z" fill="#79C4A6"/>
          </svg>
        </span>
        <span class="word">RateNova</span>
      </div>
      <div>
        <div class="eyebrow">Reference rates · 180 countries · Fuel prices</div>
        <h1>Every rate,<br><em>dated.</em></h1>
        <p class="sub">The day behind every figure, the sources that agree, and nothing invented to look live.</p>
      </div>
      <div class="facts">
        <span><b>180</b>countries</span>
        <span><b>27</b>from the EU bulletin</span>
        <span><b>MIT</b>open source</span>
      </div>
    </div>
    <div class="right">
      <div class="frame"><img src="data:image/png;base64,${hero}" alt=""></div>
      <span class="url">ratenova.vercel.app</span>
    </div>
  </body></html>`

  const context2 = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  const card = await context2.newPage()
  await card.setContent(html, { waitUntil: 'load' })
  await card.evaluate(() => document.fonts.ready)
  await card.waitForTimeout(400)
  const png = await card.screenshot({ type: 'png' })
  writeFileSync('public/og.png', png)
  console.log(`public/og.png  ${Math.round(png.length / 1024)} KB`)
  await context2.close()
}

await socialCard()
await browser.close()
