import { z } from 'zod'
import { TextStyle } from './text'
import { Color, Id, Length } from './values'

/**
 * Horizontal constraint against the page, Figma-style. Positions are authored at `page.designWidth`;
 * at another width:
 * - `left`: keep x and width
 * - `right`: keep the distance to the right edge and the width
 * - `center`: keep the offset from the centre and the width
 * - `stretch`: keep both side margins (width changes)
 * - `scale`: scale x and width proportionally
 */
export const ConstraintX = z.enum(['left', 'right', 'center', 'stretch', 'scale'])
export type ConstraintX = z.infer<typeof ConstraintX>

/** Vertical constraint. Pages are top-anchored; `scale` scales y and height with the page width. */
export const ConstraintY = z.enum(['top', 'scale'])
export type ConstraintY = z.infer<typeof ConstraintY>

export const NodeLayout = z
  .object({
    x: Length,
    y: Length,
    w: Length,
    h: Length,
    /** degrees, clockwise, around the box centre */
    rotation: z.number().default(0),
    constraintX: ConstraintX.default('left'),
    constraintY: ConstraintY.default('top'),
  })
  .strict()
export type NodeLayout = z.infer<typeof NodeLayout>

/**
 * A sparse layout override. Deliberately not `NodeLayout.partial()`: zod 4 fills defaults inside
 * `.partial()`, which would reset the base constraint to `left` on every override.
 */
export const NodeLayoutPatch = z
  .object({
    x: Length.optional(),
    y: Length.optional(),
    w: Length.optional(),
    h: Length.optional(),
    rotation: z.number().optional(),
    constraintX: ConstraintX.optional(),
    constraintY: ConstraintY.optional(),
  })
  .strict()
export type NodeLayoutPatch = z.infer<typeof NodeLayoutPatch>

/** Points are normalized to the node's box: (0,0) top-left, (1,1) bottom-right. */
export const Point = z.tuple([z.number(), z.number()])
export type Point = z.infer<typeof Point>

/**
 * A shape inside the node's box. `polygon` takes one or more rings combined with the even-odd rule,
 * so a second ring inside the first is a hole.
 */
export const Shape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rect') }).strict(),
  z.object({ kind: z.literal('ellipse') }).strict(),
  z
    .object({
      kind: z.literal('polygon'),
      rings: z.array(z.array(Point).min(3)).min(1),
    })
    .strict(),
])
export type Shape = z.infer<typeof Shape>

/** How text keeps clear of a shape. Padding is in px. An override replaces the whole wrap. */
export const Wrap = z
  .object({
    padX: z.number().min(0).default(12),
    padY: z.number().min(0).default(4),
  })
  .strict()
export type Wrap = z.infer<typeof Wrap>

const base = {
  id: Id,
  name: z.string().max(200).optional(),
  hidden: z.boolean().default(false),
  layout: NodeLayout,
}

/** Partial props a breakpoint may override. `layout` merges field by field. */
const baseOverride = {
  hidden: z.boolean().optional(),
  layout: NodeLayoutPatch.optional(),
}

// ---- frame: a region that stories flow through --------------------------------------------------

const Columns = z.number().int().min(1).max(12)
const WrapMode = z.enum(['all', 'largest'])

const frameProps = {
  columns: Columns.default(1),
  columnGap: Length.default(24),
  /** Region shape inside the box. Text lines must fit entirely inside it. Default: the whole box. */
  shape: Shape.default({ kind: 'rect' }),
  /** `all`: fill every slot left and right of obstacles. `largest`: only the widest slot per line. */
  wrapMode: WrapMode.default('all'),
  /** Slots narrower than this (px) are skipped. */
  minSlotWidth: z.number().min(1).default(40),
}

export const FrameNode = z
  .object({
    type: z.literal('frame'),
    ...base,
    ...frameProps,
    overrides: z
      .record(
        Id,
        z
          .object({
            ...baseOverride,
            columns: Columns.optional(),
            columnGap: Length.optional(),
            wrapMode: WrapMode.optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
export type FrameNode = z.infer<typeof FrameNode>

// ---- fitText: a headline sized to the largest font size that fits its box ----------------------

const fitTextProps = {
  text: z.string(),
  /** `style.size` and `style.lineHeight` are ignored; size is searched in [minSize, maxSize]. */
  style: TextStyle,
  minSize: z.number().positive().default(12),
  maxSize: z.number().positive().default(96),
  /** line height as a ratio of the fitted size */
  lineHeightRatio: z.number().positive().default(1),
  /** When set, body text wraps around the fitted headline's box. */
  wrap: Wrap.nullable().default(null),
  /** Content-binding slot name; a slot value replaces `text`. */
  slot: z.string().min(1).max(64).optional(),
}

export const FitTextNode = z
  .object({
    type: z.literal('fitText'),
    ...base,
    ...fitTextProps,
    overrides: z
      .record(
        Id,
        z
          .object({
            ...baseOverride,
            minSize: z.number().positive().optional(),
            maxSize: z.number().positive().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
export type FitTextNode = z.infer<typeof FitTextNode>

// ---- obstacle: a shape text wraps around --------------------------------------------------------

const obstacleProps = {
  shape: Shape,
  wrap: Wrap.default({ padX: 12, padY: 4 }),
  fill: Color.optional(),
}

export const ObstacleNode = z
  .object({
    type: z.literal('obstacle'),
    ...base,
    ...obstacleProps,
    overrides: z
      .record(
        Id,
        z.object({ ...baseOverride, fill: Color.optional(), wrap: Wrap.optional() }).strict(),
      )
      .optional(),
  })
  .strict()
export type ObstacleNode = z.infer<typeof ObstacleNode>

// ---- image: a picture text can wrap around ---------------------------------------------------------

const ImageFit = z.enum(['contain', 'cover'])
/** `box`: wrap around the drawn rectangle. `alpha`: wrap around the opaque outline (`hull`). */
const WrapShape = z.enum(['box', 'alpha'])

const imageProps = {
  /** Key into `doc.assets`. */
  asset: Id,
  alt: z.string().max(500).default(''),
  /** How the image sits in its box (CSS object-fit). */
  fit: ImageFit.default('contain'),
  /** How text keeps clear of the image; null lets text run over it. */
  wrap: Wrap.nullable().default({ padX: 16, padY: 6 }),
  wrapShape: WrapShape.default('box'),
  /**
   * Opaque outline baked at import time, normalized to the image's own pixel size: (0,0) its
   * top-left, (1,1) its bottom-right. Used when `wrapShape` is `alpha`. Null for opaque images.
   */
  hull: z.array(Point).min(3).nullable().default(null),
  opacity: z.number().min(0).max(1).default(1),
}

export const ImageNode = z
  .object({
    type: z.literal('image'),
    ...base,
    ...imageProps,
    overrides: z
      .record(
        Id,
        z
          .object({
            ...baseOverride,
            fit: ImageFit.optional(),
            wrap: Wrap.nullable().optional(),
            wrapShape: WrapShape.optional(),
            opacity: z.number().min(0).max(1).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
export type ImageNode = z.infer<typeof ImageNode>

export const Node = z.discriminatedUnion('type', [FrameNode, FitTextNode, ObstacleNode, ImageNode])
export type Node = z.infer<typeof Node>
export type NodeType = Node['type']
