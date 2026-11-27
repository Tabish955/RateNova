import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { nodeFileTrace } from '@vercel/nft'
import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'

/**
 * The deploy, rehearsed.
 *
 * A bug reached the live site because of the difference between how this
 * repository loads `api/` and how Vercel does. In `npm run dev` and in every test,
 * Vite resolves the handler and its imports and strips the types; on Vercel the
 * function is assembled by a different tool, which parses each entrypoint as
 * plain JavaScript, follows its imports, and only then compiles what it found.
 * TypeScript in an entrypoint makes that parse fail, the imports are silently
 * dropped, and the deployed function dies with FUNCTION_INVOCATION_FAILED — while
 * everything local stays green.
 *
 * So this test does what the deployer does, in the same order:
 *
 *   1. trace each entrypoint the way `@vercel/nft` does,
 *   2. fail if the entrypoint itself could not be parsed, or if a module it uses
 *      is missing from the traced set,
 *   3. compile every traced file to `.js`, as Vercel names it, into a temporary
 *      directory that holds nothing else,
 *   4. load each function in a separate Node process with no bundler in the way.
 *
 * Step 4 is the one that matters: the bundle has to work with only the files the
 * tracer decided to upload. A missing module fails here instead of in production.
 *
 * It sits outside `src/` on purpose: it reads and writes files and starts a
 * process, and this project has no Node type definitions to lend it. `tsconfig`
 * includes `src` only, so the app's typecheck never sees it.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ENTRIES = ['api/rates.ts', 'api/rate.ts', 'api/watch.ts', 'api/insights.ts', 'api/clock.ts']

/** Files a compiled handler cannot run without, spelled as the tracer spells them. */
const REQUIRED: Record<string, string[]> = {
  'api/rates.ts': ['src/lib/rate-source.ts', 'src/lib/rate-http.ts'],
  'api/rate.ts': ['src/lib/rate-source.ts', 'src/lib/rate-http.ts'],
  'api/watch.ts': ['src/lib/rate-source.ts', 'src/lib/rate-http.ts', 'src/lib/format.ts'],
  'api/insights.ts': ['src/lib/insight-core.ts', 'src/lib/insight-prompt.ts', 'src/lib/insight-guard.ts'],
}

type Traced = { files: Set<string>; warnings: string[] }

async function trace(entry: string): Promise<Traced> {
  const result = await nodeFileTrace([join(ROOT, entry)], { base: ROOT, ts: true, processCwd: ROOT })
  // `warnings` is a Set of { message } in older builds and an array in newer ones.
  const warnings = [...((result.warnings ?? []) as Iterable<{ message: string } | string>)].map((warning) =>
    typeof warning === 'string' ? warning : warning.message,
  )
  const files = new Set([...result.fileList].filter((file) => !file.includes('node_modules')))
  return { files, warnings }
}

const output = mkdtempSync(join(tmpdir(), 'ratenova-deploy-'))

afterAll(() => {
  rmSync(output, { recursive: true, force: true })
})

describe('the deployed function bundle', () => {
  it('traces every module each handler imports', async () => {
    for (const entry of ENTRIES) {
      const { files, warnings } = await trace(entry)

      // A parse failure is reported against the entrypoint, and it is the whole
      // bug: the file is uploaded, the modules it imports are not.
      const unparsed = warnings.filter((message) => message.includes(entry.split('/').pop() ?? entry))
      expect(unparsed, `${entry} must be parseable as plain JavaScript`).toEqual([])

      for (const required of REQUIRED[entry] ?? []) {
        expect([...files], `${entry} must ship ${required}`).toContain(required)
      }
    }
  })

  it('runs every handler with only the files that were traced', async () => {
    for (const entry of ENTRIES) {
      const { files } = await trace(entry)
      // One directory per function, holding nothing but that function's bundle:
      // a shared directory would let one entry's imports cover another's gaps.
      const bundle = join(output, entry.replace(/[^a-z]+/gi, '-'))
      for (const file of files) {
        const source = readFileSync(join(ROOT, file), 'utf8')
        // Vercel compiles each traced `.ts` and renames it to `.js`; nothing else
        // is rewritten, so the specifiers have to already say `.js`.
        const compiled = file.endsWith('.ts')
          ? ts.transpileModule(source, {
              compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText
          : source
        const target = join(bundle, file.replace(/\.ts$/, '.js'))
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, compiled)
      }
      writeFileSync(join(bundle, 'package.json'), JSON.stringify({ type: 'module' }))
      writeFileSync(
        join(bundle, 'load.mjs'),
        `try {
  const module = await import(new URL('./${entry.replace(/\.ts$/, '.js')}', import.meta.url).href)
  console.log(typeof module.default === 'function' ? 'loaded' : 'no default handler')
} catch (error) {
  console.log('failed: ' + (error.code || '') + ' ' + String(error.message).split('\\n')[0])
}
`,
      )

      let stdout = ''
      try {
        stdout = execFileSync(process.execPath, [join(bundle, 'load.mjs')], { encoding: 'utf8' })
      } catch (error) {
        const failure = error as { stdout?: string; stderr?: string }
        stdout = `${failure.stdout ?? ''}${failure.stderr ?? ''}`
      }
      expect(stdout.trim(), `${entry} must load from its traced bundle alone`).toBe('loaded')
    }
  })

  it('spells every relative import as the compiled file it will resolve to', () => {
    for (const entry of ENTRIES) {
      const source = readFileSync(join(ROOT, entry), 'utf8')
      const relative = [...source.matchAll(/from\s+'(\.[^']*)'/g)].map((match) => match[1])

      // `/api/clock` is deliberately dependency-free: it is the one endpoint that
      // has to answer even if the tracer ever stops finding things again.
      if (entry === 'api/clock.ts') {
        expect(relative).toEqual([])
        continue
      }

      expect(relative.length, `${entry} should import the shared modules`).toBeGreaterThan(0)
      for (const specifier of relative) {
        // Any other spelling breaks once Vercel has compiled `.ts` to `.js`.
        expect(specifier, `${entry} imports ${specifier} without a .js extension`).toMatch(/\.js$/)
      }
    }
  })
})
