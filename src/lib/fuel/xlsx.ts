/**
 * The smallest XLSX reader that is honest about what it cannot do.
 *
 * Two of the sources the project wants publish spreadsheets rather than CSV or JSON: the
 * New Zealand Commerce Commission's fortnightly price file and, next, the EU Weekly Oil
 * Bulletin. A spreadsheet is a zip with XML inside it, so reading one is a zip reader and
 * an XML reader, both of which fit in this file. Adding a spreadsheet library for that
 * would put a dependency and a few hundred kilobytes into a function that already has a
 * 12 second budget and a size limit, so it is done here instead.
 *
 * What it reads: the first worksheet, cell values, shared strings, inline strings, and
 * numbers. What it does not read: formatting, formulas (their cached values are read
 * instead, which is what a published file carries), multiple sheets, or anything behind a
 * pivot. A file it cannot understand is refused with the row it choked on, because a
 * parser that guesses at a layout is worse than one that says which row it could not read.
 */

/** A worksheet as rows of cell text, column-aligned, gaps filled with empty strings. */
export type SheetRows = string[][]

type Entry = { name: string; method: number; compressed: number; offset: number; size: number }

const SIG_EOCD = 0x06054b50
const SIG_CENTRAL = 0x02014b50
const SIG_LOCAL = 0x04034b50
const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024
const MAX_ARCHIVE_ENTRIES = 2_048
const MAX_ENTRY_OUTPUT_BYTES = 16 * 1024 * 1024
const MAX_TOTAL_OUTPUT_BYTES = 64 * 1024 * 1024

function u16(bytes: Uint8Array, at: number): number {
  return bytes[at] | (bytes[at + 1] << 8)
}

function u32(bytes: Uint8Array, at: number): number {
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0
}

const decoder = new TextDecoder('utf-8')

/** The zip directory, which sits at the end of the file behind a variable-length comment. */
function readDirectory(bytes: Uint8Array): Entry[] {
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) throw new Error('XLSX archive exceeds the compressed-size limit')
  let eocd = -1
  const floor = Math.max(0, bytes.length - 66_000)
  for (let at = bytes.length - 22; at >= floor; at -= 1) {
    if (u32(bytes, at) === SIG_EOCD) {
      eocd = at
      break
    }
  }
  if (eocd < 0) throw new Error('not an XLSX file: no zip directory')

  const count = u16(bytes, eocd + 10)
  if (count > MAX_ARCHIVE_ENTRIES) throw new Error('XLSX archive contains too many entries')
  let at = u32(bytes, eocd + 16)
  const entries: Entry[] = []
  for (let index = 0; index < count; index += 1) {
    if (u32(bytes, at) !== SIG_CENTRAL) throw new Error('not an XLSX file: broken zip directory')
    const method = u16(bytes, at + 10)
    const compressed = u32(bytes, at + 20)
    const size = u32(bytes, at + 24)
    const nameLength = u16(bytes, at + 28)
    const extraLength = u16(bytes, at + 30)
    const commentLength = u16(bytes, at + 32)
    const offset = u32(bytes, at + 42)
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    entries.push({ name, method, compressed, offset, size })
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

async function collectLimited(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel().catch(() => undefined)
        throw new Error('XLSX entry exceeds the expanded-size limit')
      }
      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw error
  }

  const output = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

async function inflateRaw(bytes: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return collectLimited(stream, limit)
}

async function readEntry(bytes: Uint8Array, entry: Entry, limit: number): Promise<Uint8Array> {
  const at = entry.offset
  if (u32(bytes, at) !== SIG_LOCAL) throw new Error('not an XLSX file: bad local header')
  const nameLength = u16(bytes, at + 26)
  const extraLength = u16(bytes, at + 28)
  const start = at + 30 + nameLength + extraLength
  const raw = bytes.subarray(start, start + entry.compressed)
  // Method 0 is stored, which is what the tests write. Published files use method 8.
  if (entry.method === 0) {
    if (raw.byteLength > limit) throw new Error('XLSX entry exceeds the expanded-size limit')
    return raw
  }
  if (entry.method !== 8) throw new Error(`XLSX entry uses unsupported compression method ${entry.method}`)
  return inflateRaw(raw, limit)
}

/** Strip the namespace prefix Excel puts on every element: `<x:row>` and `<x:c>` are common. */
function localName(text: string): string {
  return text.replace(/<(\/?)(?:[A-Za-z0-9]+:)/g, '<$1')
}

function unescape(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&')
}

/** `B12` to 1, so a sparse row can be placed in its real column. */
function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/.exec(reference)?.[1] ?? ''
  let index = 0
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64)
  return index - 1
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = []
  const items = xml.match(/<si\b[\s\S]*?<\/si>|<si\b[^>]*\/>/g) ?? []
  for (const item of items) {
    // A rich-text string is several <r><t> runs; the text is all of them joined.
    const runs = item.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) ?? []
    out.push(runs.map((run) => unescape(run.replace(/<[^>]+>/g, ''))).join(''))
  }
  return out
}

