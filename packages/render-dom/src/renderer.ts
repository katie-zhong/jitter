import type { RenderList, RenderShape, RenderText } from '@jitter/engine'

export interface CommitStats {
  /** Line nodes whose text was rewritten. */
  textWrites: number
  /** Line nodes whose position or style changed. */
  styleWrites: number
  created: number
  removed: number
  /** JS time spent in render(), ms (browser style/layout/paint happen after). */
  ms: number
}

const SVG_NS = 'http://www.w3.org/2000/svg'

const lineKey = (text: string, font: string): string => `${font}\u0000${text}`

interface LineState {
  el: HTMLDivElement
  /** The line's single Text node; updating its `data` is cheaper than replacing children. */
  node: Text
  text: string
  x: number
  y: number
  font: string
  letterSpacing: number
  lineHeight: number
  color: string
}

interface ShapeState {
  el: SVGPathElement
  d: string
  fill: string
}

/**
 * Projects a RenderList into the DOM: one absolutely positioned node per line, reused across frames.
 * Only what changed is written. A line whose text is unchanged keeps its node even when it moved
 * (only its transform changes), so new text is shaped only for lines that are genuinely new; that is
 * the dominant cost of a frame. Call `settle()` when motion stops to restore reading order.
 */
export class DomRenderer {
  private readonly sizer: HTMLDivElement
  private readonly stage: HTMLDivElement
  private readonly svg: SVGSVGElement
  private readonly textLayer: HTMLDivElement
  private lines: LineState[] = []
  /** Time DOM order last matched reading order, or null while it may differ. */
  private orderedSince: number | null = 0
  private readonly shapes: ShapeState[] = []
  private size = { width: -1, height: -1, scale: -1, background: '' }

  constructor(private readonly host: HTMLElement) {
    const doc = host.ownerDocument
    this.sizer = doc.createElement('div')
    this.sizer.dataset.jitter = 'page'
    Object.assign(this.sizer.style, { position: 'relative', width: '100%', overflow: 'hidden' })

    this.stage = doc.createElement('div')
    Object.assign(this.stage.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      transformOrigin: '0 0',
      contain: 'strict',
    })

