/* eslint-disable @typescript-eslint/no-dynamic-delete --
   The doc is id-keyed maps (nodes, stories, assets, overrides); removing an entry from an Immer draft
   is `delete draft.map[id]`. */
/**
 * Pure document operations. Every edit the editor makes goes through these: they take a doc and
 * return a new one (Immer), so the store can keep history later (undo, MVP2) and the shape stays
 * CRDT-friendly (id-keyed, no array-index identity).
 *
 * Breakpoint-aware writes: when `bp` is set, props that a breakpoint may override are written into
 * `overrides[bp]`; everything else (text, asset, style of headlines) always writes the base.
 */
import {
  Node,
  Story,
  type Asset,
  type Doc,
  type NodeLayoutPatch,
  type NodeType,
  type Point,
  type TextStylePatch,
} from '@jitter/schema'
import { produce, type Draft } from 'immer'

export type NodeOf<T extends NodeType> = Extract<Node, { type: T }>

/** Props a breakpoint may override, per node type (mirrors the schema's override objects). */
const OVERRIDABLE: Record<NodeType, readonly string[]> = {
  frame: ['hidden', 'columns', 'columnGap', 'wrapMode'],
  fitText: ['hidden', 'minSize', 'maxSize'],
  obstacle: ['hidden', 'fill', 'wrap'],
  image: ['hidden', 'fit', 'wrap', 'wrapShape', 'opacity'],
}

export function isOverridable(type: NodeType, key: string): boolean {
  return key === 'layout' || OVERRIDABLE[type].includes(key)
}

let counter = 0
/** Short unique id with a readable prefix, e.g. `text-k3j9a2f1`. */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1296
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 6)
      : Math.random().toString(36).slice(2, 8)
  return `${prefix}-${rand}${counter.toString(36)}`
}

// ---- inserting --------------------------------------------------------------------------------

export interface Placement {
  /** Design-space position and size (px at the design width). */
  x: number
  y: number
  w: number
  h: number
}

export const DEFAULT_BODY_STYLE = {
  family: ['Source Serif 4', 'Georgia', 'serif'],
  size: 18,
  lineHeight: 29,
  color: '#2b2824',
}
export const DEFAULT_HEADLINE_STYLE = {
  family: ['Playfair Display', 'Georgia', 'serif'],
  weight: 800,
  size: 72,
  lineHeight: 72,
  color: '#1d1b18',
}

export const PLACEHOLDER_TEXT =
  'Type or paste your text in the inspector. This block is a story: it flows through its frame line by line, ' +
  'and every shape or image you drop on top of it carves its outline out of the lines it touches. ' +
  'Add columns, change the font, or switch to the phone breakpoint to give it a different arrangement on small screens.'

function addNode(draft: Draft<Doc>, node: Node): void {
  draft.nodes[node.id] = node as Draft<Node>
  draft.order.push(node.id)
}

/** A text block: a frame plus the story that flows through it. */
export function insertTextBlock(
  doc: Doc,
  at: Placement,
  text = PLACEHOLDER_TEXT,
): { doc: Doc; id: string } {
  const id = newId('text')
  const storyId = newId('story')
  const frame = Node.parse({
    type: 'frame',
    id,
    name: 'Text block',
    layout: { ...at, constraintX: 'scale' },
    columns: 1,
  })
  const story = Story.parse({
    id: storyId,
    name: 'Text',
    text,
    style: DEFAULT_BODY_STYLE,
    paragraphSpacing: 12,
    frames: [id],
    overflow: 'grow',
  })
  return {
    doc: produce(doc, (d) => {
      addNode(d, frame)
      d.stories[storyId] = story as Draft<Story>
    }),
    id,
  }
}

export function insertHeadline(
  doc: Doc,
  at: Placement,
  text = 'A headline that fits its box',
): { doc: Doc; id: string } {
  const id = newId('headline')
  const node = Node.parse({
    type: 'fitText',
    id,
    name: 'Headline',
    layout: { ...at, constraintX: 'scale' },
    text,
    style: DEFAULT_HEADLINE_STYLE,
    minSize: 20,
    maxSize: 120,
    lineHeightRatio: 0.98,
    wrap: { padX: 0, padY: 16 },
  })
  return { doc: produce(doc, (d) => addNode(d, node)), id }
}

