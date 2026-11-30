import { describe, expect, it } from 'vitest'
import { carveSlots, intersectIntervals, mergeIntervals, type Interval } from './intervals'
import {
  ellipseShape,
  polygonShape,
  rectShape,
  shapeBandIntervals,
  type WorldShape,
} from './shapes'

const band = (
  shape: WorldShape,
  top: number,
  bottom: number,
  mode: 'union' | 'intersect',
): Interval[] => shapeBandIntervals(shape, top, bottom, mode, [])

const close = (actual: Interval[], expected: [number, number][]): void => {
  expect(actual.length).toBe(expected.length)
  actual.forEach((iv, i) => {
    expect(iv.l).toBeCloseTo(expected[i]![0], 6)
    expect(iv.r).toBeCloseTo(expected[i]![1], 6)
  })
}

describe('intervals', () => {
  it('merges overlapping and touching intervals', () => {
    expect(
      mergeIntervals([
        { l: 5, r: 8 },
        { l: 0, r: 2 },
        { l: 2, r: 3 },
        { l: 7, r: 10 },
      ]),
    ).toEqual([
      { l: 0, r: 3 },
      { l: 5, r: 10 },
    ])
  })

  it('intersects sorted lists', () => {
    expect(
      intersectIntervals(
        [
          { l: 0, r: 10 },
          { l: 20, r: 30 },
        ],
        [{ l: 5, r: 25 }],
      ),
    ).toEqual([
      { l: 5, r: 10 },
      { l: 20, r: 25 },
    ])
  })

  it('carves slots around blocked intervals and drops narrow ones', () => {
    const base = [{ l: 0, r: 100 }]
    expect(carveSlots(base, [{ l: 40, r: 60 }], 10)).toEqual([
      { l: 0, r: 40 },
      { l: 60, r: 100 },
    ])
    expect(carveSlots(base, [{ l: 5, r: 60 }], 10)).toEqual([{ l: 60, r: 100 }])
    expect(carveSlots(base, [{ l: -10, r: 200 }], 10)).toEqual([])
    expect(
      carveSlots(
        [
          { l: 0, r: 50 },
          { l: 60, r: 100 },
        ],
        [{ l: 40, r: 70 }],
        1,
      ),
    ).toEqual([
      { l: 0, r: 40 },
      { l: 70, r: 100 },
    ])
  })
})

describe('rect and ellipse bands', () => {
  it('rect union touches, intersect needs full containment', () => {
    const r = rectShape(10, 10, 50, 50)
    close(band(r, 0, 20, 'union'), [[10, 60]])
    close(band(r, 0, 20, 'intersect'), [])
    close(band(r, 20, 40, 'intersect'), [[10, 60]])
    close(band(r, 60, 70, 'union'), [])
  })

  it('ellipse union uses the widest chord, intersect the narrowest', () => {
    const c = ellipseShape(100, 100, 50, 50)
    close(band(c, 90, 110, 'union'), [[50, 150]])
    const half = 50 * Math.sqrt(1 - (10 * 10) / (50 * 50))
    close(band(c, 90, 110, 'intersect'), [[100 - half, 100 + half]])
    // nearest y is 140 (dy 40): half-chord 50 * sqrt(1 - 0.64) = 30
    close(band(c, 140, 160, 'union'), [[70, 130]])
    close(band(c, 140, 160, 'intersect'), [])
  })
})

describe('polygon bands (exact multi-interval scanlines)', () => {
  // A "U": two arms 0-20 and 80-100, joined at the bottom (y 80-100).
  const u = polygonShape([
    [
      [0, 0],
      [20, 0],
      [20, 80],
      [80, 80],
      [80, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ],
  ])

  it('keeps the gap of a concave polygon (union mode)', () => {
    close(band(u, 10, 30, 'union'), [
      [0, 20],
      [80, 100],
    ])
    // band reaching the base covers everything
    close(band(u, 70, 90, 'union'), [[0, 100]])
  })

  it('matches the rect for an axis-aligned square', () => {
    const sq = polygonShape([
      [
        [10, 10],
        [60, 10],
        [60, 60],
        [10, 60],
      ],
    ])
    close(band(sq, 0, 20, 'union'), [[10, 60]])
    close(band(sq, 20, 40, 'intersect'), [[10, 60]])
    close(band(sq, 0, 20, 'intersect'), [])
  })

  it('treats inner rings as holes', () => {
    const ring = polygonShape([
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      [
        [40, 40],
        [60, 40],
        [60, 60],
        [40, 60],
      ],
    ])
    close(band(ring, 45, 55, 'intersect'), [
      [0, 40],
      [60, 100],
    ])
    close(band(ring, 30, 50, 'intersect'), [
      [0, 40],
      [60, 100],
    ])
    close(band(ring, 10, 20, 'intersect'), [[0, 100]])
  })

  it('takes the extremes of slanted edges over the band', () => {
    // triangle apex at top (50,0), base y=100 from 0..100
    const tri = polygonShape([
      [
        [50, 0],
        [100, 100],
        [0, 100],
      ],
    ])
    // at y=40 half-width 20, at y=60 half-width 30
    close(band(tri, 40, 60, 'union'), [[20, 80]])
    close(band(tri, 40, 60, 'intersect'), [[30, 70]])
  })

  it('handles a vertex inside the band (diamond)', () => {
    const d = polygonShape([
      [
        [50, 0],
        [100, 50],
        [50, 100],
        [0, 50],
      ],
    ])
    close(band(d, 40, 60, 'union'), [[0, 100]])
    close(band(d, 40, 60, 'intersect'), [[10, 90]])
  })
})
