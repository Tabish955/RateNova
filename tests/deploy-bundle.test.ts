import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
const ENTRIES = [
  'api/rates.ts',
  'api/rate.ts',
  'api/watch.ts',
  'api/insights.ts',
  'api/clock.ts',
  'api/v1/fuel-prices/index.ts',
  'api/v1/fuel-prices/countries.ts',
  'api/v1/fuel-prices/types.ts',
  'api/v1/fuel-prices/status.ts',
  'api/v1/fuel-prices/sync.ts',
  'api/v1/fuel-prices/country/[code].ts',
  'api/v1/fuel-prices/history/[code].ts',
]

/**
 * The fuel feature is one library behind seven entrypoints, and every one of them
 * needs the whole library: the shared glue imports all of it so the tracer can see
 * past the TypeScript it cannot parse.
 */
/**
 * Fuel code that belongs to the browser and must *not* be uploaded with a function.
 * `client.ts` fetches our own API; nothing server-side imports it, and shipping it
 * would drag fetch wrappers and formatters into a function that never calls them.
 */
const BROWSER_ONLY = new Set(['src/lib/fuel/client.ts'])

const FUEL_MODULES = [
  'src/lib/fuel/fuels.ts',
  'src/lib/fuel/units.ts',
  'src/lib/fuel/countries.ts',
  'src/lib/fuel/verify.ts',
  'src/lib/fuel/query.ts',
  'src/lib/fuel/sync.ts',
  'src/lib/fuel/providers/index.ts',
  'src/lib/fuel/providers/france-prix-carburants.ts',
  'src/lib/fuel/providers/openvan.ts',
  'src/lib/fuel/providers/oilprices-pk.ts',
  'src/lib/fuel/providers/autoones-pk.ts',
  'src/lib/fuel/store/index.ts',
  'src/lib/fuel/store/memory.ts',
  'src/lib/fuel/store/supabase.ts',
  'src/lib/rate-source.ts',
  'src/lib/rate-http.ts',
]

/** Files a compiled handler cannot run without, spelled as the tracer spells them. */
const REQUIRED: Record<string, string[]> = {
  'api/rates.ts': ['src/lib/rate-source.ts', 'src/lib/rate-http.ts'],
  'api/rate.ts': ['src/lib/rate-source.ts', 'src/lib/rate-http.ts'],
  'api/watch.ts': ['src/lib/rate-source.ts', 'src/lib/rate-http.ts', 'src/lib/format.ts'],
  'api/insights.ts': ['src/lib/insight-core.ts', 'src/lib/insight-prompt.ts', 'src/lib/insight-guard.ts'],
  'api/v1/fuel-prices/index.ts': FUEL_MODULES,
  'api/v1/fuel-prices/countries.ts': FUEL_MODULES,
  'api/v1/fuel-prices/types.ts': FUEL_MODULES,
  'api/v1/fuel-prices/status.ts': FUEL_MODULES,
  'api/v1/fuel-prices/sync.ts': FUEL_MODULES,
  'api/v1/fuel-prices/country/[code].ts': FUEL_MODULES,
  'api/v1/fuel-prices/history/[code].ts': FUEL_MODULES,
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
      // The warning names the absolute path, and it must be *this* file: matching on
      // a bare basename would confuse `api/v1/fuel-prices/index.ts` with
      // `src/lib/fuel/providers/index.ts`, which are different files with one job each.
      const unparsed = warnings.filter((message) => message.includes(`/${entry} as module`))
      expect(unparsed, `${entry} must be parseable as plain JavaScript`).toEqual([])

      for (const required of REQUIRED[entry] ?? []) {
        expect([...files], `${entry} must ship ${required}`).toContain(required)
      }
    }
  })

  it('ships every file in the fuel library, listed or not', async () => {
    // The shared glue lists the fuel modules by hand, because the tracer cannot parse
    // TypeScript and therefore cannot follow their imports. This test is the guard on
    // that hand-maintained list: a new module forgets nothing, because the file system
    // is asked rather than the list.
    const { files } = await trace('api/v1/fuel-prices/index.ts')
    const library = readdirSync(join(ROOT, 'src/lib/fuel'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      .map((entry) => String(entry.parentPath ?? entry.path).replace(`${ROOT}/`, '') + '/' + entry.name)
      .map((file) => file.replace(/\/+/g, '/'))
      // A module of nothing but type declarations compiles to an empty file, so it
      // never has to be uploaded and the tracer is right not to list it.
      .filter(
        (file) =>
          ts
            .transpileModule(readFileSync(join(ROOT, file), 'utf8'), {
              compilerOptions: { removeComments: true, module: ts.ModuleKind.ESNext },
            })
            .outputText
            // A module of only type declarations compiles to a bare `export {};`
            // and nothing else, so there is nothing for the deployer to upload.
            .replace(/["']use strict["'];?/g, '')
            .replace(/Object\.defineProperty\([^)]*\);?/g, '')
            .replace(/export\s*\{\s*\}\s*;?/g, '')
            .replace(/^\s*$/, '')
            .trim() !== '',
      )

    expect(library.length).toBeGreaterThan(10)
    for (const file of library) {
      if (BROWSER_ONLY.has(file)) {
        // And it must stay out of the bundle it does not belong to.
        expect([...files], `${file} is browser code and must not ship`).not.toContain(file)
        continue
      }
      expect([...files], `the fuel bundle must include ${file}`).toContain(file)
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
