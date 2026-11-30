import { Doc, DOC_VERSION, type DocInput } from '@jitter/schema'
import { beforeAll, describe, expect, it } from 'vitest'
import { Engine } from '../engine'
import type { RenderText } from './render-list'

// Inter is installed on the test machine; Pretext measures it with the browser's own font engine.
const style = { family: ['Inter', 'sans-serif'], size: 16, lineHeight: 24 }
const WORDS =
  'the quick brown fox jumps over a lazy dog while typography engines measure every glyph with care and patience'.split(
    ' ',
  )
function words(n: number, seed = 1): string {
  let s = seed
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) % 2147483648
    out.push(WORDS[s % WORDS.length]!)
  }
  return out.join(' ')
}

const env = { width: 1000, viewportHeight: 800 }
const strip = (t: string) => t.replace(/\s+/g, '')
const storyLines = (texts: RenderText[]) => texts.filter((t) => t.storyId !== null)

function makeDoc(partial: Partial<DocInput>): Doc {
  return Doc.parse({
    version: DOC_VERSION,
    id: 'doc',
    name: 'test',
    page: { designWidth: 1000 },
    nodes: {},
    order: [],
    ...partial,
  })
}

let engine: Engine
beforeAll(async () => {
  await document.fonts.load('16px Inter', 'abc')
  engine = new Engine()
})

describe('story flow', () => {
  it('threads across columns and frames without losing text', () => {
    const text = `${words(300, 1)}\n\n${words(200, 2)}\n${words(150, 3)}`
    const doc = makeDoc({
      nodes: {
        a: { type: 'frame', id: 'a', layout: { x: 0, y: 0, w: 900, h: 200 }, columns: 3 },
        b: { type: 'frame', id: 'b', layout: { x: 0, y: 300, w: 900, h: 2000 }, columns: 2 },
      },
      order: ['a', 'b'],
      stories: { s: { id: 's', text, style, frames: ['a', 'b'], overflow: 'clip' } },
    })
    const list = engine.layout(doc, env)
    expect(list.overflow).toEqual([])
    const lines = storyLines(list.texts)
    expect(strip(lines.map((l) => l.text).join(''))).toBe(strip(text))
    // frame a gets 3 columns of 8 lines, then frame b continues
    expect(lines.filter((l) => l.nodeId === 'a')).toHaveLength(3 * Math.floor(200 / 24))
    expect(lines.some((l) => l.nodeId === 'b')).toBe(true)
    for (const l of lines) {
      const colWidth = (l.nodeId === 'a' ? 900 - 2 * 24 : 900 - 24) / (l.nodeId === 'a' ? 3 : 2)
      expect(l.width).toBeLessThanOrEqual(colWidth + 0.5)
    }
  })

  it('reports overflow when the story does not fit (clip)', () => {
    const doc = makeDoc({
      nodes: { a: { type: 'frame', id: 'a', layout: { x: 0, y: 0, w: 300, h: 48 } } },
      order: ['a'],
      stories: { s: { id: 's', text: words(200), style, frames: ['a'], overflow: 'clip' } },
    })
    const list = engine.layout(doc, env)
    expect(list.overflow).toEqual(['s'])
    expect(storyLines(list.texts)).toHaveLength(2)
  })

  it('keeps every line clear of a circular obstacle', () => {
    const cx = 450
    const cy = 300
    const r = 120
    const pad = 10
    const doc = makeDoc({
      nodes: {
        a: { type: 'frame', id: 'a', layout: { x: 0, y: 0, w: 900, h: 800 } },
        orb: {
          type: 'obstacle',
          id: 'orb',
          layout: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r },
          shape: { kind: 'ellipse' },
          wrap: { padX: pad, padY: 0 },
        },
      },
      order: ['a', 'orb'],
      stories: { s: { id: 's', text: words(600), style, frames: ['a'], overflow: 'clip' } },
    })
    const lines = storyLines(engine.layout(doc, env).texts)
    let beside = 0
    for (const l of lines) {
      // nearest point of the line's box to the centre must be outside the circle
      const nx = Math.max(l.x, Math.min(cx, l.x + l.width))
      const ny = Math.max(l.y, Math.min(cy, l.y + l.lineHeight))
      expect(Math.hypot(nx - cx, ny - cy)).toBeGreaterThanOrEqual(r - 0.01)
      if (l.y + l.lineHeight > cy - r && l.y < cy + r) beside++
    }
    // lines run on both sides of the orb
    expect(beside).toBeGreaterThan(10)
    // narrow slots beside the orb never break a word in two
    const vocab = new Set(WORDS)
    for (const l of lines) {
      if (l.width >= 900 - 1) continue
      for (const w of l.text.trim().split(/\s+/)) expect(vocab.has(w)).toBe(true)
    }
  })

  it('keeps lines inside a non-rectangular (ellipse) region', () => {
    const doc = makeDoc({
      nodes: {
        a: {
          type: 'frame',
          id: 'a',
          layout: { x: 100, y: 100, w: 600, h: 400 },
          shape: { kind: 'ellipse' },
        },
      },
      order: ['a'],
      stories: { s: { id: 's', text: words(400), style, frames: ['a'], overflow: 'clip' } },
    })
    const lines = storyLines(engine.layout(doc, env).texts)
    expect(lines.length).toBeGreaterThan(5)
    const inside = (x: number, y: number) =>
      ((x - 400) / 300) ** 2 + ((y - 300) / 200) ** 2 <= 1 + 1e-6
    for (const l of lines) {
      for (const y of [l.y, l.y + l.lineHeight]) {
        expect(inside(l.x, y)).toBe(true)
        expect(inside(l.x + l.width, y)).toBe(true)
      }
    }
  })

  it('grows a multi-column frame to balanced columns in content mode', () => {
    const doc = makeDoc({
      nodes: { a: { type: 'frame', id: 'a', layout: { x: 0, y: 100, w: 900, h: 50 }, columns: 3 } },
      order: ['a'],
      stories: { s: { id: 's', text: words(900), style, frames: ['a'] } },
    })
    const list = engine.layout(doc, env)
    expect(list.overflow).toEqual([])
    const lines = storyLines(list.texts)
    const perColumn = [0, 0, 0]
    for (const l of lines) perColumn[Math.min(2, Math.floor(l.x / 300))]!++
    expect(Math.max(...perColumn) - Math.min(...perColumn)).toBeLessThanOrEqual(2)
    const frame = list.boxes.find((b) => b.nodeId === 'a')!
    expect(frame.box.h).toBe(Math.max(...perColumn) * 24)
    expect(list.height).toBe(100 + frame.box.h + 48)
    // warm start: a second layout re-checks the answer in two passes
    expect(engine.layout(doc, env).stats.flowPasses).toBe(2)
  })

  it('applies slots, case and per-breakpoint overrides', () => {
    const doc = makeDoc({
      breakpoints: [{ id: 'phone', name: 'Phone', maxWidth: 600 }],
      nodes: {
        a: {
          type: 'frame',
          id: 'a',
          layout: { x: 20, y: 0, w: 960, h: 100, constraintX: 'stretch' },
          columns: 3,
          overrides: { phone: { columns: 1 } },
        },
      },
      order: ['a'],
      stories: {
        s: {
          id: 's',
          text: 'placeholder',
          slot: 'body',
          style: { ...style, case: 'upper' },
          frames: ['a'],
        },
      },
    })
    const list = engine.layout(doc, {
      width: 500,
      viewportHeight: 800,
      slots: { body: words(120) },
    })
    expect(list.breakpoints).toEqual(['phone'])
    const lines = storyLines(list.texts)
    expect(lines.every((l) => l.x === 20)).toBe(true)
    expect(lines.every((l) => l.width <= 460 + 0.5)).toBe(true)
    expect(strip(lines.map((l) => l.text).join(''))).toBe(strip(words(120).toUpperCase()))
  })
})

