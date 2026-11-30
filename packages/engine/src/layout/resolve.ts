import type { Breakpoint, Doc, Length, Node, NodeLayout, SimpleLength, Story } from '@jitter/schema'

/** What the host gives the engine for one layout. */
export interface LayoutEnv {
  /** Width of the container the page renders into, px. Breakpoints and constraints key off it. */
  width: number
  /** Viewport height, px (for `vh` units and `viewport` height mode). */
  viewportHeight: number
  /** Content-binding values by slot name; they replace the text of stories/fitText with that slot. */
  slots?: Readonly<Record<string, string>>
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
  /** degrees, clockwise, around the centre */
  rotation: number
}

interface UnitContext {
  pageWidth: number
  viewportHeight: number
}

/** Breakpoints that apply at `width`, widest first (desktop-first cascade: later ones win). */
export function activeBreakpoints(breakpoints: readonly Breakpoint[], width: number): Breakpoint[] {
  return breakpoints.filter((bp) => width <= bp.maxWidth).sort((a, b) => b.maxWidth - a.maxWidth)
}

function resolveSimple(len: SimpleLength, ctx: UnitContext): number {
  if (typeof len === 'number') return len
  switch (len.unit) {
    case 'px':
      return len.value
    case 'cqw':
      return (len.value * ctx.pageWidth) / 100
    case 'vh':
      return (len.value * ctx.viewportHeight) / 100
  }
}

export function resolveLength(len: Length, ctx: UnitContext): number {
  if (typeof len === 'object' && 'clamp' in len) {
    const [min, preferred, max] = len.clamp
    const lo = resolveSimple(min, ctx)
    const hi = resolveSimple(max, ctx)
    return Math.max(lo, Math.min(resolveSimple(preferred, ctx), hi))
  }
  return resolveSimple(len, ctx)
}

/** Drops keys whose value is `undefined`, so a sparse override can't erase a base value. */
function defined<T extends object>(o: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(o) as (keyof T)[]) {
    if (o[key] !== undefined) out[key] = o[key]
  }
  return out
}

/** The node with every active breakpoint's overrides applied (`layout` merges field by field). */
export function applyNodeOverrides(node: Node, active: readonly Breakpoint[]): Node {
  let merged: Node = node
  for (const bp of active) {
    const o = node.overrides?.[bp.id]
    if (o === undefined) continue
    const { layout, ...rest } = o
    merged = {
      ...merged,
      ...defined(rest),
      layout: { ...merged.layout, ...defined(layout ?? {}) },
    } as Node
  }
  return merged
}

export function applyStoryOverrides(story: Story, active: readonly Breakpoint[]): Story {
  let merged = story
  for (const bp of active) {
    const o = story.overrides?.[bp.id]
    if (o === undefined) continue
    merged = {
      ...merged,
      ...(o.paragraphSpacing !== undefined ? { paragraphSpacing: o.paragraphSpacing } : {}),
      style: { ...merged.style, ...defined(o.style ?? {}) },
    }
  }
  return merged
}

/**
 * Absolute box for a node at page width `width`, honouring its constraints against the design width.
 * Lengths are resolved at both widths: fluid units scale on their own, and the constraint decides how
 * the authored margins carry over.
 */
export function resolveBox(
  layout: NodeLayout,
  width: number,
  designWidth: number,
  viewportHeight: number,
): Box {
  const at = { pageWidth: width, viewportHeight }
  const design = { pageWidth: designWidth, viewportHeight }
  const x0 = resolveLength(layout.x, design)
  const w0 = resolveLength(layout.w, design)
  const x1 = resolveLength(layout.x, at)
  const w1 = resolveLength(layout.w, at)
  const ratio = width / designWidth

  let x: number
  let w: number
  switch (layout.constraintX) {
    case 'left':
      x = x1
      w = w1
      break
    case 'right':
      w = w1
      x = width - (designWidth - x0 - w0) - w1
      break
    case 'center':
      w = w1
      x = width / 2 + (x0 + w0 / 2 - designWidth / 2) - w1 / 2
      break
    case 'stretch':
      x = x1
      w = Math.max(0, width - (designWidth - x0 - w0) - x1)
      break
    case 'scale':
      x = x0 * ratio
      w = w0 * ratio
      break
  }

  let y: number
  let h: number
  if (layout.constraintY === 'scale') {
    y = resolveLength(layout.y, design) * ratio
    h = resolveLength(layout.h, design) * ratio
  } else {
    y = resolveLength(layout.y, at)
    h = resolveLength(layout.h, at)
  }
  return { x, y, w, h: Math.max(0, h), rotation: layout.rotation }
}

/**
 * The exact inverse of `resolveBox` for px lengths: the layout values (in design-width space) that
 * resolve to `box` at page width `width` under the layout's constraints. The editor uses it to write
 * back a box the user moved or resized at any preview width.
 */
export function boxToLayout(
  box: { x: number; y: number; w: number; h: number },
  constraints: Pick<NodeLayout, 'constraintX' | 'constraintY'>,
  width: number,
  designWidth: number,
): { x: number; y: number; w: number; h: number } {
  const ratio = designWidth / width
  let x: number
  let w: number
  switch (constraints.constraintX) {
    case 'left':
      x = box.x
      w = box.w
      break
    case 'right':
      x = box.x - width + designWidth
      w = box.w
      break
    case 'center':
      x = box.x - width / 2 + designWidth / 2
      w = box.w
      break
    case 'stretch':
      x = box.x
      w = box.w - width + designWidth
      break
    case 'scale':
      x = box.x * ratio
      w = box.w * ratio
      break
  }
  const vertical = constraints.constraintY === 'scale' ? ratio : 1
  return { x, y: box.y * vertical, w, h: box.h * vertical }
}

export interface ResolvedNode {
  node: Node
  box: Box
}

export interface ResolvedScene {
  /** Width the layout is computed at (designWidth in scale-to-fit mode). */
  width: number
  /** Uniform scale the renderer applies (1 unless scale-to-fit). */
  scale: number
  active: Breakpoint[]
  /** Visible nodes in paint order. */
  nodes: ResolvedNode[]
  byId: Map<string, ResolvedNode>
}

/**
 * Applies breakpoints and constraints to every node. In scale-to-fit (poster) mode the page is laid
 * out at its design width with no breakpoint overrides, and scaled uniformly by the renderer.
 */
export function resolveScene(doc: Doc, env: LayoutEnv): ResolvedScene {
  const poster = doc.page.scaleToFit
  const width = poster ? doc.page.designWidth : env.width
  const active = poster ? [] : activeBreakpoints(doc.breakpoints, env.width)
  const nodes: ResolvedNode[] = []
  const byId = new Map<string, ResolvedNode>()
  for (const id of doc.order) {
    const raw = doc.nodes[id]
    if (raw === undefined) continue
    const node = applyNodeOverrides(raw, active)
    if (node.hidden) continue
    const resolved = {
      node,
      box: resolveBox(node.layout, width, doc.page.designWidth, env.viewportHeight),
    }
    nodes.push(resolved)
    byId.set(id, resolved)
  }
  return {
    width,
    scale: poster ? env.width / doc.page.designWidth : 1,
    active,
    nodes,
    byId,
  }
}