    this.svg = doc.createElementNS(SVG_NS, 'svg')
    this.svg.setAttribute('aria-hidden', 'true')
    Object.assign(this.svg.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      overflow: 'visible',
    })

    this.textLayer = doc.createElement('div')
    this.textLayer.dataset.jitter = 'text'
    Object.assign(this.textLayer.style, { position: 'absolute', left: '0', top: '0' })

    this.stage.append(this.svg, this.textLayer)
    this.sizer.append(this.stage)
    host.append(this.sizer)
  }

  /** The element scaled to page coordinates (for mapping pointer events back to the page). */
  get pageElement(): HTMLElement {
    return this.stage
  }

  render(list: RenderList): CommitStats {
    const t0 = performance.now()
    const stats: CommitStats = { textWrites: 0, styleWrites: 0, created: 0, removed: 0, ms: 0 }
    this.renderFrame(list)
    this.renderShapes(list.shapes, stats)
    this.renderTexts(list.texts, stats)
    stats.ms = performance.now() - t0
    return stats
  }

  destroy(): void {
    this.sizer.remove()
    this.lines.length = 0
    this.shapes.length = 0
  }

  private renderFrame(list: RenderList): void {
    const s = this.size
    if (
      s.width === list.width &&
      s.height === list.height &&
      s.scale === list.scale &&
      s.background === list.background
    ) {
      return
    }
    this.size = {
      width: list.width,
      height: list.height,
      scale: list.scale,
      background: list.background,
    }
    this.sizer.style.height = `${list.height * list.scale}px`
    Object.assign(this.stage.style, {
      width: `${list.width}px`,
      height: `${list.height}px`,
      background: list.background,
      transform: list.scale === 1 ? '' : `scale(${list.scale})`,
    })
    this.svg.setAttribute('width', String(list.width))
    this.svg.setAttribute('height', String(list.height))
  }

  private renderTexts(texts: readonly RenderText[], stats: CommitStats): void {
    const prev = this.lines
    const next: (LineState | undefined)[] = new Array(texts.length)

    // 1. Keep a node where it is when its line is unchanged at the same index (the common case).
    const free = new Map<string, LineState[]>()
    const used = new Set<LineState>()
    for (let i = 0; i < texts.length; i++) {
      const old = prev[i]
      const t = texts[i]!
      if (old !== undefined && old.text === t.text && old.font === t.font) {
        next[i] = old
        used.add(old)
      }
    }
    // 2. Pool the rest by (text, font). Lines that only shifted in the list (a band split around an
    //    obstacle changes how many lines come before them) find their old node and just move.
    for (const old of prev) {
      if (used.has(old)) continue
      const key = lineKey(old.text, old.font)
      const bucket = free.get(key)
      if (bucket === undefined) free.set(key, [old])
      else bucket.push(old)
    }
    const unmatched: number[] = []
    for (let i = 0; i < texts.length; i++) {
      if (next[i] !== undefined) continue
      const t = texts[i]!
      const bucket = free.get(lineKey(t.text, t.font))
      const reuse = bucket?.pop()
      if (reuse !== undefined) {
        next[i] = reuse
        used.add(reuse)
        if (this.orderedSince !== null && reuse !== prev[i]) this.orderedSince = null
      } else {
        unmatched.push(i)
      }
    }
    // 3. Genuinely new lines recycle leftover nodes (one text write each), or create nodes.
    const leftovers: LineState[] = []
    for (const old of prev) if (!used.has(old)) leftovers.push(old)
    for (const i of unmatched) {
      const t = texts[i]!
      let state = leftovers.pop()
      if (state === undefined) {
        state = this.createLine()
        stats.created++
      }
      if (state !== prev[i]) this.orderedSince = null
      state.node.data = t.text
      state.text = t.text
      stats.textWrites++
      next[i] = state
    }
    for (const old of leftovers) {
      old.el.remove()
      stats.removed++
    }

    // 4. Positions and styles.
    for (let i = 0; i < texts.length; i++) {
      if (this.writeStyle(next[i]!, texts[i]!)) stats.styleWrites++
    }
    this.lines = next as LineState[]
  }

  /**
   * Puts line nodes back in reading order. Reuse during motion can leave DOM order differing from
   * reading order, which matters for selection, copy and screen readers once things stop moving.
   * Hosts call this when motion settles (the playground does it on idle); it is a no-op when the
   * order is already right.
   */
  settle(): void {
    if (this.orderedSince !== null) return
    let cursor = this.textLayer.firstChild
    for (const line of this.lines) {
      if (cursor === line.el) {
        cursor = cursor.nextSibling
      } else {
        this.textLayer.insertBefore(line.el, cursor)
      }
    }
    this.orderedSince = performance.now()
  }

  /** Whether DOM order equals reading order. */
  get isSettled(): boolean {
    return this.orderedSince !== null
  }

  private createLine(): LineState {
    const el = this.host.ownerDocument.createElement('div')
    el.style.position = 'absolute'
    el.style.left = '0'
    el.style.top = '0'
    el.style.whiteSpace = 'pre'
    // Each line is laid out on its own: a rewrite never invalidates its siblings' layout.
    el.style.contain = 'layout style'
    const node = this.host.ownerDocument.createTextNode('')
    el.append(node)
    this.textLayer.append(el)
    return {
      el,
      node,
      text: '',
      x: NaN,
      y: NaN,
      font: '',
      letterSpacing: NaN,
      lineHeight: NaN,
      color: '',
    }
  }

  private writeStyle(state: LineState, t: RenderText): boolean {
    const el = state.el
    let styled = false
    if (state.x !== t.x || state.y !== t.y) {
      el.style.transform = `translate(${t.x}px, ${t.y}px)`
      state.x = t.x
      state.y = t.y
      styled = true
    }
    if (state.font !== t.font || state.lineHeight !== t.lineHeight) {
      // `font` shorthand resets line-height, so it is written right after.
      el.style.font = t.font
      el.style.lineHeight = `${t.lineHeight}px`
      state.font = t.font
      state.lineHeight = t.lineHeight
      styled = true
    }
    if (state.letterSpacing !== t.letterSpacing) {
      el.style.letterSpacing = t.letterSpacing === 0 ? '' : `${t.letterSpacing}px`
      state.letterSpacing = t.letterSpacing
      styled = true
    }
    if (state.color !== t.color) {
      el.style.color = t.color
      state.color = t.color
      styled = true
    }
    return styled
  }

  private renderShapes(shapes: readonly RenderShape[], _stats: CommitStats): void {
    const pool = this.shapes
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i]!
      let state = pool[i]
      if (state === undefined) {
        const el = this.host.ownerDocument.createElementNS(SVG_NS, 'path')
        el.setAttribute('fill-rule', 'evenodd')
        this.svg.append(el)
        state = { el, d: '', fill: '' }
        pool.push(state)
      }
      const d = shapePath(s)
      if (state.d !== d) {
        state.el.setAttribute('d', d)
        state.d = d
      }
      if (state.fill !== s.fill) {
        state.el.setAttribute('fill', s.fill)
        state.fill = s.fill
      }
    }
    while (pool.length > shapes.length) pool.pop()!.el.remove()
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100

export function shapePath(s: RenderShape): string {
  if (s.rings !== null) {
    return s.rings
      .map((ring) => `M${ring.map(([x, y]) => `${r2(x)} ${r2(y)}`).join('L')}Z`)
      .join('')
  }
  const { x, y, w, h } = s.box
  if (s.kind === 'ellipse') {
    const rx = w / 2
    const ry = h / 2
    return `M${r2(x)} ${r2(y + ry)}a${r2(rx)} ${r2(ry)} 0 1 0 ${r2(w)} 0a${r2(rx)} ${r2(ry)} 0 1 0 ${r2(-w)} 0Z`
  }
  return `M${r2(x)} ${r2(y)}h${r2(w)}v${r2(h)}h${r2(-w)}Z`
}
