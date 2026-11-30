import type { Point } from '@jitter/schema'

export interface HullOptions {
  /** Alpha (0-255) above which a pixel counts as opaque. */
  threshold?: number
  /** Number of rows sampled into the outline. */
  samples?: number
  /** Rows on each side merged into each sample (envelope), smoothing jagged edges. */
  smooth?: number
  /** Longest side the image is downscaled to before scanning. */
  maxSize?: number
}

/**
 * The opaque outline of an image, for wrapping text around its silhouette. For each row it takes the
 * leftmost and rightmost opaque pixel, merges neighbouring rows as an envelope (so text never cuts
 * into the shape), and samples a polygon down the left edge and back up the right edge.
 *
 * Points are normalized to the image's own size. Returns null for an image with no meaningful
 * transparency (wrap it by its box instead). Holes and concavities across a row are not kept: each
 * row has one span. Runs once at import; the result is stored in the doc, never recomputed per frame.
 *
 * Approach adapted from Pretext's dynamic-layout demo (MIT, `pages/demos/wrap-geometry.ts`).
 */
export function alphaHull(
  source: CanvasImageSource,
  width: number,
  height: number,
  options: HullOptions = {},
): Point[] | null {
  const threshold = options.threshold ?? 16
  const samples = options.samples ?? 64
  const smooth = options.smooth ?? 2
  const maxSize = options.maxSize ?? 256

  const scale = Math.min(1, maxSize / Math.max(width, height))
  const cw = Math.max(1, Math.round(width * scale))
  const ch = Math.max(1, Math.round(height * scale))
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(cw, ch)
      : Object.assign(document.createElement('canvas'), { width: cw, height: ch })
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (ctx === null) return null
  ctx.clearRect(0, 0, cw, ch)
  ctx.drawImage(source, 0, 0, cw, ch)
  const data = ctx.getImageData(0, 0, cw, ch).data

  const left = new Int32Array(ch).fill(-1)
  const right = new Int32Array(ch).fill(-1)
  let transparent = 0
  for (let y = 0; y < ch; y++) {
    const row = y * cw * 4
    for (let x = 0; x < cw; x++) {
      const a = data[row + x * 4 + 3]!
      if (a > threshold) {
        if (left[y] === -1) left[y] = x
        right[y] = x
      } else {
        transparent++
      }
    }
  }
  // Under 2% clear pixels: treat as an opaque picture.
  if (transparent < cw * ch * 0.02) return null

  let first = -1
  let last = -1
  for (let y = 0; y < ch; y++) {
    if (left[y] !== -1) {
      if (first === -1) first = y
      last = y
    }
  }
  if (first === -1) return null

  // Envelope over neighbouring rows; rows with no opaque pixel take their neighbours' extent.
  const envelope = (y: number): [number, number] => {
    let l = Infinity
    let r = -Infinity
    for (let k = Math.max(first, y - smooth); k <= Math.min(last, y + smooth); k++) {
      if (left[k] === -1) continue
      l = Math.min(l, left[k]!)
      r = Math.max(r, right[k]!)
    }
    return Number.isFinite(l) ? [l, r] : [0, 0]
  }

  const rows: number[] = []
  const span = last - first
  const count = Math.max(2, Math.min(samples, span + 1))
  for (let i = 0; i < count; i++) rows.push(Math.round(first + (span * i) / (count - 1)))

  const leftSide: Point[] = []
  const rightSide: Point[] = []
  rows.forEach((y, i) => {
    const [l, r] = envelope(y)
    // First sample sits on the top edge of its row, last on the bottom edge.
    const v = (i === 0 ? y : i === rows.length - 1 ? y + 1 : y + 0.5) / ch
    leftSide.push([l / cw, v])
    rightSide.push([(r + 1) / cw, v])
  })
  return [...leftSide, ...rightSide.reverse()]
}
