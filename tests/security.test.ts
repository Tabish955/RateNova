import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The security properties that a deploy can quietly lose.
 *
 * Each case below pins something that is invisible on the page and expensive to
 * notice later: a secret that crept into the browser bundle, a CSP hash that no
 * longer matches the one inline script, a header that vanished from `vercel.json`,
 * a disclosure file that expired. They are cheap assertions over files that are
 * already in the repository, and they fail the build rather than the site.
 */

const root = process.cwd()
const read = (...parts: string[]) => readFileSync(join(root, ...parts), 'utf8')
const index = read('index.html')
const vercel = JSON.parse(read('vercel.json')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

/** Every file a browser could be served, and every file a function runs. */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(join(root, dir))) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue
    const path = join(dir, entry)
    if (statSync(join(root, path)).isDirectory()) walk(path, out)
    else if (/\.(ts|tsx|js|jsx|mjs|cjs|json|html|css|svg|txt|webmanifest)$/.test(entry)) out.push(path)
  }
  return out
}

const publicFacing = ['api', 'src', 'public'].flatMap((dir) => walk(dir)).concat('index.html', 'vercel.json')

/** The one block of the page that runs as script. */
function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(([, attrs]) => !/application\/(ld\+)?json/.test(attrs))
    .map(([, , body]) => body)
}

