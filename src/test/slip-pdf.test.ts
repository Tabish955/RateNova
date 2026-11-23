import { describe, expect, it } from 'vitest'
import { buildSlipPdf, wrapText, type SlipDocument } from '../lib/slip-pdf'

const DOC: SlipDocument = {
  eyebrow: 'Reference conversion',
  title: 'USD to PKR',
  subtitle: 'Reference rate for 23 November 2026',
  rows: [
    { label: 'You convert', value: '100.00 USD' },
    { label: 'You receive', value: '27,638.23 PKR' },
    { label: 'Rate', value: '1 USD = 276.382 PKR' },
  ],
  extras: [
    { code: 'EUR', name: 'Euro', rate: '0.909029', amount: '90.90' },
    { code: 'INR', name: 'Indian Rupee', rate: '92.8066', amount: '9,280.66' },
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

  it('prints the pair, the figures and every added currency', () => {
    const text = asText(buildSlipPdf(DOC))
    expect(text).toContain('USD to PKR')
    expect(text).toContain('100.00 USD')
    expect(text).toContain('27,638.23 PKR')
    expect(text).toContain('ALSO ON THIS SLIP')
    expect(text).toContain('EUR')
    expect(text).toContain('INR')
    expect(text).toContain('9,280.66')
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
    expect(rows).toHaveLength(6)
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

  it('wraps a note on word boundaries', () => {
    const lines = wrapText('one two three four five six seven', 13)
    expect(lines).toEqual(['one two three', 'four five six', 'seven'])
    expect(lines.every((line) => line.length <= 13)).toBe(true)
  })
})