export const BLOB: Point[] = [
  [0.12, 0.3],
  [0.35, 0.05],
  [0.62, 0.12],
  [0.92, 0.08],
  [0.98, 0.45],
  [0.8, 0.72],
  [0.88, 0.95],
  [0.5, 0.88],
  [0.2, 0.98],
  [0.04, 0.7],
]

export type ShapeKind = 'circle' | 'rect' | 'blob'
const SHAPE_FILLS: Record<ShapeKind, string> = {
  circle: '#e4572e',
  rect: '#ece7dd',
  blob: '#ffc914',
}

export function insertShape(doc: Doc, kind: ShapeKind, at: Placement): { doc: Doc; id: string } {
  const id = newId(kind)
  const node = Node.parse({
    type: 'obstacle',
    id,
    name: kind === 'circle' ? 'Circle' : kind === 'rect' ? 'Rectangle' : 'Blob',
    layout: { ...at, constraintX: 'scale', constraintY: 'scale' },
    shape:
      kind === 'circle'
        ? { kind: 'ellipse' }
        : kind === 'rect'
          ? { kind: 'rect' }
          : { kind: 'polygon', rings: [BLOB] },
    fill: SHAPE_FILLS[kind],
    wrap: { padX: 16, padY: 6 },
  })
  return { doc: produce(doc, (d) => addNode(d, node)), id }
}

export function insertImage(
  doc: Doc,
  asset: Asset,
  hull: Point[] | null,
  at: Placement,
): { doc: Doc; id: string } {
  const id = newId('image')
  const node = Node.parse({
    type: 'image',
    id,
    name: asset.name,
    layout: { ...at, constraintX: 'scale', constraintY: 'scale' },
    asset: asset.id,
    alt: '',
    hull,
    wrapShape: hull === null ? 'box' : 'alpha',
  })
  return {
    doc: produce(doc, (d) => {
      d.assets[asset.id] = asset as Draft<Asset>
      addNode(d, node)
    }),
    id,
  }
}

// ---- updating ---------------------------------------------------------------------------------

/**
 * Applies a partial update to a node. With `bp`, overridable props (and layout) go to
 * `overrides[bp]`; the rest go to the base. Layout patches merge field by field.
 */
export function updateNode(
  doc: Doc,
  id: string,
  patch: Record<string, unknown> & { layout?: NodeLayoutPatch },
  bp: string | null,
): Doc {
  return produce(doc, (d) => {
    const node = d.nodes[id]
    if (node === undefined) return
    const target = node as unknown as Record<string, unknown>
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue
      if (bp !== null && isOverridable(node.type, key)) {
        const overrides = (node.overrides ??= {}) as Record<string, Record<string, unknown>>
        const o = (overrides[bp] ??= {})
        if (key === 'layout')
          o.layout = { ...(o.layout as object | undefined), ...(value as object) }
        else o[key] = value
      } else if (key === 'layout') {
        node.layout = { ...node.layout, ...(value as NodeLayoutPatch) } as typeof node.layout
      } else {
        target[key] = value
      }
    }
  })
}

/** Removes one override (a top-level key, or a single layout field) so the base value shows again. */
export function resetOverride(
  doc: Doc,
  id: string,
  bp: string,
  key: string,
  layoutField?: string,
): Doc {
  return produce(doc, (d) => {
    const o = d.nodes[id]?.overrides?.[bp] as Record<string, unknown> | undefined
    if (o === undefined) return
    if (key === 'layout' && layoutField !== undefined) {
      const layout = o.layout as Record<string, unknown> | undefined
      if (layout !== undefined) {
        delete layout[layoutField]
        if (Object.keys(layout).length === 0) delete o.layout
      }
    } else {
      delete o[key]
    }
    if (Object.keys(o).length === 0) delete d.nodes[id]!.overrides![bp]
  })
}

