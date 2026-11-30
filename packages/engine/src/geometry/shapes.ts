import { mergeIntervals, type Interval } from './intervals'

/**
 * A shape in page coordinates, prepared for band queries.
 *
 * Band queries answer: for the horizontal band [top, bottom), which x-intervals does the shape cover?
 * - `union`: x covered by the shape at *any* y in the band. Used for obstacles: a line must avoid
 *   every part of the shape it touches.
 * - `intersect`: x covered at *every* y in the band. Used for regions: a line must lie entirely
 *   inside the shape.
 */
export type BandMode = 'union' | 'intersect'

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type WorldShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; bounds: Bounds }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; bounds: Bounds }
  | {
      kind: 'polygon'
      /** Flat edge list: [x0, y0, x1, y1, ...] with y0 <= y1; horizontal edges dropped. */
      edges: Float64Array
      /** Sorted, unique vertex ys. */
      ys: Float64Array
      bounds: Bounds
    }

export function rectShape(x: number, y: number, w: number, h: number): WorldShape {
  return { kind: 'rect', x, y, w, h, bounds: { minX: x, minY: y, maxX: x + w, maxY: y + h } }
}

export function ellipseShape(cx: number, cy: number, rx: number, ry: number): WorldShape {
  return {
    kind: 'ellipse',
    cx,
    cy,
    rx,
    ry,
    bounds: { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry },
  }
}

/** Builds a polygon from rings of [x, y] points (even-odd fill, so inner rings are holes). */
export function polygonShape(
  rings: readonly (readonly (readonly [number, number])[])[],
): WorldShape {
  const edges: number[] = []
  const ys = new Set<number>()
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!
      const b = ring[(i + 1) % ring.length]!
      ys.add(a[1])
      if (a[0] < bounds.minX) bounds.minX = a[0]
      if (a[0] > bounds.maxX) bounds.maxX = a[0]
      if (a[1] < bounds.minY) bounds.minY = a[1]
      if (a[1] > bounds.maxY) bounds.maxY = a[1]
      if (a[1] === b[1]) continue
      if (a[1] < b[1]) edges.push(a[0], a[1], b[0], b[1])
      else edges.push(b[0], b[1], a[0], a[1])
    }
  }
  return {
    kind: 'polygon',
    edges: Float64Array.from(edges),
    ys: Float64Array.from([...ys].sort((p, q) => p - q)),
    bounds,
  }
}

/** Polygon approximating an ellipse, for rotated ellipses. */
export function ellipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 64,
): [number, number][] {
  const pts: [number, number][] = []
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2
    pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry])
  }
  return pts
}

/**
 * Appends the intervals `shape` covers in band [top, bottom) to `out` (merged when `union`;
 * a sorted disjoint list when `intersect`).
 */
export function shapeBandIntervals(
  shape: WorldShape,
  top: number,
  bottom: number,
  mode: BandMode,
  out: Interval[],
): Interval[] {
  const b = shape.bounds
  if (mode === 'union') {
    if (bottom <= b.minY || top >= b.maxY) return out
  } else if (top < b.minY || bottom > b.maxY) {
    return out
  }
  switch (shape.kind) {
    case 'rect':
      out.push({ l: shape.x, r: shape.x + shape.w })
      return out
    case 'ellipse':
      return ellipseBand(shape.cx, shape.cy, shape.rx, shape.ry, top, bottom, mode, out)
    case 'polygon':
      return polygonBand(shape.edges, shape.ys, top, bottom, mode, out)
  }
}

function ellipseBand(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  top: number,
  bottom: number,
  mode: BandMode,
  out: Interval[],
): Interval[] {
  // union: the widest chord in the band (nearest y to the centre)
  // intersect: the narrowest chord (farthest y from the centre)
  const dy =
    mode === 'union'
      ? cy >= top && cy <= bottom
        ? 0
        : Math.min(Math.abs(top - cy), Math.abs(bottom - cy))
      : Math.max(Math.abs(top - cy), Math.abs(bottom - cy))
  if (dy >= ry) return out
  const half = rx * Math.sqrt(1 - (dy * dy) / (ry * ry))
  out.push({ l: cx - half, r: cx + half })
  return out
}

