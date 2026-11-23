/**
 * Turns each currency's artwork into pixels the PDF writer can embed.
 *
 * Browsers cannot put an SVG directly into a PDF, so the SVG is read, measured
 * from its own viewBox, drawn onto a canvas against white and handed back as raw
 * RGB. Everything happens locally: the files are already part of the site, and
 * nothing about the images leaves the page.
 */

import { markAssetPath } from './marks'
import type { SlipMarkSet, SlipRaster } from './slip-pdf'

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '')

function viewBoxAspect(source: string): number | null {
  const match = /viewBox="([^"]+)"/i.exec(source)
  if (!match) return null
  const parts = match[1].trim().split(/[\s,]+/).map(Number)
  if (parts.length !== 4 || !parts[2] || !parts[3]) return null
  return parts[2] / parts[3]
}

const LOAD_TIMEOUT_MS = 4000

function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((resolve) => {
      setTimeout(() => resolve(fallback), LOAD_TIMEOUT_MS)
    }),
  ])
}

function loadSvg(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('The mark could not be drawn.'))
    }
    image.src = url
  })
}

/** Draws one SVG into `height` pixels, keeping the artwork's own proportions. */
function canvasAvailable(): boolean {
  try {
    return typeof document !== 'undefined' && document.createElement('canvas').getContext('2d') !== null
  } catch {
    return false
  }
}

async function rasterise(src: string, height: number): Promise<SlipRaster | null> {
  if (!canvasAvailable()) return null
  const response = await fetch(src)
  if (!response.ok) return null
  const source = await response.text()
  const aspect = viewBoxAspect(source) ?? 1
  const image = await loadSvg(source)

  const width = Math.max(4, Math.round(height * Math.min(1.9, Math.max(0.5, aspect))))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)

  const data = context.getImageData(0, 0, width, height).data
  const rgb = new Uint8Array(width * height * 3)
  for (let read = 0, write = 0; read < data.length; read += 4) {
    rgb[write] = data[read]
    rgb[write + 1] = data[read + 1]
    rgb[write + 2] = data[read + 2]
    write += 3
  }
  return { width, height, rgb }
}

/**
 * Artwork for the codes on a slip — the pair, plus every currency added to it.
 * Codes with no artwork are left out on purpose; the PDF draws a monogram tile
 * for those instead.
 */
export async function rasteriseMarks(codes: string[], height = 40): Promise<SlipMarkSet> {
  if (typeof document === 'undefined') return {}

  const unique = [...new Set(codes.map((code) => code.toLowerCase()).filter(Boolean))]
  const entries = await Promise.all(
    unique.map(async (code) => {
      const asset = markAssetPath(code, BASE)
      if (!asset) return [code, undefined] as const
      try {
        return [code, await withTimeout(rasterise(asset.src, height).catch(() => null), null)] as const
      } catch {
        return [code, undefined] as const
      }
    }),
  )

  const out: SlipMarkSet = {}
  for (const [code, raster] of entries) {
    if (raster) out[code] = raster
  }
  return out
}