const hashOf = (body: string) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`

function contentSecurityPolicy(): string {
  const block = vercel.headers.find((group) => group.headers.some((h) => h.key === 'Content-Security-Policy-Report-Only'))
  return block?.headers.find((h) => h.key === 'Content-Security-Policy-Report-Only')?.value ?? ''
}

describe('content security policy', () => {
  it('pins every inline script by hash', () => {
    const policy = contentSecurityPolicy()
    expect(policy).not.toBe('')
    const scripts = inlineScripts(index)
    expect(scripts.length).toBeGreaterThan(0)
    // A stale hash does not break the page — the script still runs in the app's own
    // origin — so nothing on screen would ever reveal this. The test does.
    for (const body of scripts) expect(policy).toContain(hashOf(body))
  })

  it('never allows inline script, which would make the hashes decorative', () => {
    const scriptSrc = /script-src([^;]*)/.exec(contentSecurityPolicy())?.[1] ?? ''
    expect(scriptSrc).toContain("'self'")
    expect(scriptSrc).not.toContain("'unsafe-inline'")
    expect(scriptSrc).not.toContain("'unsafe-eval'")
    expect(scriptSrc).not.toContain('*')
  })

  it('locks the frame, the form target and the base URI', () => {
    const policy = contentSecurityPolicy()
    expect(policy).toContain("frame-ancestors 'none'")
    expect(policy).toContain("base-uri 'none'")
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("form-action 'self'")
  })

  it('asks for no more than analytics over the wire', () => {
    const connect = /connect-src([^;]*)/.exec(contentSecurityPolicy())?.[1] ?? ''
    const hosts = connect.match(/https:\/\/[^\s']+/g) ?? []
    for (const host of hosts) {
      expect(host).toMatch(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com|jsdelivr\.net|unpkg\.com|currency-api\.pages\.dev/)
    }
  })
})

describe('deployment headers', () => {
  const headers = vercel.headers.find((group) => group.source === '/(.*)')?.headers ?? []
  const value = (key: string) => headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value ?? ''

  it.each([
    'X-Content-Type-Options',
    'Referrer-Policy',
    'X-Frame-Options',
    'Permissions-Policy',
    'Strict-Transport-Security',
    'Cross-Origin-Opener-Policy',
    'Content-Security-Policy-Report-Only',
  ])('sends %s on every route', (key) => {
    expect(value(key)).not.toBe('')
  })

  it('turns off the APIs the page never uses', () => {
    expect(value('Permissions-Policy')).toMatch(/camera=\(\)/)
    expect(value('Permissions-Policy')).toMatch(/geolocation=\(\)/)
    expect(value('Permissions-Policy')).toMatch(/payment=\(\)/)
  })

  it('keeps the page out of competitor frames', () => {
    expect(value('X-Frame-Options')).toBe('DENY')
  })
})

describe('secrets', () => {
  /** Patterns that only ever appear next to a real credential, never in prose. */
  const patterns: [string, RegExp][] = [
    ['an OpenAI-style key', /\bsk-[A-Za-z0-9_-]{24,}/],
    ['a Groq key', /\bgsk_[A-Za-z0-9]{24,}/],
    ['a Supabase service-role JWT', /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/],
    ['a Postgres URL with a password', /postgres(ql)?:\/\/[^\s:@]+:[^\s@]+@/],
    ['a MongoDB connection string', /mongodb(\+srv)?:\/\/[^\s@]+:[^\s@]+@/],
    ['an inline assignment of a service key', /(SERVICE_ROLE|service_role)[A-Z_]*\s*[:=]\s*['"][A-Za-z0-9._-]{20,}/],
  ]

  it.each(patterns)('ships no %s to the browser', (_label, pattern) => {
    const hits = publicFacing.filter((file) => {
      const body = read(file)
      // The variable names may be mentioned; a value may not. Assignments from the
      // environment are the point, so the check runs on the raw text and the
      // environment reads (`env.FUEL_SUPABASE_KEY`) never match these shapes.
      return pattern.test(body)
    })
    expect(hits).toEqual([])
  })

  it('keeps server keys out of client env prefixes', () => {
    // Anything named VITE_* is inlined into the bundle by the build. A secret behind
    // that prefix is a published secret, whatever the code around it looks like.
    const leaks = publicFacing
      .filter((file) => file.startsWith('src/') || file.endsWith('index.html'))
      .filter((file) => /VITE_[A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)/.test(read(file)))
    expect(leaks).toEqual([])
  })

  it('reads the fuel database with the service key, server-side only', () => {
    const store = read('src/lib/fuel/store/supabase.ts')
    expect(store).toContain('FUEL_SUPABASE_KEY')
    // The browser never imports the store: the API does. If this line ever appears in
    // a component, the key is one bundle away from being public.
    expect(read('src/App.tsx')).not.toContain('fuel/store')
  })
})

describe('disclosure', () => {
  const txt = read('public/.well-known/security.txt')

  it('is reachable where RFC 9116 says it should be', () => {
    expect(statSync(join(root, 'public/.well-known/security.txt')).isFile()).toBe(true)
    expect(txt).toContain('Canonical: https://ratenova.vercel.app/.well-known/security.txt')
  })

  it('carries a working contact and an expiry that has not passed', () => {
    expect(txt).toMatch(/^Contact: https:\/\/github\.com\/.+\/security\/advisories\/new$/m)
    const expires = /^Expires: (.+)$/m.exec(txt)?.[1] ?? ''
    expect(new Date(expires).getTime()).toBeGreaterThan(Date.now())
  })

  it('points at the policy in the repository', () => {
    expect(txt).toContain('SECURITY.md')
    expect(read('SECURITY.md')).toContain('security/advisories/new')
  })
})

describe('analytics', () => {
  it('is not requested when the browser asks to be left alone', () => {
    const script = inlineScripts(index).join('\n')
    expect(script).toContain('doNotTrack')
    expect(script).toContain('globalPrivacyControl')
    // The tag is created inside the guard, not in markup above it: a static <script src>
    // would make the check decorative, because the request is already out.
    expect(index).not.toMatch(/<script[^>]+src="https:\/\/www\.googletagmanager\.com\/gtag\/js/)
  })

  it('configures no advertising features', () => {
    expect(index).not.toContain('allow_google_signals')
    expect(index).not.toContain('allow_ad_personalization_signals')
    expect(index).not.toContain("'send_page_view': false")
  })
})
