import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Runs the serverless functions in `api/` during `npm run dev`.
 *
 * Vite has no serverless layer, so without this the panel would only ever show
 * the arithmetic readout locally and the page would fall back to the device
 * clock. Each function is loaded through Vite's own SSR module graph, so it is
 * exercised exactly as it will be on Vercel — and editing one reloads it on the
 * next request.
 */
const API_ROUTES = ['/api/insights', '/api/clock', '/api/rates', '/api/rate', '/api/watch'] as const

/**
 * Where a fuel endpoint lives, given the URL the browser asked for.
 *
 * Vercel turns `api/v1/fuel-prices/country/[code].ts` into `/api/v1/fuel-prices/
 * country/PK` and puts `PK` in `req.query`; here the file has to be found by hand.
 * Matching is exact on the path, never by prefix, so `/types` cannot shadow
 * `/typical-something` later on.
 */
function fuelModulePath(pathname: string): { file: string; code?: string } | null {
  const base = '/api/v1/fuel-prices'
  if (pathname === base) return { file: `${base}/index.ts` }
  const simple = pathname.match(/^\/api\/v1\/fuel-prices\/(countries|types|status|sync)$/)
  if (simple) return { file: `${base}/${simple[1]}.ts` }
  const dynamic = pathname.match(/^\/api\/v1\/fuel-prices\/(country|history)\/([A-Za-z]{2})$/)
  if (dynamic) return { file: `${base}/${dynamic[1]}/[code].ts`, code: dynamic[2].toUpperCase() }
  return null
}

function apiFunctions(): Plugin {
  return {
    name: 'api-functions',
    apply: 'serve',
    configureServer(server) {
      // One middleware, matched on the exact path. Mounting per route would make
      // `/api/rate` swallow `/api/rates`, because connect matches on a prefix.
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0]
        const fuel = fuelModulePath(path)
        if (!fuel && !(API_ROUTES as readonly string[]).includes(path)) {
          next()
          return
        }
        const modulePath = fuel ? fuel.file : `${path}.ts`

        const chunks: Uint8Array[] = []
        req.on('data', (chunk: Uint8Array) => chunks.push(chunk))
        req.on('end', async () => {
          const raw = Buffer.concat(chunks).toString('utf8')
          try {
            const module = await server.ssrLoadModule(modulePath)
            const handler = module.default as (request: unknown, response: unknown) => Promise<void>
            const response = {
              status(code: number) {
                res.statusCode = code
                return response
              },
              setHeader(name: string, value: string) {
                res.setHeader(name, value)
              },
              json(body: unknown) {
                if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify(body))
              },
            }
            // Vercel parses the query into `req.query`; here it stays in the
            // URL, so the whole URL is handed over and the function reads it.
            // Vercel puts a dynamic segment in `req.query`; the handlers read
            // either that or the URL itself, so both paths work here.
            const query = Object.fromEntries(new URL(req.url ?? '/', 'http://localhost').searchParams)
            await handler(
              {
                method: req.method,
                body: raw,
                headers: req.headers,
                url: req.url,
                query: fuel?.code ? { ...query, code: fuel.code } : query,
              },
              response,
            )
          } catch (error) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'The function threw.' }))
          }
        })
      })
    },
  }
}

/**
 * The commit this build came from.
 *
 * Vercel exports it to the build, and putting it in the footer settles the one
 * question a stale-looking page cannot answer for itself: is this the deploy I
 * think it is? Locally it reads `dev`.
 */
function commitStamp(): string {
  const sha = (process.env.VERCEL_GIT_COMMIT_SHA || '').trim()
  return sha ? sha.slice(0, 7) : 'dev'
}

export default defineConfig(({ mode }) => {
  // Vite reads .env for the browser but not for server code, so the function's
  // key is copied across here. Anything without the VITE_ prefix stays off the
  // client bundle, so a key in .env never reaches a visitor.
  const env = loadEnv(mode, process.cwd(), '')
  for (const name of ['GROQ_API_KEY', 'GROQ_MODEL', 'GROQ_API_URL'] as const) {
    if (env[name] && !process.env[name]) process.env[name] = env[name]
  }

  return {
    define: { __COMMIT__: JSON.stringify(commitStamp()) },
    plugins: [react(), apiFunctions()],
    // Deliberate: a source map in the deployed folder hands a reader the whole
    // source tree alongside the bundle, and the code is on GitHub anyway — but it
    // should be read there, next to its tests, not lifted out of a build artifact.
    build: { sourcemap: false },
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts: true,
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      allowedHosts: true,
    },
  }
})
