import { describe, expect, it } from 'vitest'
import { MIRRORS, collectNewest, parseRatesFile, readRatesTable, type GetJson } from '../lib/rate-source'

const TODAY = '2026-11-24'

const body = (date: string, pkr: number) => ({ date, usd: { pkr, eur: 0.9 } })

/** A transport that answers from a plain handler, so no network is involved. */
function stubJson(handler: (url: string) => unknown): GetJson {
  return async (url: string) => {
    const answer = handler(url)
    if (answer instanceof Error) throw answer
    return answer
  }
}

describe('reading a published file', () => {
  it('keeps only positive finite figures, keyed in lower case', () => {
    const table = readRatesTable({ PKR: 277.04, eur: 0, gbp: -1, jpy: 'no', chf: Number.NaN })
    expect(table).toEqual({ pkr: 277.04 })
  })

  it('refuses a file with no table for the base asked for', () => {
    expect(() => parseRatesFile({ date: TODAY, eur: { usd: 1.1 } }, 'usd')).toThrow(/missing/)
  })
})

describe('choosing between mirrors', () => {
  it('asks every mirror for the day’s own file first', async () => {
    const urls: string[] = []
    const getJson = stubJson((url) => {
      urls.push(url)
      return body(TODAY, 277.04)
    })

    await collectNewest({ base: 'usd', today: TODAY, getJson })

    expect(urls).toHaveLength(MIRRORS.length)
    expect(urls.every((url) => url.includes(TODAY))).toBe(true)
    expect(urls.some((url) => url.includes('latest'))).toBe(false)
  })

  it('keeps the newest date, whichever mirror answered first', async () => {
    const getJson = stubJson((url) =>
      url.includes('unpkg') ? body(TODAY, 277.04) : body('2026-11-23', 276.382),
    )

    const result = await collectNewest({ base: 'usd', today: TODAY, getJson })
    expect(result.file?.date).toBe(TODAY)
    expect(result.file?.rates.pkr).toBeCloseTo(277.04, 6)
    expect(result.source).toBe('unpkg')
  })

  it('records every attempt, failures included, as the evidence a visitor reads', async () => {
    const getJson: GetJson = async (url) => {
      if (url.includes('jsdelivr')) throw new Error('Request failed with status 404')
      return body(TODAY, 277.04)
    }

    const { reports } = await collectNewest({ base: 'usd', today: TODAY, getJson })
    expect(reports).toHaveLength(MIRRORS.length)

    const failed = reports.find((report) => report.mirror === 'jsDelivr')
    expect(failed).toMatchObject({ ok: false, status: 404, phase: 'dated', date: null })
    expect(failed?.url).toContain('jsdelivr')

    const worked = reports.find((report) => report.mirror === 'unpkg')
    expect(worked).toMatchObject({ ok: true, status: 200, date: TODAY })
  })

  it('only asks the aliases when no mirror has today’s file, and scopes them to the day', async () => {
    const urls: string[] = []
    const getJson = stubJson((url) => {
      urls.push(url)
      return url.includes(`@${TODAY}`) || url.includes(`/${TODAY}.`)
        ? new Error('Request failed with status 404')
        : body('2026-11-23', 276.382)
    })

    const result = await collectNewest({ base: 'usd', today: TODAY, getJson })
    expect(result.file?.date).toBe('2026-11-23')

    const aliases = urls.filter((url) => url.includes('latest'))
    expect(aliases).toHaveLength(MIRRORS.length)
    expect(aliases.every((url) => url.includes(`?d=${TODAY}`))).toBe(true)
  })

  it('returns nothing, and why, when every mirror fails', async () => {
    const getJson: GetJson = async () => {
      throw new Error('Request failed with status 503')
    }

    const result = await collectNewest({ base: 'usd', today: TODAY, getJson })
    expect(result.file).toBeNull()
    expect(result.error).toBeInstanceOf(Error)
    expect((result.error as Error).message).toMatch(/503/)
    expect(result.reports).toHaveLength(MIRRORS.length * 2)
  })

  it('busts every URL on a forced check', async () => {
    const urls: string[] = []
    const getJson = stubJson((url) => {
      urls.push(url)
      return body(TODAY, 277.04)
    })

    await collectNewest({ base: 'usd', today: TODAY, fresh: true, getJson, now: () => 12_345 })
    expect(urls.every((url) => url.includes('?cb=12345'))).toBe(true)
  })
})
