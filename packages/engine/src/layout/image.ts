import type { Asset, ImageNode, Point } from '@jitter/schema'
import type { Box } from './resolve'
import { placeShape, type PlacedShape } from './world'
import { rectShape } from '../geometry/shapes'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Where the image's pixels land inside its box (CSS object-fit, centred). */
export function drawnRect(
  fit: ImageNode['fit'],
  box: Box,
  asset: Pick<Asset, 'width' | 'height'>,
): Rect {
  const scale =
    fit === 'contain'
      ? Math.min(box.w / asset.width, box.h / asset.height)
      : Math.max(box.w / asset.width, box.h / asset.height)
  const w = asset.width * scale
  const h = asset.height * scale
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}

/**
 * The shape text wraps around. `alpha` follows the baked opaque outline, mapped from image space to
 * where the image is drawn. `box` (and `cover`, which fills the box) uses the drawn rectangle.
 * Rotation is applied around the box centre, like the image itself.
 */
export function imageWrapShape(node: ImageNode, asset: Asset, box: Box): PlacedShape {
  const fit =
    node.fit === 'cover'
      ? { x: box.x, y: box.y, w: box.w, h: box.h }
      : drawnRect('contain', box, asset)
  const toBox = ([u, v]: Point): [number, number] => [
    box.w === 0 ? 0 : (fit.x - box.x + u * fit.w) / box.w,
    box.h === 0 ? 0 : (fit.y - box.y + v * fit.h) / box.h,
  ]
  if (node.wrapShape === 'alpha' && node.hull !== null && node.fit === 'contain') {
    return placeShape({ kind: 'polygon', rings: [node.hull.map(toBox)] }, box)
  }
  if (box.rotation === 0) return { shape: rectShape(fit.x, fit.y, fit.w, fit.h), rings: null }
  const corners: Point[] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  return placeShape({ kind: 'polygon', rings: [corners.map(toBox)] }, box)
}