function parseSheet(xml: string, shared: string[]): SheetRows {
  const rows: SheetRows = []
  const rowPattern = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g
  let rowMatch: RegExpExecArray | null
  while ((rowMatch = rowPattern.exec(xml)) !== null) {
    const cells: string[] = []
    const inner = rowMatch[1] ?? ''
    const cellPattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
    let cellMatch: RegExpExecArray | null
    while ((cellMatch = cellPattern.exec(inner)) !== null) {
      const attributes = cellMatch[1] ?? ''
      const body = cellMatch[2] ?? ''
      const reference = /\br="([A-Z]+\d+)"/.exec(attributes)?.[1]
      const type = /\bt="([^"]+)"/.exec(attributes)?.[1]
      const value = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
      const inline = /<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? (/<t\b/.test(body) ? body : undefined)

      let text = ''
      if (type === 's') text = value === undefined ? '' : (shared[Number(value)] ?? '')
      else if (type === 'inlineStr' && inline) text = unescape(inline.replace(/<[^>]+>/g, ''))
      else if (value !== undefined) text = unescape(value)
      else if (inline) text = unescape(inline.replace(/<[^>]+>/g, ''))

      const column = reference ? columnIndex(reference) : cells.length
      while (cells.length < column) cells.push('')
      cells[column] = text
    }
    rows.push(cells)
  }
  return rows
}

export type NamedSheet = { name: string; rows: SheetRows }

/** The worksheet names in the order the workbook lists them, via its relationships file. */
async function sheetNames(
  entries: Map<string, Entry>,
  read: (entry: Entry) => Promise<Uint8Array>,
): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  const workbook = entries.get('xl/workbook.xml')
  const rels = entries.get('xl/_rels/workbook.xml.rels')
  if (!workbook || !rels) return names
  const relTargets = new Map<string, string>()
  const relXml = localName(decoder.decode(await read(rels)))
  for (const match of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(match[0])?.[1]
    const target = /\bTarget="([^"]+)"/.exec(match[0])?.[1]
    if (id && target) relTargets.set(id, target.replace(/^\/?xl\//, '').replace(/^\//, ''))
  }
  const workbookXml = localName(decoder.decode(await read(workbook)))
  for (const match of workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]*)"/.exec(match[0])?.[1]
    const rid = /\br:id="([^"]+)"/.exec(match[0])?.[1]
    const target = rid ? relTargets.get(rid) : undefined
    if (name && target) names.set(`xl/${target}`, unescape(name))
  }
  return names
}

/**
 * Read every worksheet in an XLSX file, in the order the workbook lists them.
 *
 * More than one is normal: the New Zealand file opens on a sheet of chart numbers and keeps
 * the dated table on another. A caller that wants the first sheet uses `readXlsx`; a caller
 * that has to find the table by its headings looks through them all.
 */
export async function readXlsxSheets(bytes: Uint8Array): Promise<NamedSheet[]> {
  const entries = readDirectory(bytes)
  const byName = new Map(entries.map((entry) => [entry.name, entry]))
  let expandedBytes = 0
  const read = async (entry: Entry) => {
    const remaining = MAX_TOTAL_OUTPUT_BYTES - expandedBytes
    if (remaining <= 0) throw new Error('XLSX archive exceeds the expanded-size limit')
    const content = await readEntry(bytes, entry, Math.min(MAX_ENTRY_OUTPUT_BYTES, remaining))
    expandedBytes += content.byteLength
    return content
  }
  const names = await sheetNames(byName, read)

  const shared = byName.get('xl/sharedStrings.xml')
  // The prefix has to come off this file too. A workbook written by a tool that prefixes
  // every element leaves `<x:si><x:t>` here, and a parser that only strips prefixes from
  // the sheet then finds no strings at all: every heading and every date silently becomes
  // an empty cell while the numbers survive, which reads like a file with no table in it.
  const sharedStrings = shared
    ? parseSharedStrings(localName(decoder.decode(await read(shared))))
    : []

  // Not every workbook names its sheets `sheet1.xml`. The New Zealand file's table sheet is
  // named for its contents, which a stricter pattern silently skips: the reader then sees
  // one sheet of chart numbers and reports that there is no price table anywhere.
  const order = new Map<string, number>()
  let position = 0
  for (const path of names.keys()) order.set(path, position++)

  const sheets = entries
    .filter((entry) => /^xl\/worksheets\/[^/]+\.xml$/.test(entry.name))
    .sort((a, b) => {
      const left = order.get(a.name)
      const right = order.get(b.name)
      if (left !== undefined && right !== undefined) return left - right
      if (left !== undefined) return -1
      if (right !== undefined) return 1
      return a.name.localeCompare(b.name)
    })
  if (sheets.length === 0) throw new Error('XLSX has no worksheet')

  const out: NamedSheet[] = []
  for (const sheet of sheets) {
    const xml = localName(decoder.decode(await read(sheet)))
    const fallback = sheet.name.replace(/^xl\/worksheets\//, '').replace(/\.xml$/, '')
    out.push({ name: names.get(sheet.name) ?? fallback, rows: parseSheet(xml, sharedStrings) })
  }
  return out
}

/**
 * Read the first worksheet of an XLSX file.
 *
 * Throws with a description rather than returning an empty table, so a provider can record
 * the failure instead of publishing nothing and looking successful.
 */
export async function readXlsx(bytes: Uint8Array): Promise<SheetRows> {
  const sheets = await readXlsxSheets(bytes)
  const rows = sheets[0]?.rows ?? []
  if (rows.length === 0) throw new Error('XLSX worksheet is empty')
  return rows
}

/**
 * An Excel date serial as an ISO day. Cells that carry a real date are stored as the number
 * of days since 1899-12-30, which is bug-compatible with 1900 not being a leap year.
 */
export function excelDay(value: string): string | null {
  const serial = Number(value)
  if (!Number.isFinite(serial) || serial < 2_000 || serial > 80_000) return null
  const epoch = Date.UTC(1899, 11, 30)
  const day = new Date(epoch + Math.round(serial) * 86_400_000)
  if (Number.isNaN(day.getTime())) return null
  return day.toISOString().slice(0, 10)
}
