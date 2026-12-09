import { describe, expect, it, vi } from 'vitest'
import { franceFromPayload, francePrixCarburants, FRANCE_PRIX_META } from '../lib/fuel/providers/france-prix-carburants'

const retrievedAt = '2026-12-10T12:00:00.000Z'

describe('French Ministry live fuel feed', () => {
  it('maps the source aggregate means and preserves price-update dates', () => {
    const rows = franceFromPayload({ results: [{
      gazole_avg: 1.72, gazole_updated: '2026-12-10T08:10:00+00:00',
      sp95_avg: 1.81, sp95_updated: '2026-12-10T08:00:00+00:00',
      e10_avg: 1.79, e10_updated: '2026-12-10T08:20:00+00:00',
      sp98_avg: 1.92, sp98_updated: '2026-12-10T08:30:00+00:00',
      e85_avg: 0.81, e85_updated: '2026-12-10T07:00:00+00:00',
      gplc_avg: 0.99, gplc_updated: '2026-12-10T07:30:00+00:00',
    }] }, retrievedAt)
    expect(rows).toHaveLength(6)
    expect(rows.map(({ fuel, price, definition }) => [fuel, price, definition])).toEqual([
      ['diesel', 1.72, 'market_reported'], ['petrol_regular', 1.81, 'market_reported'],
      ['petrol_regular', 1.79, 'market_reported'], ['petrol_premium', 1.92, 'market_reported'],
      ['e85', 0.81, 'market_reported'], ['lpg', 0.99, 'market_reported'],
    ])
    expect(rows[0]).toMatchObject({ country: 'FR', currency: 'EUR', unit: 'litre', pricePerLitre: 1.72, official: true, retrievedAt })
    expect(rows[0].observedAt).toBe('2026-12-10T08:10:00.000Z')
    expect(FRANCE_PRIX_META.note).toContain('unweighted mean')
  })

  it('skips missing, invalid and non-positive prices; rejects empty payloads', () => {
    expect(franceFromPayload({ results: [{ gazole_avg: null, e10_avg: 'bad', sp98_avg: -1 }] }, retrievedAt)).toEqual([])
    expect(franceFromPayload({}, retrievedAt)).toEqual([])
  })

  it('uses the public aggregate endpoint and fails closed on an empty source response', async () => {
    const getJson = vi.fn().mockResolvedValue({ results: [{ e10_avg: 1.8, e10_updated: '2026-12-10T08:00:00Z' }] })
    const result = await francePrixCarburants.fetchAll({ now: Date.parse(retrievedAt), today: '2026-12-10', getJson, getText: vi.fn() })
    expect(result).toHaveLength(1)
    const calledUrl = new URL(getJson.mock.calls[0][0])
    expect(calledUrl.hostname).toBe('data.economie.gouv.fr')
    expect(calledUrl.searchParams.get('select')).toContain('avg(gazole_prix) as gazole_avg')
    const empty = { now: 0, today: '1970-01-01', getJson: vi.fn().mockResolvedValue({ results: [] }), getText: vi.fn() }
    await expect(francePrixCarburants.fetchAll(empty)).rejects.toThrow('no valid station-price averages')
  })
})