describe('fitText', () => {
  it('finds the largest size that fits without breaking words', () => {
    const doc = makeDoc({
      nodes: {
        h: {
          type: 'fitText',
          id: 'h',
          layout: { x: 0, y: 0, w: 600, h: 200 },
          text: 'THE FUTURE OF TEXT LAYOUT',
          style: { ...style, weight: 700 },
          minSize: 12,
          maxSize: 200,
        },
      },
      order: ['h'],
    })
    const lines = engine.layout(doc, env).texts
    expect(lines.length).toBeGreaterThan(0)
    const lh = lines[0]!.lineHeight
    expect(lines.length * lh).toBeLessThanOrEqual(200)
    for (const l of lines) expect(l.width).toBeLessThanOrEqual(600)
    const size = Number(/(\d+)px/.exec(lines[0]!.font)![1])
    expect(size).toBeGreaterThan(40)
    expect(size).toBeLessThan(200)
    // one size up no longer fits
    const bigger = engine.layout(
      makeDoc({
        ...doc,
        nodes: { h: { ...doc.nodes.h!, minSize: size + 1, maxSize: size + 1 } as never },
      }),
      env,
    ).texts
    const lh2 = bigger[0]!.lineHeight
    expect(
      bigger.length * lh2 > 200 ||
        bigger.some((l) => l.width > 600) ||
        bigger.length > lines.length,
    ).toBe(true)
  })

  it('wraps body text around a fitted headline when wrap is set', () => {
    const doc = makeDoc({
      nodes: {
        h: {
          type: 'fitText',
          id: 'h',
          layout: { x: 0, y: 0, w: 300, h: 150 },
          text: 'Wrap Me',
          style,
          maxSize: 60,
          wrap: { padX: 20, padY: 0 },
        },
        a: { type: 'frame', id: 'a', layout: { x: 0, y: 0, w: 900, h: 400 } },
      },
      order: ['h', 'a'],
      stories: { s: { id: 's', text: words(300), style, frames: ['a'], overflow: 'clip' } },
    })
    const list = engine.layout(doc, env)
    const head = list.texts.filter((t) => t.nodeId === 'h')
    const headRight = Math.max(...head.map((t) => t.x + t.width))
    const headBottom = head.length * head[0]!.lineHeight
    for (const l of storyLines(list.texts)) {
      if (l.y < headBottom) expect(l.x).toBeGreaterThanOrEqual(headRight + 20 - 0.01)
    }
  })
})
