import type { Shape } from '@jitter/schema'
import {
  ellipsePoints,
  ellipseShape,
  polygonShape,
  rectShape,
  type WorldShape,
} from '../geometry/shapes'
import type { Box } from './resolve'

export interface PlacedShape {
  shape: WorldShape
  /** World rings when the shape is (or became) a polygon; null for axis-aligned rect/ellipse. */
  rings: [number, number][][] | null
}

function rotateRing(points: [number, number][], box: Box): [number, number][] {
  if (box.rotation === 0) return points
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const a = (box.rotation * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return points.map(([x, y]) => {
    const dx = x - cx
    const dy = y - cy
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]
  })
}

/** A node's shape placed in page coordinates (box-normalized points mapped, then rotated). */
export function placeShape(shape: Shape, box: Box): PlacedShape {
  if (box.rotation === 0) {
    if (shape.kind === 'rect') return { shape: rectShape(box.x, box.y, box.w, box.h), rings: null }
    if (shape.kind === 'ellipse') {
      return {
        shape: ellipseShape(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2),
        rings: null,
      }
    }
  }
  let rings: [number, number][][]
  switch (shape.kind) {
    case 'rect':
      rings = [
        [
          [box.x, box.y],
          [box.x + box.w, box.y],
          [box.x + box.w, box.y + box.h],
          [box.x, box.y + box.h],
        ],
      ]
      break
    case 'ellipse':
      rings = [ellipsePoints(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2)]
      break
    case 'polygon':
      rings = shape.rings.map((ring) =>
        ring.map(([u, v]): [number, number] => [box.x + u * box.w, box.y + v * box.h]),
      )
      break
  }
  rings = rings.map((ring) => rotateRing(ring, box))
  return { shape: polygonShape(rings), rings }
}
