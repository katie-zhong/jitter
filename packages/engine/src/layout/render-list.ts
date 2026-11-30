import type { NodeType } from '@jitter/schema'
import type { Box } from './resolve'

/** One positioned line of text. Painted with `white-space: pre` at (x, y) as the line box's top-left. */
export interface RenderText {
  /** Node that owns the line: the frame for story lines, the fitText node for headlines. */
  nodeId: string
  storyId: string | null
  x: number
  y: number
  width: number
  text: string
  font: string
  /** px */
  letterSpacing: number
  lineHeight: number
  color: string
}

export interface RenderShape {
  nodeId: string
  kind: 'rect' | 'ellipse' | 'polygon'
  box: Box
  /** World-space rings, for polygons and rotated rects/ellipses. */
  rings: [number, number][][] | null
  fill: string
}

/** An image, painted behind text with CSS object-fit. */
export interface RenderImage {
  nodeId: string
  src: string
  alt: string
  box: Box
  fit: 'contain' | 'cover'
  opacity: number
}

/** Every visible node's final box, for hit-testing and editor overlays. */
export interface RenderBox {
  nodeId: string
  type: NodeType
  box: Box
}

export interface RenderList {
  /** Layout width (the design width in scale-to-fit mode). */
  width: number
  height: number
  /** Uniform scale to apply when painting (1 unless scale-to-fit). */
  scale: number
  background: string
  /** Breakpoint ids in effect, widest first. */
  breakpoints: string[]
  shapes: RenderShape[]
  images: RenderImage[]
  texts: RenderText[]
  boxes: RenderBox[]
  /** Story ids whose text didn't fit (overflow: clip). */
  overflow: string[]
  stats: { lines: number; prepares: number; flowPasses: number }
}
