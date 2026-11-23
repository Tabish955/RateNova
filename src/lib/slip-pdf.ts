/**
 * A slip as a PDF file, written by hand.
 *
 * The site ships no PDF library: a slip is a title, a handful of labelled
 * figures, an optional table of extra currencies, a note and a footer, and that
 * is a small, well-specified corner of PDF. Building the file here keeps the
 * page weight unchanged, works offline, and means the exported file never leaves
 * the browser — the only thing a slip says about the visitor is what they typed.
 *
 * The output is PDF 1.4 with the two base-14 Helvetica faces and WinAnsi text,
 * so every reader opens it without an embedded font.
 */

export type SlipRow = { label: string; value: string }

export type SlipExtra = { code: string; name: string; rate: string; amount: string }

export type SlipDocument = {
  /** Small caps line above the title, e.g. REFERENCE CONVERSION. */
  eyebrow: string
  /** The pair, e.g. "USD to PKR". */
  title: string
  /** One line under the title, e.g. "Reference rate for 23 November 2026". */
  subtitle: string
  rows: SlipRow[]
  extras: SlipExtra[]
  note: string
  footer: string
}

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = 56
const RIGHT = PAGE_WIDTH - MARGIN

const INK: [number, number, number] = [0.071, 0.067, 0.051]
const SOFT: [number, number, number] = [0.36, 0.33, 0.29]
const ACCENT: [number, number, number] = [0.047, 0.361, 0.275]
const RULE: [number, number, number] = [0.83, 0.81, 0.76]

/** WinAnsi has no glyph beyond Latin-1, so anything outside it is transliterated. */
const SUBSTITUTES: Record<string, string> = {
  '–': '-',
  '—': '-',
  '‑': '-',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '·': '-',
  '→': '->',
  '↔': '<->',
  '₹': 'Rs ',
  '₨': 'Rs ',
  '₩': 'KRW ',
  '₺': 'TRY ',
  '₦': 'NGN ',
  '₴': 'UAH ',
  '₪': 'ILS ',
  '฿': 'THB ',
}

function latin(text: string): string {
  let out = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 63
    if (code >= 32 && code <= 126) out += char
    else if (SUBSTITUTES[char] !== undefined) out += SUBSTITUTES[char]
    else if (code >= 160 && code <= 255) out += char
    else out += ' '
  }
  return out
}

function escapePdf(text: string): string {
  return latin(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function text(font: 'F1' | 'F2', size: number, color: [number, number, number], x: number, y: number, body: string, tracking = 0): string {
  const color3 = color.map((value) => value.toFixed(3)).join(' ')
  const spacing = tracking > 0 ? `${tracking.toFixed(2)} Tc ` : ''
  const reset = tracking > 0 ? ' 0 Tc' : ''
  return `BT /${font} ${size} Tf ${color3} rg ${spacing}1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdf(body)}) Tj${reset} ET`
}

function line(x1: number, y1: number, x2: number, y2: number, color: [number, number, number], width = 0.7): string {
  const color3 = color.map((value) => value.toFixed(3)).join(' ')
  return `q ${color3} RG ${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`
}

function rule(y: number, color: [number, number, number] = RULE, width = 0.7): string {
  return line(MARGIN, y, RIGHT, y, color, width)
}

/** Breaks a paragraph into lines of at most `max` characters, on word boundaries. */
export function wrapText(body: string, max: number): string[] {
  const words = body.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    if (!current) {
      current = word
    } else if (current.length + 1 + word.length <= max) {
      current += ` ${word}`
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function content(doc: SlipDocument): string {
  const ops: string[] = []

  ops.push(text('F2', 22, INK, MARGIN, 792, 'ratenova'))
  ops.push(text('F1', 8, ACCENT, RIGHT - 132, 794, doc.eyebrow.toUpperCase(), 1.8))
  ops.push(rule(778, ACCENT, 0.9))

  ops.push(text('F2', 26, INK, MARGIN, 726, doc.title))
  ops.push(text('F1', 10.5, SOFT, MARGIN, 704, doc.subtitle))

  let y = 664
  for (const row of doc.rows) {
    ops.push(text('F1', 9.5, SOFT, MARGIN, y, row.label.toUpperCase(), 0.9))
    ops.push(text('F2', 11, INK, MARGIN + 190, y, row.value))
    ops.push(rule(y - 8, RULE, 0.4))
    y -= 26
  }

  if (doc.extras.length > 0) {
    y -= 6
    ops.push(text('F2', 9, ACCENT, MARGIN, y, 'ALSO ON THIS SLIP', 1.4))
    y -= 20
    ops.push(text('F1', 8, SOFT, MARGIN, y, 'CODE', 1.1))
    ops.push(text('F1', 8, SOFT, MARGIN + 90, y, 'NAME', 1.1))
    ops.push(text('F1', 8, SOFT, MARGIN + 250, y, 'RATE', 1.1))
    ops.push(text('F1', 8, SOFT, MARGIN + 390, y, 'AMOUNT', 1.1))
    y -= 6
    ops.push(rule(y, RULE, 0.4))
    y -= 15
    for (const extra of doc.extras) {
      ops.push(text('F2', 10, INK, MARGIN, y, extra.code))
      ops.push(text('F1', 9.5, SOFT, MARGIN + 90, y, extra.name.slice(0, 28)))
      ops.push(text('F1', 9.5, INK, MARGIN + 250, y, extra.rate))
      ops.push(text('F1', 9.5, INK, MARGIN + 390, y, extra.amount))
      y -= 20
    }
  }

  const noteTop = y - 24
  let noteY = noteTop
  for (const paragraph of doc.note.split('\n')) {
    for (const wrapped of wrapText(paragraph, 92)) {
      ops.push(text('F1', 8.5, SOFT, MARGIN, noteY, wrapped))
      noteY -= 13
    }
    noteY -= 4
  }

  ops.push(rule(96))
  ops.push(text('F1', 8, SOFT, MARGIN, 80, doc.footer))
  ops.push(text('F1', 8, ACCENT, RIGHT - 96, 80, 'ratenova.vercel.app'))

  return ops.join('\n')
}

function streamObject(body: string): string {
  const body1 = latin(body)
  return `<< /Length ${body1.length} >>\nstream\n${body1}\nendstream`
}

/** Assembles the file: header, six objects, the cross-reference table, trailer. */
export function buildSlipPdf(doc: SlipDocument): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      '/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
    streamObject(content(doc)),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ]

  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(body.length)
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  })

  const xrefStart = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`
  }
  body +=
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info << /Producer (ratenova) /Title (${escapePdf(doc.title)}) >> >>\n` +
    `startxref\n${xrefStart}\n%%EOF\n`

  // Every character is single-byte, so the string and the file share offsets.
  const bytes = new Uint8Array(body.length)
  for (let index = 0; index < body.length; index += 1) bytes[index] = body.charCodeAt(index) & 0xff
  return bytes
}

/** Hands the file to the browser. Nothing is uploaded; the object URL is local. */
export function downloadPdf(bytes: Uint8Array, filename: string): void {
  const buffer = new ArrayBuffer(bytes.length)
  new Uint8Array(buffer).set(bytes)
  const blob = new Blob([buffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
