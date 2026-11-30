import type { Asset, Point } from '@jitter/schema'

/**
 * Template artwork: flat silhouettes drawn from a polygon, so the same points serve as the baked
 * wrap outline (in image-normalized coordinates, exactly what `alphaHull` would produce).
 */
function svgAsset(
  id: string,
  name: string,
  points: Point[],
  fill: string,
  w: number,
  h: number,
): Asset {
  const d = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`)
    .join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}Z" fill="${fill}"/></svg>`
  const base64 =
    typeof btoa === 'function' ? btoa(svg) : Buffer.from(svg, 'utf8').toString('base64')
  return {
    id,
    name,
    mime: 'image/svg+xml',
    width: w,
    height: h,
    src: `data:image/svg+xml;base64,${base64}`,
  }
}

/** A fish, nose to the left, tail to the right. */
export const FISH_OUTLINE: Point[] = [
  [0.02, 0.5],
  [0.1, 0.3],
  [0.25, 0.14],
  [0.42, 0.08],
  [0.55, 0.12],
  [0.66, 0.24],
  [0.76, 0.38],
  [0.86, 0.12],
  [0.99, 0.04],
  [0.93, 0.5],
  [0.99, 0.96],
  [0.86, 0.88],
  [0.76, 0.62],
  [0.66, 0.76],
  [0.55, 0.88],
  [0.42, 0.92],
  [0.25, 0.86],
  [0.1, 0.7],
]

/** A leaf with a pointed tip. */
export const LEAF_OUTLINE: Point[] = [
  [0.5, 0.0],
  [0.68, 0.1],
  [0.84, 0.3],
  [0.92, 0.52],
  [0.86, 0.74],
  [0.7, 0.9],
  [0.54, 0.97],
  [0.5, 1.0],
  [0.46, 0.97],
  [0.3, 0.9],
  [0.14, 0.74],
  [0.08, 0.52],
  [0.16, 0.3],
  [0.32, 0.1],
]

export const fishAsset = svgAsset('asset-fish', 'fish.svg', FISH_OUTLINE, '#2a7f9e', 500, 300)
export const leafAsset = svgAsset('asset-leaf', 'leaf.svg', LEAF_OUTLINE, '#76b041', 300, 400)
