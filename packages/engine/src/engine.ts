import type { Doc, FrameNode } from '@jitter/schema'
import { fitText, type FitResult } from './layout/fit'
import {
  flowStory,
  prepareStory,
  type FlowFrame,
  type FlowResult,
  type Obstacle,
} from './layout/flow'
import type {
  RenderBox,
  RenderImage,
  RenderList,
  RenderShape,
  RenderText,
} from './layout/render-list'
import { imageWrapShape } from './layout/image'
import {
  applyStoryOverrides,
  resolveLength,
  resolveScene,
  type Box,
  type LayoutEnv,
} from './layout/resolve'
import { placeShape } from './layout/world'
import { rectShape } from './geometry/shapes'
import { PrepareCache, setTextLocale } from './text/pretext'

/**
 * Holds the caches that make per-frame layout cheap: prepared text (the expensive step), fitted
 * headlines, and the last grown height of each story (warm start for column balancing).
 * `layout` itself is a pure function of (doc, env) apart from these caches.
 */
export class Engine {
  readonly cache = new PrepareCache()
  private readonly fitMemo = new Map<string, FitResult>()
  private readonly growMemo = new Map<string, number>()
  private lang: string | null = null

  /** Call after web fonts load or the device pixel ratio changes: measured widths are stale. */
  invalidateFonts(): void {
    this.cache.clear()
    this.fitMemo.clear()
  }

  layout(doc: Doc, env: LayoutEnv): RenderList {
    if (doc.lang !== this.lang) {
      setTextLocale(doc.lang)
      this.lang = doc.lang
      this.invalidateFonts()
    }
    const missesBefore = this.cache.misses
    const scene = resolveScene(doc, env)
    const units = { pageWidth: scene.width, viewportHeight: env.viewportHeight }
    const slot = (name: string | undefined, fallback: string): string =>
      name !== undefined ? (env.slots?.[name] ?? fallback) : fallback

    const shapes: RenderShape[] = []
    const images: RenderImage[] = []
    const texts: RenderText[] = []
    const boxes: RenderBox[] = []
    const obstacles: Obstacle[] = []
    const effectiveBottom = new Map<string, number>()

    // 1. Fixed-size blocks first: obstacles and fitted headlines (which may be obstacles too).
    for (const { node, box } of scene.nodes) {
      boxes.push({ nodeId: node.id, type: node.type, box })
      if (node.type === 'obstacle') {
        const placed = placeShape(node.shape, box)
        obstacles.push({
          nodeId: node.id,
          shape: placed.shape,
          padX: node.wrap.padX,
          padY: node.wrap.padY,
        })
        if (node.fill !== undefined) {
          shapes.push({
            nodeId: node.id,
            kind: node.shape.kind,
            box,
            rings: placed.rings,
            fill: node.fill,
          })
        }
        effectiveBottom.set(node.id, box.y + box.h)
      } else if (node.type === 'fitText') {
        const text = slot(node.slot, node.text)
        const key = `${node.id}\u0000${text}\u0000${box.w}\u0000${box.h}\u0000${JSON.stringify(node.style)}\u0000${node.minSize}\u0000${node.maxSize}\u0000${node.lineHeightRatio}`
        let fit = this.fitMemo.get(key)
        if (fit === undefined) {
          fit = fitText(node, text, box, doc.lang, this.cache)
          this.fitMemo.set(key, fit)
          if (this.fitMemo.size > 256) this.fitMemo.delete(this.fitMemo.keys().next().value ?? '')
        }
        fit.lines.forEach((line, i) => {
          texts.push({
            nodeId: node.id,
            storyId: null,
            x: box.x,
            y: box.y + i * fit.lineHeight,
            width: line.width,
            text: line.text,
            font: fit.font,
            letterSpacing: fit.letterSpacing,
            lineHeight: fit.lineHeight,
            color: node.style.color,
          })
        })
        if (node.wrap !== null && fit.lines.length > 0) {
          obstacles.push({
            nodeId: node.id,
            // The whole box width is reserved, not just the widest line: otherwise a sliver of
            // body text squeezes in beside a headline that happens to set short.
            shape: rectShape(box.x, box.y, box.w, fit.height),
            padX: node.wrap.padX,
            padY: node.wrap.padY,
          })
        }
        effectiveBottom.set(node.id, box.y + fit.height)
      } else if (node.type === 'image') {
        const asset = doc.assets[node.asset]
        if (asset !== undefined) {
          images.push({
            nodeId: node.id,
            src: asset.src,
            alt: node.alt,
            box,
            fit: node.fit,
            opacity: node.opacity,
          })
          if (node.wrap !== null) {
            const placed = imageWrapShape(node, asset, box)
            obstacles.push({
              nodeId: node.id,
              shape: placed.shape,
              padX: node.wrap.padX,
              padY: node.wrap.padY,
            })
          }
        }
        effectiveBottom.set(node.id, box.y + box.h)
      } else {
        effectiveBottom.set(node.id, box.y + box.h)
      }
    }

    // 2. Stories through their frames.
    const overflow: string[] = []
    let flowPasses = 0
    for (const rawStory of Object.values(doc.stories)) {
      const story = applyStoryOverrides(rawStory, scene.active)
      const frames: FlowFrame[] = []
      for (const id of story.frames) {
        const r = scene.byId.get(id)
        if (r === undefined || r.node.type !== 'frame') continue
        const node: FrameNode = r.node
        frames.push({ node, box: r.box, gap: resolveLength(node.columnGap, units) })
      }
      if (frames.length === 0) continue
      const ps = prepareStory(story, slot(story.slot, story.text), doc.lang, this.cache)
      const last = frames[frames.length - 1]!
      const canGrow = story.overflow === 'grow' && last.node.shape.kind === 'rect'

      let result: FlowResult
      if (!canGrow) {
        flowPasses++
        result = flowStory(ps, frames, obstacles, null)
      } else if (last.node.columns === 1) {
        flowPasses++
        result = flowStory(ps, frames, obstacles, Infinity)
      } else {
        const grown = this.balancedFlow(story.id, ps, frames, obstacles)
        flowPasses += grown.passes
        result = grown.result
      }
      if (!result.done) overflow.push(story.id)
      for (const line of result.lines) texts.push(line)
      if (canGrow) {
        const used = result.usedBottom.get(last.node.id) ?? last.box.y
        const grownBox: Box = { ...last.box, h: Math.max(used - last.box.y, 0) }
        effectiveBottom.set(last.node.id, grownBox.y + grownBox.h)
        const entry = boxes.find((b) => b.nodeId === last.node.id)
        if (entry !== undefined) entry.box = grownBox
      }
    }

    // 3. Page height.
    let height: number
    switch (doc.page.heightMode) {
      case 'fixed':
        height = doc.page.height ?? 0
        break
      case 'viewport':
        height = env.viewportHeight / scene.scale
        break
      case 'content': {
        let bottom = 0
        for (const b of effectiveBottom.values()) bottom = Math.max(bottom, b)
        height = bottom + doc.page.paddingBottom
        break
      }
    }

    return {
      width: scene.width,
      height,
      scale: scene.scale,
      background: doc.page.background,
      breakpoints: scene.active.map((bp) => bp.id),
      shapes,
      images,
      texts,
      boxes,
      overflow,
      stats: { lines: texts.length, prepares: this.cache.misses - missesBefore, flowPasses },
    }
  }

