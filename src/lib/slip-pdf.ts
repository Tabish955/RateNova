/**
 * A slip as a PDF file, written by hand.
 *
 * The site ships no PDF library: a slip is a title, a handful of labelled
 * figures, a table of extra pairs, a note and a footer, and that
 * is a small, well-specified corner of PDF. Building the file here keeps the
 * page weight unchanged, works offline, and means the exported file never leaves
 * the browser — the only thing a slip says about the visitor is what they typed.
 *
 * The artwork is handed in already rasterised (see `slip-marks.ts`): each mark
 * becomes a small RGB image object, placed beside its row or beside both codes
 * of a pair. A code with no artwork gets a monogram tile drawn in vector, so a
 * long-tail coin still looks deliberate rather than broken.
 *
 * The output is PDF 1.4 with the two base-14 Helvetica faces and WinAnsi text,
 * so every reader opens it without an embedded font.
 */

export type SlipRow = { label: string; value: string; code?: string }

/** A second conversion on the same slip: its own pair, rate and received amount. */
export type SlipExtra = { from: string; to: string; send: string; rate: string; receive: string }

/** Raw pixels, no alpha: what an image object wants. */
export type SlipRaster = { width: number; height: number; rgb: Uint8Array }

export type SlipMarkSet = Record<string, SlipRaster | undefined>