// Scratch buffers reused across calls (no per-band allocation in the hot loop).
let scratchX0 = new Float64Array(64)
let scratchX1 = new Float64Array(64)
let scratchMid = new Float64Array(64)
let scratchOrder = new Int32Array(64)

function ensureScratch(n: number): void {
  if (scratchX0.length >= n) return
  const size = Math.max(n, scratchX0.length * 2)
  scratchX0 = new Float64Array(size)
  scratchX1 = new Float64Array(size)
  scratchMid = new Float64Array(size)
  scratchOrder = new Int32Array(size)
}

/**
 * Exact band query for a polygon. Between consecutive "critical" ys (band edges and vertex ys inside
 * the band) no edge starts or ends and simple polygon edges don't cross, so the set of spans keeps
 * its topology and each span edge moves linearly. Each span's extent over the sub-band is therefore
 * fully described by its x at the sub-band's two ends.
 */
function polygonBand(
  edges: Float64Array,
  ys: Float64Array,
  top: number,
  bottom: number,
  mode: BandMode,
  out: Interval[],
): Interval[] {
  const edgeCount = edges.length / 4
  ensureScratch(edgeCount)
  let acc: Interval[] | null = null // running intersection, intersect mode
  const unionStart = out.length

  let c0 = top
  let vi = 0
  while (vi < ys.length && ys[vi]! <= top) vi++
  while (c0 < bottom) {
    const c1 = vi < ys.length && ys[vi]! < bottom ? ys[vi]! : bottom
    vi++
    if (c1 - c0 < 1e-9) {
      c0 = c1
      continue
    }
    const mid = (c0 + c1) / 2
    let n = 0
    for (let e = 0; e < edgeCount; e++) {
      const k = e * 4
      const ey0 = edges[k + 1]!
      const ey1 = edges[k + 3]!
      if (ey0 > mid || ey1 <= mid) continue
      const ex0 = edges[k]!
      const slope = (edges[k + 2]! - ex0) / (ey1 - ey0)
      scratchX0[n] = ex0 + (c0 - ey0) * slope
      scratchX1[n] = ex0 + (c1 - ey0) * slope
      scratchMid[n] = ex0 + (mid - ey0) * slope
      scratchOrder[n] = n
      n++
    }
    // insertion sort by x at mid (n is small)
    for (let i = 1; i < n; i++) {
      const v = scratchOrder[i]!
      const key = scratchMid[v]!
      let j = i - 1
      while (j >= 0 && scratchMid[scratchOrder[j]!]! > key) {
        scratchOrder[j + 1] = scratchOrder[j]!
        j--
      }
      scratchOrder[j + 1] = v
    }
    const spans: Interval[] = []
    for (let i = 0; i + 1 < n; i += 2) {
      const a = scratchOrder[i]!
      const b = scratchOrder[i + 1]!
      if (mode === 'union') {
        spans.push({
          l: Math.min(scratchX0[a]!, scratchX1[a]!),
          r: Math.max(scratchX0[b]!, scratchX1[b]!),
        })
      } else {
        const l = Math.max(scratchX0[a]!, scratchX1[a]!)
        const r = Math.min(scratchX0[b]!, scratchX1[b]!)
        if (r > l) spans.push({ l, r })
      }
    }
    if (mode === 'union') {
      for (const s of spans) out.push(s)
    } else {
      acc = acc === null ? spans : intersectSorted(acc, spans)
      if (acc.length === 0) return out
    }
    c0 = c1
  }
  if (mode === 'union') {
    const added = out.splice(unionStart)
    mergeIntervals(added)
    for (const s of added) out.push(s)
  } else if (acc !== null) {
    for (const s of acc) out.push(s)
  }
  return out
}

function intersectSorted(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const x = a[i]!
    const y = b[j]!
    const l = Math.max(x.l, y.l)
    const r = Math.min(x.r, y.r)
    if (r > l) out.push({ l, r })
    if (x.r < y.r) i++
    else j++
  }
  return out
}
