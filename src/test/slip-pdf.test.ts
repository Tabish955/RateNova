import { describe, expect, it } from 'vitest'
import { buildSlipPdf, wrapText, type SlipDocument } from '../lib/slip-pdf'

const DOC: SlipDocument = {
  eyebrow: 'Reference conversion',
  title: 'USD to PKR',
  subtitle: 'Reference rate for 23 November 2026',
  rows: [
    { label: 'You convert', value: '100.00 USD', code: 'usd' },
    { label: 'You receive', value: '27,638.23 PKR', code: 'pkr' },
    { label: 'Rate', value: '1 USD = 276.382 PKR' },
  ],
  pair: ['usd', 'pkr'] as [string, string],
  extras: [
    {
      from: 'KWD',
      to: 'PKR',
      send: '100.00 KWD',
      rate: '1 KWD = 903.271 PKR',
      receive: '90,327.10 PKR',
    },
    {
      from: 'USD',
      to: 'EUR',
      send: '100.00 USD',
      rate: '1 USD = 0.909029 EUR',
      receive: '90.90 EUR',
    },
  ],
  note: 'Reference rate only. Banks, cards and exchange counters add their own spread and fees.',
  footer: 'Prepared 23 Nov 2026, 15:20 with ratenova',
}

function asText(bytes: Uint8Array): string {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return text
}

describe('slip PDF', () => {
  it('writes a file a reader will open', () => {
    const text = asText(buildSlipPdf(DOC))
    expect(text.startsWith('%PDF-1.4\n')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(text).toContain('/Type /Catalog')
    expect(text).toContain('/BaseFont /Helvetica')
    expect(text).toContain('/BaseFont /Helvetica-Bold')
  })

  it('prints the pair, the figures and every added pair', () => {
    const text = asText(buildSlipPdf(DOC))
    expect(text).toContain('USD to PKR')
    expect(text).toContain('100.00 USD')
    expect(text).toContain('27,638.23 PKR')
    expect(text).toContain('ALSO ON THIS SLIP')
    expect(text).toContain('KWD to PKR')
    expect(text).toContain('USD to EUR')
    expect(text).toContain('1 KWD = 903.271 PKR')
    expect(text).toContain('90,327.10 PKR')
  })

  it('leaves the table out when nothing was added', () => {
    const text = asText(buildSlipPdf({ ...DOC, extras: [] }))
    expect(text).not.toContain('ALSO ON THIS SLIP')
  })

  it('points every cross-reference entry at its object', () => {
    const text = asText(buildSlipPdf(DOC))
    const startxref = Number(/startxref\n(\d+)\n/.exec(text)?.[1])
    expect(text.slice(startxref, startxref + 4)).toBe('xref')

    const rows = text.slice(startxref).split('\n').filter((line) => /^\d{10} 00000 n $/.test(line))
    expect(rows).toHaveLength(7)
    rows.forEach((row, index) => {
      const offset = Number(row.slice(0, 10))
      expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`)
    })
  })

  it('declares the length the stream actually has', () => {
    const text = asText(buildSlipPdf(DOC))
    const length = Number(/<< \/Length (\d+) >>\nstream\n/.exec(text)?.[1])
    const start = text.indexOf('stream\n') + 'stream\n'.length
    const end = text.indexOf('\nendstream')
    expect(text.slice(start, end).length).toBe(length)
  })

  it('escapes brackets and replaces glyphs WinAnsi cannot carry', () => {
    const text = asText(
      buildSlipPdf({
        ...DOC,
        title: 'USD to PKR (interbank)',
        subtitle: '₹ 1,000 — “today”',
      }),
    )
    expect(text).toContain('(USD to PKR \\(interbank\\))')
    expect(text).toContain('(Rs  1,000 - "today")')
  })

  it('embeds artwork as an image beside its row', () => {
    const raster = {
      width: 2,
      height: 2,
      rgb: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]),
    }
    const text = asText(buildSlipPdf({ ...DOC, marks: { eur: raster } }))

    expect(text).toContain('/Subtype /Image')
    expect(text).toContain('/Width 2 /Height 2')
    expect(text).toContain('/ColorSpace /DeviceRGB')
    expect(text).toContain('/XObject <<')
    expect(text).toContain(' cm /Im0 Do Q')
    // The pixels themselves travel uncompressed, as PDF expects them to.
    expect(text.includes(String.fromCharCode(255, 0, 0, 0, 255, 0))).toBe(true)
  })

  it('points every image name at an object that is actually an image', () => {
    const raster = { width: 1, height: 1, rgb: new Uint8Array([4, 5, 6]) }
    const text = asText(buildSlipPdf({ ...DOC, marks: { usd: raster, pkr: raster, eur: raster } }))

    const names = [...text.matchAll(/\/(Im\d+) (\d+) 0 R/g)]
    expect(names.length).toBeGreaterThan(0)
    for (const [, , objectNumber] of names) {
      const at = Number(objectNumber)
      const dictStart = text.indexOf(`${at} 0 obj`)
      expect(dictStart).toBeGreaterThan(0)
      expect(text.slice(dictStart, dictStart + 120)).toContain('/Subtype /Image')
    }
  })

  it('draws a monogram tile when a code has no artwork', () => {
    const text = asText(buildSlipPdf({ ...DOC, marks: {} }))
    expect(text).toContain(' re f Q')
    expect(text).toContain('(US)')
    expect(text).not.toContain('/Subtype /Image')
  })

  it('keeps the cross-reference table honest with images in the file', () => {
    const usd = { width: 1, height: 1, rgb: new Uint8Array([9, 9, 9]) }
    const pkr = { width: 1, height: 1, rgb: new Uint8Array([7, 7, 7]) }
    const text = asText(buildSlipPdf({ ...DOC, marks: { usd, pkr } }))
    const startxref = Number(/startxref\n(\d+)\n/.exec(text)?.[1])
    const rows = text.slice(startxref).split('\n').filter((line) => /^\d{10} 00000 n $/.test(line))
    expect(rows).toHaveLength(9)
    rows.forEach((row, index) => {
      const offset = Number(row.slice(0, 10))
      expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`)
    })
  })

  it('wraps a note on word boundaries', () => {
    const lines = wrapText('one two three four five six seven', 13)
    expect(lines).toEqual(['one two three', 'four five six', 'seven'])
    expect(lines.every((line) => line.length <= 13)).toBe(true)
  })
})