export interface StoryPatch {
  text?: string
  name?: string
  paragraphSpacing?: number
  overflow?: Story['overflow']
  /** Content-binding slot name; null removes it. */
  slot?: string | null
  style?: TextStylePatch
}

/** Story edits. Text is never per breakpoint; style and spacing are when `bp` is set. */
export function updateStory(doc: Doc, storyId: string, patch: StoryPatch, bp: string | null): Doc {
  return produce(doc, (d) => {
    const story = d.stories[storyId]
    if (story === undefined) return
    if (patch.text !== undefined) story.text = patch.text
    if (patch.name !== undefined) story.name = patch.name
    if (patch.overflow !== undefined) story.overflow = patch.overflow
    if (patch.slot === null) delete story.slot
    else if (patch.slot !== undefined) story.slot = patch.slot
    if (bp === null) {
      if (patch.style !== undefined) story.style = { ...story.style, ...defined(patch.style) }
      if (patch.paragraphSpacing !== undefined) story.paragraphSpacing = patch.paragraphSpacing
    } else {
      const o = ((story.overrides ??= {})[bp] ??= {})
      if (patch.style !== undefined) o.style = { ...o.style, ...defined(patch.style) }
      if (patch.paragraphSpacing !== undefined) o.paragraphSpacing = patch.paragraphSpacing
    }
  })
}

function defined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
}

export function storyForFrame(doc: Doc, frameId: string): Story | undefined {
  return Object.values(doc.stories).find((s) => s.frames.includes(frameId))
}

// ---- removing and ordering ----------------------------------------------------------------------

/** Removes a node; unthreads frames (deleting stories left with none) and drops orphaned assets. */
export function removeNode(doc: Doc, id: string): Doc {
  return produce(doc, (d) => {
    const node = d.nodes[id]
    if (node === undefined) return
    delete d.nodes[id]
    d.order = d.order.filter((x) => x !== id)
    for (const [sid, story] of Object.entries(d.stories)) {
      if (!story.frames.includes(id)) continue
      story.frames = story.frames.filter((f) => f !== id)
      if (story.frames.length === 0) delete d.stories[sid]
    }
    if (node.type === 'image') {
      const used = Object.values(d.nodes).some((n) => n.type === 'image' && n.asset === node.asset)
      if (!used) delete d.assets[node.asset]
    }
  })
}

/** Moves a node in paint order. `up` paints it later (on top). */
export function reorder(doc: Doc, id: string, dir: 'up' | 'down' | 'top' | 'bottom'): Doc {
  return produce(doc, (d) => {
    const i = d.order.indexOf(id)
    if (i === -1) return
    d.order.splice(i, 1)
    const j =
      dir === 'top'
        ? d.order.length
        : dir === 'bottom'
          ? 0
          : dir === 'up'
            ? Math.min(d.order.length, i + 1)
            : Math.max(0, i - 1)
    d.order.splice(j, 0, id)
  })
}

// ---- page and document ---------------------------------------------------------------------------

export function resetStoryStyle(doc: Doc, storyId: string, bp: string, key: string): Doc {
  return produce(doc, (d) => {
    const o = d.stories[storyId]?.overrides?.[bp]
    if (o?.style === undefined) return
    delete (o.style as Record<string, unknown>)[key]
    if (Object.keys(o.style).length === 0) delete o.style
    if (Object.keys(o).length === 0) delete d.stories[storyId]!.overrides![bp]
  })
}

export function updatePage(doc: Doc, patch: Partial<Doc['page']>): Doc {
  return produce(doc, (d) => {
    Object.assign(
      d.page,
      Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
    )
    if (d.page.heightMode === 'fixed' && d.page.height === undefined) d.page.height = 900
  })
}

export function updateBreakpointWidth(doc: Doc, bpId: string, maxWidth: number): Doc {
  return produce(doc, (d) => {
    const bp = d.breakpoints.find((b) => b.id === bpId)
    if (bp !== undefined && maxWidth > 0) bp.maxWidth = maxWidth
  })
}

export function renameDoc(doc: Doc, name: string): Doc {
  return produce(doc, (d) => {
    d.name = name.slice(0, 200)
  })
}