  /**
   * Smallest last-frame height (in whole line heights) at which the story fits, so columns come out
   * balanced. Warm-started from the previous answer: while dragging, the answer barely moves, so the
   * steady state is two passes (n fits, n - 1 doesn't).
   */
  private balancedFlow(
    storyId: string,
    ps: ReturnType<typeof prepareStory>,
    frames: FlowFrame[],
    obstacles: Obstacle[],
  ): { result: FlowResult; passes: number } {
    const lh = ps.story.style.lineHeight
    let passes = 0
    const results = new Map<number, FlowResult>()
    const run = (n: number): FlowResult => {
      const cached = results.get(n)
      if (cached !== undefined) return cached
      passes++
      const r = flowStory(ps, frames, obstacles, n * lh)
      results.set(n, r)
      return r
    }

    let n = Math.max(
      1,
      this.growMemo.get(storyId) ?? Math.ceil(frames[frames.length - 1]!.box.h / lh),
    )
    let lo: number // known not to fit (0 = unknown floor)
    let hi: number // known to fit
    if (run(n).done) {
      hi = n
      // gallop down
      let step = 1
      lo = 0
      while (hi - step >= 1) {
        if (run(hi - step).done) {
          hi -= step
          step *= 2
        } else {
          lo = hi - step
          break
        }
      }
    } else {
      lo = n
      let step = 1
      const cap = 1_000_000 / lh
      for (;;) {
        n = lo + step
        if (run(n).done || n > cap) {
          hi = n
          break
        }
        lo = n
        step *= 2
      }
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (run(mid).done) hi = mid
      else lo = mid
    }
    this.growMemo.set(storyId, hi)
    return { result: run(hi), passes }
  }
}

const defaultEngine = new Engine()

/** Lays out a doc for an environment. Uses a shared engine (and its caches) unless one is given. */
export function layoutScene(doc: Doc, env: LayoutEnv, engine: Engine = defaultEngine): RenderList {
  return engine.layout(doc, env)
}