export type SlipDocument = {
  /** Small caps line above the title, e.g. REFERENCE CONVERSION. */
  eyebrow: string
  /** The pair, e.g. "USD to PKR". */
  title: string
  /** One line under the title, e.g. "Reference rate for 23 November 2026". */
  subtitle: string
  rows: SlipRow[]
  extras: SlipExtra[]
  marks?: SlipMarkSet
  /** Codes shown as artwork beside the title. */
  pair?: [string, string]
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

function text(
  font: 'F1' | 'F2',
  size: number,
  color: [number, number, number],
  x: number,
  y: number,
  body: string,
  tracking = 0,
): string {
  const color3 = color.map((value) => value.toFixed(3)).join(' ')
  const spacing = tracking > 0 ? `${tracking.toFixed(2)} Tc ` : ''
  const reset = tracking > 0 ? ' 0 Tc' : ''
  return `BT /${font} ${size} Tf ${color3} rg ${spacing}1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdf(body)}) Tj${reset} ET`
}

function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: [number, number, number],
  width = 0.7,
): string {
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

type Placement = { name: string; raster: SlipRaster }

function content(doc: SlipDocument): { ops: string; images: Placement[] } {
  const ops: string[] = []
  const images: Placement[] = []
  /** One image object per distinct raster: a pair drawn twice is stored once. */
  const stored = new Map<SlipRaster, string>()
  const marks = doc.marks ?? {}

  const initials = (code: string): string => code.replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase() || '??'

  /** Artwork when there is some, a small monogram tile when there is not. */
  const mark = (code: string | undefined, x: number, y: number, height: number): string => {
    if (!code) return ''
    const raster = marks[code.toLowerCase()]
    if (raster && raster.width > 0 && raster.height > 0) {
      let name = stored.get(raster)
      if (!name) {
        name = `Im${images.length}`
        images.push({ name, raster })
        stored.set(raster, name)
      }
      const width = Math.min(height * 1.9, Math.max(height * 0.5, (height * raster.width) / raster.height))
      return `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /${name} Do Q`
    }
    const size = height
    const color3 = INK.map((value) => value.toFixed(3)).join(' ')
    return (
      `q ${color3} rg ${x.toFixed(2)} ${y.toFixed(2)} ${size.toFixed(2)} ${size.toFixed(2)} re f Q ` +
      text('F2', size * 0.42, [1, 1, 1], x + size * 0.2, y + size * 0.34, initials(code))
    )
  }

  ops.push(text('F2', 22, INK, MARGIN, 792, 'ratenova'))
  ops.push(text('F1', 8, ACCENT, RIGHT - 132, 794, doc.eyebrow.toUpperCase(), 1.8))
  ops.push(rule(778, ACCENT, 0.9))

  if (doc.pair) {
    ops.push(mark(doc.pair[1], RIGHT - 30, 716, 26))
    ops.push(mark(doc.pair[0], RIGHT - 66, 716, 26))
  }

  ops.push(text('F2', 26, INK, MARGIN, 726, doc.title))
  ops.push(text('F1', 10.5, SOFT, MARGIN, 704, doc.subtitle))

  let y = 664
  for (const row of doc.rows) {
    ops.push(mark(row.code, MARGIN, y - 3, 15))
    ops.push(text('F1', 9.5, SOFT, MARGIN + 26, y, row.label.toUpperCase(), 0.9))
    ops.push(text('F2', 11, INK, MARGIN + 214, y, row.value))
    ops.push(rule(y - 8, RULE, 0.4))
    y -= 26
  }

  if (doc.extras.length > 0) {
    y -= 6
    ops.push(text('F2', 9, ACCENT, MARGIN, y, 'ALSO ON THIS SLIP', 1.4))
    y -= 20
    ops.push(text('F1', 8, SOFT, MARGIN + 34, y, 'PAIR', 1.1))
    ops.push(text('F1', 8, SOFT, MARGIN + 152, y, 'CONVERTS', 1.1))
    ops.push(text('F1', 8, SOFT, MARGIN + 254, y, 'RATE', 1.1))
    ops.push(text('F1', 8, SOFT, MARGIN + 376, y, 'RECEIVES', 1.1))
    y -= 6
    ops.push(rule(y, RULE, 0.4))
    y -= 17
    for (const extra of doc.extras) {
      ops.push(mark(extra.from, MARGIN, y - 2, 13))
      ops.push(mark(extra.to, MARGIN + 16, y - 2, 13))
      ops.push(text('F2', 10, INK, MARGIN + 34, y, `${extra.from} to ${extra.to}`))
      ops.push(text('F1', 9, SOFT, MARGIN + 152, y, extra.send))
      ops.push(text('F1', 8.5, SOFT, MARGIN + 254, y, extra.rate))
      ops.push(text('F1', 9, INK, MARGIN + 376, y, extra.receive))
      y -= 22
    }
  }

  let noteY = y - 24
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

  return { ops: ops.join('\n'), images }
}

/** Byte-level assembly, so image payloads and text offsets share one clock. */
class PdfFile {
  private parts: Uint8Array[] = []
  private offsets: number[] = []
  length = 0

  text(body: string): void {
    const bytes = new Uint8Array(body.length)
    for (let index = 0; index < body.length; index += 1) bytes[index] = body.charCodeAt(index) & 0xff
    this.bytes(bytes)
  }

  bytes(bytes: Uint8Array): void {
    this.parts.push(bytes)
    this.length += bytes.length
  }

  startObject(index: number): void {
    this.offsets[index - 1] = this.length
    this.text(`${index} 0 obj\n`)
  }

  endObject(): void {
    this.text('endobj\n')
  }

  finish(objectCount: number, xrefStart: number): Uint8Array {
    const head = `trailer\n<< /Size ${objectCount + 1} /Root 1 0 R /Info 2 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
    this.text(head)
    const total = this.parts.reduce((sum, part) => sum + part.length, 0)
    const out = new Uint8Array(total)
    let at = 0
    for (const part of this.parts) {
      out.set(part, at)
      at += part.length
    }
    return out
  }

  get xrefTable(): string {
    let table = `xref\n0 ${this.offsets.length + 1}\n0000000000 65535 f \n`
    for (const offset of this.offsets) {
      table += `${String(offset).padStart(10, '0')} 00000 n \n`
    }
    return table
  }
}

/** Assembles the file: header, objects (with artwork), cross-reference table, trailer. */
export function buildSlipPdf(doc: SlipDocument): Uint8Array {
  const { ops, images } = content(doc)
  const contentBytes = (() => {
    const bytes = new Uint8Array(ops.length)
    for (let index = 0; index < ops.length; index += 1) bytes[index] = ops.charCodeAt(index) & 0xff
    return bytes
  })()

  // Objects 1-7 are the catalogue, info, pages, page, the two fonts and the
  // content stream, so artwork begins at 8.
  const xObjects = images
    .map((image, index) => `/${image.name} ${8 + index} 0 R`)
    .join(' ')

  const objects: Array<{ dict: string; body?: Uint8Array }> = [
    { dict: '<< /Type /Catalog /Pages 3 0 R >>' },
    {
      dict: `<< /Title (${escapePdf(doc.title)}) /Producer (ratenova) /Creator (ratenova) >>`,
    },
    { dict: '<< /Type /Pages /Kids [4 0 R] /Count 1 >>' },
    {
      dict:
        `<< /Type /Page /Parent 3 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 5 0 R /F2 6 0 R >> ` +
        (images.length > 0 ? `/XObject << ${xObjects} >> ` : '') +
        `>> /Contents 7 0 R >>`,
    },
    { dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>' },
    { dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>' },
    { dict: `<< /Length ${contentBytes.length} >>`, body: contentBytes },
  ]

  for (const image of images) {
    const { width, height, rgb } = image.raster
    objects.push({
      dict:
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${rgb.length} >>`,
      body: rgb,
    })
  }

  const file = new PdfFile()
  file.text('%PDF-1.4\n')
  objects.forEach((object, index) => {
    file.startObject(index + 1)
    if (object.body) {
      file.text(`${object.dict}\nstream\n`)
      file.bytes(object.body)
      file.text('\nendstream\n')
    } else {
      file.text(`${object.dict}\n`)
    }
    file.endObject()
  })

  const xrefStart = file.length
  file.text(file.xrefTable)
  return file.finish(objects.length, xrefStart)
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
