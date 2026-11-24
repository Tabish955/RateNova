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
const API_ROUTES = ['/api/insights', '/api/clock'] as const

function apiFunctions(): Plugin {
  return {
    name: 'api-functions',
    apply: 'serve',
    configureServer(server) {
      for (const route of API_ROUTES) {
        server.middlewares.use(route, (req, res) => {
          const chunks: Uint8Array[] = []
          req.on('data', (chunk: Uint8Array) => chunks.push(chunk))
          req.on('end', async () => {
            const raw = Buffer.concat(chunks).toString('utf8')
            try {
              const module = await server.ssrLoadModule(`${route}.ts`)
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
              await handler({ method: req.method, body: raw, headers: req.headers }, response)
            } catch (error) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'The function threw.' }))
            }
          })
        })
      }
    },
  }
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
    plugins: [react(), apiFunctions()],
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
