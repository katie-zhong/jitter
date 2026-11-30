import { Doc, DOC_VERSION, type DocInput, type Point } from '@jitter/schema'
import { beforeAll, describe, expect, it } from 'vitest'
import { Engine } from '../engine'
import { alphaHull } from '../image/hull'

const style = { family: ['Inter', 'sans-serif'], size: 16, lineHeight: 24 }
const text = 'measure once and lay out often while the shapes move through the column '.repeat(40)
const env = { width: 1000, viewportHeight: 800 }

function canvasWith(
  draw: (ctx: CanvasRenderingContext2D) => void,
  w = 200,
  h = 200,
): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
  draw(c.getContext('2d')!)
  return c
}

beforeAll(async () => {
  await document.fonts.load('16px Inter', 'abc')
})

describe('alphaHull', () => {
  it('traces a transparent PNG-like silhouette (a disc)', () => {
    const disc = canvasWith((ctx) => {
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.arc(100, 100, 100, 0, Math.PI * 2)
      ctx.fill()
    })
    const hull = alphaHull(disc, 200, 200, { smooth: 0 })!
    expect(hull).not.toBeNull()
    // widest near the middle row, narrow near the top
    const mid = hull.filter(([, y]) => Math.abs(y - 0.5) < 0.02)
    expect(Math.min(...mid.map(([x]) => x))).toBeLessThan(0.03)
    expect(Math.max(...mid.map(([x]) => x))).toBeGreaterThan(0.97)
    const nearTop = hull.filter(([, y]) => y > 0.04 && y < 0.08)
    expect(
      Math.max(...nearTop.map(([x]) => x)) - Math.min(...nearTop.map(([x]) => x)),
    ).toBeLessThan(0.6)
  })

  it('returns null for an opaque image', () => {
    const photo = canvasWith((ctx) => {
      ctx.fillStyle = '#3a6'
      ctx.fillRect(0, 0, 200, 200)
    })
    expect(alphaHull(photo, 200, 200)).toBeNull()
  })
})

describe('image wrapping', () => {
  // A diamond silhouette filling a square image.
  const diamond: Point[] = [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5],
  ]
  const make = (wrapShape: 'box' | 'alpha'): Doc => {
    const input: DocInput = {
      version: DOC_VERSION,
      id: 'd',
      name: 'd',
      page: { designWidth: 1000 },
      assets: {
        a: {
          id: 'a',
          name: 'd.png',
          mime: 'image/png',
          width: 400,
          height: 400,
          src: 'data:image/png;base64,AA',
        },
      },
      nodes: {
        f: { type: 'frame', id: 'f', layout: { x: 0, y: 0, w: 900, h: 700 } },
        img: {
          type: 'image',
          id: 'img',
          // 300x300 box: contain draws the square image over the whole box
          layout: { x: 300, y: 100, w: 300, h: 300 },
          asset: 'a',
          wrapShape,
          hull: diamond,
          wrap: { padX: 0, padY: 0 },
        },
      },
      order: ['f', 'img'],
      stories: { s: { id: 's', text, style, frames: ['f'], overflow: 'clip' } },
    }
    return Doc.parse(input)
  }

  it('paints the image and keeps text out of its box (box wrap)', () => {
    const list = new Engine().layout(make('box'), env)
    expect(list.images).toEqual([
      expect.objectContaining({ nodeId: 'img', src: 'data:image/png;base64,AA', fit: 'contain' }),
    ])
    for (const l of list.texts) {
      const overlapsY = l.y + l.lineHeight > 100 && l.y < 400
      const overlapsX = l.x < 600 && l.x + l.width > 300
      expect(overlapsY && overlapsX).toBe(false)
    }
  })

  it('lets text into the transparent corners with an alpha outline, never into the shape', () => {
    const list = new Engine().layout(make('alpha'), env)
    let intoCorners = 0
    for (const l of list.texts) {
      if (!(l.y + l.lineHeight > 100 && l.y < 400)) continue
      // diamond half-width at the band edge nearest the centre (y=250)
      const dy = Math.min(Math.abs(l.y - 250), Math.abs(l.y + l.lineHeight - 250))
      const nearestCentre = l.y <= 250 && l.y + l.lineHeight >= 250 ? 0 : dy
      const half = Math.max(0, 150 - nearestCentre)
      const shapeL = 450 - half
      const shapeR = 450 + half
      expect(l.x + l.width <= shapeL + 0.01 || l.x >= shapeR - 0.01).toBe(true)
      if ((l.x < 600 && l.x + l.width > 300) || (l.x > 300 && l.x < 600)) intoCorners++
    }
    expect(intoCorners).toBeGreaterThan(0)
  })
})
