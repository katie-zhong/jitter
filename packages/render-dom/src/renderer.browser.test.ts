import { Engine, type RenderList } from '@jitter/engine'
import { Doc, DOC_VERSION } from '@jitter/schema'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { DomRenderer } from './renderer'

const text =
  'Pretext measures text without touching the DOM, so a layout can be recomputed every frame. '.repeat(
    30,
  )

function doc(orbX: number): Doc {
  return Doc.parse({
    version: DOC_VERSION,
    id: 'd',
    name: 'd',
    page: { designWidth: 800 },
    nodes: {
      a: { type: 'frame', id: 'a', layout: { x: 0, y: 0, w: 800, h: 600 }, columns: 2 },
      orb: {
        type: 'obstacle',
        id: 'orb',
        layout: { x: orbX, y: 100, w: 120, h: 120 },
        shape: { kind: 'ellipse' },
        fill: '#e4572e',
      },
    },
    order: ['a', 'orb'],
    stories: {
      s: {
        id: 's',
        text,
        style: { family: ['Inter', 'sans-serif'], size: 16, lineHeight: 24 },
        frames: ['a'],
      },
    },
  })
}

let host: HTMLDivElement
let engine: Engine
beforeAll(async () => {
  await document.fonts.load('16px Inter', 'abc')
  engine = new Engine()
})
afterEach(() => host?.remove())

function mount(): DomRenderer {
  host = document.createElement('div')
  host.style.width = '800px'
  document.body.append(host)
  return new DomRenderer(host)
}

const layout = (x: number): RenderList => engine.layout(doc(x), { width: 800, viewportHeight: 600 })

describe('DomRenderer', () => {
  it('paints one node per line with the engine geometry and sizes the page', () => {
    const r = mount()
    const list = layout(100)
    const stats = r.render(list)
    const nodes = host.querySelectorAll<HTMLDivElement>('[data-jitter=text] > div')
    expect(nodes).toHaveLength(list.texts.length)
    expect(stats.created).toBe(list.texts.length)
    expect(nodes[0]!.textContent).toBe(list.texts[0]!.text)
    expect(nodes[3]!.style.transform).toBe(
      `translate(${list.texts[3]!.x}px, ${list.texts[3]!.y}px)`,
    )
    expect(host.querySelector<HTMLElement>('[data-jitter=page]')!.style.height).toBe(
      `${list.height}px`,
    )
    expect(host.querySelectorAll('path')).toHaveLength(1)
  })

  it('is a no-op when nothing changed, and writes text only for genuinely new lines', () => {
    const r = mount()
    r.render(layout(100))
    const again = r.render(layout(100))
    expect(again).toMatchObject({ textWrites: 0, styleWrites: 0, created: 0, removed: 0 })

    const before = layout(100)
    const after = layout(160)
    const old = new Map<string, number>()
    for (const t of before.texts) old.set(t.text, (old.get(t.text) ?? 0) + 1)
    let genuinelyNew = 0
    for (const t of after.texts) {
      const n = old.get(t.text) ?? 0
      if (n > 0) old.set(t.text, n - 1)
      else genuinelyNew++
    }
    const stats = r.render(after)
    expect(genuinelyNew).toBeGreaterThan(0)
    expect(stats.textWrites).toBe(genuinelyNew)
    // every painted node shows its line's text at its line's position
    const nodes = [...host.querySelectorAll<HTMLDivElement>('[data-jitter=text] > div')]
    // CSSOM serializes fractional px with limited precision, so compare parsed positions.
    const painted = nodes.map((n) => {
      const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(n.style.transform)!
      return { x: Number(m[1]), y: Number(m[2]), text: n.textContent }
    })
    const missing = after.texts.filter(
      (t) =>
        !painted.some(
          (p) => p.text === t.text && Math.abs(p.x - t.x) < 0.01 && Math.abs(p.y - t.y) < 0.01,
        ),
    )
    expect(missing).toEqual([])
  })

  it('settle() restores reading order after reuse reorders nodes', () => {
    const r = mount()
    r.render(layout(100))
    let list = layout(100)
    for (let x = 110; x <= 400; x += 30) {
      list = layout(x)
      r.render(list)
    }
    r.settle()
    expect(r.isSettled).toBe(true)
    const nodes = [...host.querySelectorAll<HTMLDivElement>('[data-jitter=text] > div')]
    expect(nodes.map((n) => n.textContent)).toEqual(list.texts.map((t) => t.text))
    // a settled renderer re-rendering the same list stays settled and untouched
    expect(r.render(list)).toMatchObject({ textWrites: 0, styleWrites: 0 })
    expect(r.isSettled).toBe(true)
  })

  it('paints images keyed by node, without reloading moved ones', () => {
    const r = mount()
    const base = layout(100)
    const img = {
      nodeId: 'pic',
      src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
      alt: 'a dot',
      box: { x: 10, y: 20, w: 100, h: 50, rotation: 0 },
      fit: 'contain' as const,
      opacity: 1,
    }
    r.render({ ...base, images: [img] })
    const el = host.querySelector<HTMLImageElement>('[data-jitter=images] img')!
    expect(el.alt).toBe('a dot')
    expect(el.style.transform).toBe('translate(10px, 20px)')
    expect(el.style.objectFit).toBe('contain')

    const srcSets: string[] = []
    const observer = new MutationObserver((m) =>
      m.forEach((x) => x.attributeName === 'src' && srcSets.push('src')),
    )
    observer.observe(el, { attributes: true })
    r.render({ ...base, images: [{ ...img, box: { ...img.box, x: 40, rotation: 15 } }] })
    observer.takeRecords().forEach((x) => x.attributeName === 'src' && srcSets.push('src'))
    expect(srcSets).toEqual([])
    expect(host.querySelector('[data-jitter=images] img')).toBe(el)
    expect(el.style.transform).toBe('translate(40px, 20px) rotate(15deg)')

    r.render({ ...base, images: [] })
    expect(host.querySelector('[data-jitter=images] img')).toBeNull()
  })

  it('is not broken by host page CSS resets', () => {
    const style = document.createElement('style')
    style.textContent =
      'img { max-width: 100%; height: auto; margin: 20px; } div { line-height: 3; }'
    document.head.append(style)
    try {
      const r = mount()
      const base = layout(100)
      r.render({
        ...base,
        images: [
          {
            nodeId: 'pic',
            src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
            alt: '',
            box: { x: 10, y: 20, w: 100, h: 50, rotation: 0 },
            fit: 'contain',
            opacity: 1,
          },
        ],
      })
      const rect = host.querySelector('[data-jitter=images] img')!.getBoundingClientRect()
      expect([rect.width, rect.height]).toEqual([100, 50])
      const line = host.querySelector<HTMLElement>('[data-jitter=text] > div')!
      expect(line.getBoundingClientRect().height).toBe(base.texts[0]!.lineHeight)
    } finally {
      style.remove()
    }
  })

  it('applies the poster scale', () => {
    const r = mount()
    const list = { ...layout(100), scale: 0.5 }
    r.render(list)
    expect(r.pageElement.style.transform).toBe('scale(0.5)')
    expect(host.querySelector<HTMLElement>('[data-jitter=page]')!.style.height).toBe(
      `${list.height / 2}px`,
    )
  })
})
