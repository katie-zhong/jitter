import { z } from 'zod'
import { Node } from './nodes'
import { Story } from './story'
import { Color, Id } from './values'
import { DOC_VERSION } from './version'

/**
 * A breakpoint applies when the page (container) width is at most `maxWidth`. Breakpoints cascade
 * desktop-first: at a given width every matching breakpoint applies, widest first, so a narrower
 * breakpoint's overrides win.
 */
export const Breakpoint = z
  .object({
    id: Id,
    name: z.string().min(1).max(64),
    maxWidth: z.number().positive(),
  })
  .strict()
export type Breakpoint = z.infer<typeof Breakpoint>

export const Page = z
  .object({
    /** The width the base layout is authored at. Constraints resolve against it. */
    designWidth: z.number().positive(),
    /**
     * `content`: height grows to fit content (scrolling article, the default).
     * `fixed`: `height` px. `viewport`: the viewport height.
     */
    heightMode: z.enum(['content', 'fixed', 'viewport']).default('content'),
    height: z.number().positive().optional(),
    /** Space below the lowest node in `content` mode, px. */
    paddingBottom: z.number().min(0).default(48),
    /** Poster mode: lay out at designWidth and scale the result uniformly to the container. */
    scaleToFit: z.boolean().default(false),
    background: Color.default('#ffffff'),
  })
  .strict()
export type Page = z.infer<typeof Page>

/** Image file referenced by image nodes. */
export const Asset = z
  .object({
    id: Id,
    name: z.string().max(200),
    mime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml']),
    /** Intrinsic pixel size. */
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    /**
     * A `data:image/...` URL (stored in the doc while projects are local-only), an https URL, or a
     * same-origin path. Painted with <img>, so SVG scripts never run.
     */
    src: z
      .string()
      .refine(
        (s) => s.startsWith('data:image/') || s.startsWith('https://') || s.startsWith('/'),
        'src must be a data:image URL, an https URL or a same-origin path',
      ),
  })
  .strict()
export type Asset = z.infer<typeof Asset>

export const Doc = z
  .object({
    version: z.literal(DOC_VERSION),
    id: Id,
    name: z.string().max(200),
    /** `lang` of exported pages; Pretext's line breaking follows it. */
    lang: z.string().min(2).max(35).default('en'),
    page: Page,
    breakpoints: z.array(Breakpoint).default([]),
    /** Nodes keyed by id (id-keyed so the doc can become a CRDT later). */
    nodes: z.record(Id, Node),
    /** Paint order, back to front. Every node appears exactly once. */
    order: z.array(Id),
    stories: z.record(Id, Story).default({}),
    assets: z.record(Id, Asset).default({}),
  })
  .strict()
  .superRefine((doc, ctx) => {
    for (const [key, node] of Object.entries(doc.nodes)) {
      if (node.id !== key) {
        ctx.addIssue({
          code: 'custom',
          message: `node key ${key} != id ${node.id}`,
          path: ['nodes', key],
        })
      }
    }
    const ordered = new Set(doc.order)
    if (ordered.size !== doc.order.length) {
      ctx.addIssue({ code: 'custom', message: 'order has duplicates', path: ['order'] })
    }
    for (const id of doc.order) {
      if (!(id in doc.nodes))
        ctx.addIssue({ code: 'custom', message: `unknown node ${id}`, path: ['order'] })
    }
    for (const id of Object.keys(doc.nodes)) {
      if (!ordered.has(id))
        ctx.addIssue({ code: 'custom', message: `node ${id} missing from order`, path: ['order'] })
    }
    const bpIds = new Set(doc.breakpoints.map((bp) => bp.id))
    if (bpIds.size !== doc.breakpoints.length) {
      ctx.addIssue({ code: 'custom', message: 'duplicate breakpoint ids', path: ['breakpoints'] })
    }
    const threaded = new Map<string, string>()
    for (const [key, story] of Object.entries(doc.stories)) {
      if (story.id !== key) {
        ctx.addIssue({
          code: 'custom',
          message: `story key ${key} != id ${story.id}`,
          path: ['stories', key],
        })
      }
      for (const frameId of story.frames) {
        const node = doc.nodes[frameId]
        if (node?.type !== 'frame') {
          ctx.addIssue({
            code: 'custom',
            message: `story ${key}: ${frameId} is not a frame`,
            path: ['stories', key, 'frames'],
          })
        }
        const owner = threaded.get(frameId)
        if (owner !== undefined) {
          ctx.addIssue({
            code: 'custom',
            message: `frame ${frameId} is threaded by both ${owner} and ${key}`,
            path: ['stories', key, 'frames'],
          })
        }
        threaded.set(frameId, key)
      }
      for (const bp of Object.keys(story.overrides ?? {})) {
        if (!bpIds.has(bp))
          ctx.addIssue({
            code: 'custom',
            message: `unknown breakpoint ${bp}`,
            path: ['stories', key, 'overrides'],
          })
      }
    }
    for (const [key, node] of Object.entries(doc.nodes)) {
      for (const bp of Object.keys(node.overrides ?? {})) {
        if (!bpIds.has(bp))
          ctx.addIssue({
            code: 'custom',
            message: `unknown breakpoint ${bp}`,
            path: ['nodes', key, 'overrides'],
          })
      }
    }
    for (const [key, asset] of Object.entries(doc.assets)) {
      if (asset.id !== key) {
        ctx.addIssue({
          code: 'custom',
          message: `asset key ${key} != id ${asset.id}`,
          path: ['assets', key],
        })
      }
    }
    for (const [key, node] of Object.entries(doc.nodes)) {
      if (node.type === 'image' && !(node.asset in doc.assets)) {
        ctx.addIssue({
          code: 'custom',
          message: `image ${key}: unknown asset ${node.asset}`,
          path: ['nodes', key, 'asset'],
        })
      }
    }
    if (doc.page.heightMode === 'fixed' && doc.page.height === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'fixed height mode needs page.height',
        path: ['page', 'height'],
      })
    }
  })
export type Doc = z.infer<typeof Doc>
export type DocInput = z.input<typeof Doc>
