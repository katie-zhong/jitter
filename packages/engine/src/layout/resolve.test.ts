import { Doc, DOC_VERSION, NodeLayout, type DocInput } from '@jitter/schema'
import { describe, expect, it } from 'vitest'
import { activeBreakpoints, boxToLayout, resolveBox, resolveLength, resolveScene } from './resolve'

const W0 = 1000
const vh = 800
const layout = (input: Partial<NodeLayout>) =>
  NodeLayout.parse({ x: 100, y: 50, w: 200, h: 80, ...input })

describe('resolveLength', () => {
  const ctx = { pageWidth: 1200, viewportHeight: 900 }
  it('resolves px, cqw, vh and clamp', () => {
    expect(resolveLength(10, ctx)).toBe(10)
    expect(resolveLength({ value: 10, unit: 'px' }, ctx)).toBe(10)
    expect(resolveLength({ value: 10, unit: 'cqw' }, ctx)).toBe(120)
    expect(resolveLength({ value: 10, unit: 'vh' }, ctx)).toBe(90)
    expect(resolveLength({ clamp: [16, { value: 5, unit: 'cqw' }, 48] }, ctx)).toBe(48)
    expect(
      resolveLength({ clamp: [16, { value: 5, unit: 'cqw' }, 48] }, { ...ctx, pageWidth: 200 }),
    ).toBe(16)
    expect(
      resolveLength({ clamp: [16, { value: 5, unit: 'cqw' }, 48] }, { ...ctx, pageWidth: 600 }),
    ).toBe(30)
  })
})

describe('resolveBox constraints', () => {
  const at = (constraintX: NodeLayout['constraintX'], width: number) =>
    resolveBox(layout({ constraintX }), width, W0, vh)

  it('keeps everything at the design width', () => {
    for (const c of ['left', 'right', 'center', 'stretch', 'scale'] as const) {
      expect(at(c, W0)).toMatchObject({ x: 100, w: 200 })
    }
  })

  it('applies each constraint at a narrower width', () => {
    expect(at('left', 600)).toMatchObject({ x: 100, w: 200 })
    // right margin 700 kept
    expect(at('right', 900)).toMatchObject({ x: 0, w: 200 })
    // centre offset: box centre 200 is 300 left of page centre 500, so at 600 the centre is 0
    expect(at('center', 600)).toMatchObject({ x: -100, w: 200 })
    // margins 100 left, 700 right kept
    expect(at('stretch', 1200)).toMatchObject({ x: 100, w: 400 })
    expect(at('scale', 500)).toMatchObject({ x: 50, w: 100 })
  })

  it('scales y and height with constraintY scale', () => {
    expect(resolveBox(layout({ constraintY: 'scale' }), 500, W0, vh)).toMatchObject({
      y: 25,
      h: 40,
    })
    expect(resolveBox(layout({}), 500, W0, vh)).toMatchObject({ y: 50, h: 80 })
  })

  it('lets fluid units scale before the constraint applies', () => {
    const box = resolveBox(
      layout({ x: { value: 10, unit: 'cqw' }, w: { value: 50, unit: 'cqw' } }),
      500,
      W0,
      vh,
    )
    expect(box).toMatchObject({ x: 50, w: 250 })
  })
})

describe('breakpoint cascade', () => {
  const bps = [
    { id: 'phone', name: 'Phone', maxWidth: 600 },
    { id: 'tablet', name: 'Tablet', maxWidth: 900 },
  ]
  it('selects matching breakpoints widest first', () => {
    expect(activeBreakpoints(bps, 1000).map((b) => b.id)).toEqual([])
    expect(activeBreakpoints(bps, 800).map((b) => b.id)).toEqual(['tablet'])
    expect(activeBreakpoints(bps, 500).map((b) => b.id)).toEqual(['tablet', 'phone'])
  })

  const input: DocInput = {
    version: DOC_VERSION,
    id: 'd',
    name: 'd',
    page: { designWidth: W0 },
    breakpoints: bps,
    nodes: {
      f: {
        type: 'frame',
        id: 'f',
        layout: { x: 0, y: 0, w: 1000, h: 500 },
        columns: 3,
        overrides: {
          tablet: { columns: 2, layout: { y: 100 } },
          phone: { columns: 1 },
        },
      },
      o: {
        type: 'obstacle',
        id: 'o',
        layout: { x: 0, y: 0, w: 10, h: 10 },
        shape: { kind: 'rect' },
        overrides: { phone: { hidden: true } },
      },
    },
    order: ['f', 'o'],
  }
  const doc = Doc.parse(input)
  const frame = (width: number) => {
    const n = resolveScene(doc, { width, viewportHeight: vh }).byId.get('f')
    return n?.node.type === 'frame' ? { columns: n.node.columns, y: n.box.y } : null
  }

  it('narrower breakpoints win and layout merges field by field', () => {
    expect(frame(1000)).toEqual({ columns: 3, y: 0 })
    expect(frame(800)).toEqual({ columns: 2, y: 100 })
    expect(frame(500)).toEqual({ columns: 1, y: 100 })
  })

  it('a sparse layout override keeps the base constraints', () => {
    const scaled = Doc.parse({
      ...input,
      nodes: {
        ...input.nodes,
        o: {
          type: 'obstacle',
          id: 'o',
          layout: { x: 300, y: 0, w: 100, h: 100, constraintX: 'scale' },
          shape: { kind: 'ellipse' },
          overrides: { phone: { layout: { w: 120 } } },
        },
      },
    })
    const box = resolveScene(scaled, { width: 500, viewportHeight: vh }).byId.get('o')!.box
    // scale constraint still applies: x 300 * 0.5, w 120 * 0.5
    expect(box).toMatchObject({ x: 150, w: 60 })
  })

  it('hides nodes per breakpoint', () => {
    expect(resolveScene(doc, { width: 800, viewportHeight: vh }).byId.has('o')).toBe(true)
    expect(resolveScene(doc, { width: 500, viewportHeight: vh }).byId.has('o')).toBe(false)
  })

  it('scale-to-fit lays out at the design width with no overrides', () => {
    const posterDoc = { ...doc, page: { ...doc.page, scaleToFit: true } }
    const scene = resolveScene(posterDoc, { width: 500, viewportHeight: vh })
    expect(scene.width).toBe(W0)
    expect(scene.scale).toBe(0.5)
    expect(scene.byId.has('o')).toBe(true)
  })
})

describe('boxToLayout', () => {
  it('is the exact inverse of resolveBox for every constraint and width', () => {
    const box = { x: 137, y: 420, w: 260, h: 180 }
    for (const constraintX of ['left', 'right', 'center', 'stretch', 'scale'] as const) {
      for (const constraintY of ['top', 'scale'] as const) {
        for (const width of [390, 800, 1000, 1440]) {
          const back = boxToLayout(box, { constraintX, constraintY }, width, W0)
          const resolved = resolveBox(layout({ ...back, constraintX, constraintY }), width, W0, vh)
          expect(resolved.x).toBeCloseTo(box.x, 9)
          expect(resolved.y).toBeCloseTo(box.y, 9)
          expect(resolved.w).toBeCloseTo(box.w, 9)
          expect(resolved.h).toBeCloseTo(box.h, 9)
        }
      }
    }
  })
})
