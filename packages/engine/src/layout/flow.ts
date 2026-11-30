import type { FrameNode, Story } from '@jitter/schema'
import { carveSlots, intersectIntervals, type Interval } from '../geometry/intervals'
import { shapeBandIntervals, type WorldShape } from '../geometry/shapes'
import { applyCase, fontString, splitParagraphs } from '../text/font'
import {
  isAtEnd,
  nextLine,
  START_CURSOR,
  type LayoutCursor,
  type Prepared,
  type PrepareCache,
} from '../text/pretext'
import type { RenderText } from './render-list'
import type { Box } from './resolve'
import { placeShape } from './world'

/** Something text keeps clear of, in page coordinates. */
export interface Obstacle {
  nodeId: string
  shape: WorldShape
  padX: number
  padY: number
}

export interface FlowFrame {
  node: FrameNode
  box: Box
  /** Resolved column gap, px. */
  gap: number
}

export interface PreparedStory {
  story: Story
  font: string
  letterSpacing: number
  paragraphs: Prepared[]
}

export function prepareStory(
  story: Story,
  text: string,
  lang: string,
  cache: PrepareCache,
): PreparedStory {
  const font = fontString(story.style, story.style.size)
  const letterSpacing = story.style.trackingEm * story.style.size
  const paragraphs = splitParagraphs(applyCase(text, story.style.case, lang)).map((p) =>
    cache.get(p, font, letterSpacing),
  )
  return { story, font, letterSpacing, paragraphs }
}

interface FlowCursor {
  paragraph: number
  cursor: LayoutCursor
}

export interface FlowResult {
  lines: RenderText[]
  done: boolean
  /** Bottom of the last band used in each frame (frame id → y). */
  usedBottom: Map<string, number>
}

const blockedScratch: Interval[] = []
const regionScratch: Interval[] = []

/**
 * Flows a story through its frames: frame by frame, column by column, line band by line band. In
 * each band the allowed intervals are (region ∩ column) minus every obstacle's padded intervals; each
 * remaining slot takes the next line. The cursor carries over between slots, bands, columns and
 * frames, so text threads without loss.
 *
 * `lastFrameHeight` overrides the last frame's height (used to grow it to fit the story).
 */
export function flowStory(
  ps: PreparedStory,
  frames: readonly FlowFrame[],
  obstacles: readonly Obstacle[],
  lastFrameHeight: number | null,
): FlowResult {
  const { story } = ps
  const lineHeight = story.style.lineHeight
  const lines: RenderText[] = []
  const usedBottom = new Map<string, number>()
  const pos: FlowCursor = { paragraph: 0, cursor: START_CURSOR }
  let done = ps.paragraphs.length === 0
  // True when the next line must start a new paragraph on a fresh band.
  let paragraphBreak = false
  let obstaclesMaxY = -Infinity
  for (const o of obstacles) obstaclesMaxY = Math.max(obstaclesMaxY, o.shape.bounds.maxY + o.padY)

  for (let fi = 0; fi < frames.length && !done; fi++) {
    const { node, box, gap } = frames[fi]!
    const height = fi === frames.length - 1 && lastFrameHeight !== null ? lastFrameHeight : box.h
    const frameBottom = box.y + height
    const region =
      node.shape.kind === 'rect' ? null : placeShape(node.shape, { ...box, rotation: 0 }).shape
    const cols = node.columns
    const colWidth = (box.w - gap * (cols - 1)) / cols
    let frameUsed = box.y

    for (let col = 0; col < cols && !done; col++) {
      const colL = box.x + col * (colWidth + gap)
      const colR = colL + colWidth
      let y = box.y
      while (!done && y + lineHeight <= frameBottom + 1e-6) {
        const top = y
        const bottom = y + lineHeight

        let base: Interval[]
        if (region === null) {
          base = [{ l: colL, r: colR }]
        } else {
          regionScratch.length = 0
          shapeBandIntervals(region, top, bottom, 'intersect', regionScratch)
          base = intersectIntervals(regionScratch, [{ l: colL, r: colR }])
        }

        blockedScratch.length = 0
        for (const o of obstacles) {
          const start = blockedScratch.length
          shapeBandIntervals(o.shape, top - o.padY, bottom + o.padY, 'union', blockedScratch)
          for (let i = start; i < blockedScratch.length; i++) {
            const iv = blockedScratch[i]!
            iv.l -= o.padX
            iv.r += o.padX
          }
        }
        let slots = base.length === 0 ? base : carveSlots(base, blockedScratch, node.minSlotWidth)
        if (node.wrapMode === 'largest' && slots.length > 1) {
          let widest = slots[0]!
          for (const s of slots) if (s.r - s.l > widest.r - widest.l) widest = s
          slots = [widest]
        }

        let placedInBand = false
        for (const slot of slots) {
          let prepared = ps.paragraphs[pos.paragraph]!
          let line = nextLine(prepared, slot.r - slot.l, pos.cursor)
          while (line === null) {
            // The paragraph ended exactly at the previous line.
            pos.paragraph++
            pos.cursor = START_CURSOR
            if (pos.paragraph >= ps.paragraphs.length) {
              done = true
              break
            }
            if (placedInBand) {
              paragraphBreak = true
              break
            }
            prepared = ps.paragraphs[pos.paragraph]!
            line = nextLine(prepared, slot.r - slot.l, pos.cursor)
          }
          if (done || line === null) break
          // A slot narrower than the column that can only take part of a word is skipped (the word
          // goes on to the next slot or band). Only a full-width line may break a word that is longer
          // than the line itself, as CSS overflow-wrap does.
          if (line.end.graphemeIndex !== 0 && slot.r - slot.l < colWidth - 0.5) continue
          lines.push({
            nodeId: node.id,
            storyId: story.id,
            x: slot.l,
            y: top,
            width: line.width,
            text: line.text,
            font: ps.font,
            letterSpacing: ps.letterSpacing,
            lineHeight,
            color: story.style.color,
          })
          placedInBand = true
          pos.cursor = line.end
          if (isAtEnd(prepared, pos.cursor)) {
            pos.paragraph++
            pos.cursor = START_CURSOR
            if (pos.paragraph >= ps.paragraphs.length) done = true
            else paragraphBreak = true
            break
          }
        }
        y += lineHeight
        if (placedInBand) frameUsed = Math.max(frameUsed, y)
        // Past every obstacle in a plain frame, an empty band stays empty forever (the column is
        // narrower than minSlotWidth): stop rather than scan an unbounded grow height.
        else if (region === null && top > obstaclesMaxY) break
        if (paragraphBreak) {
          paragraphBreak = false
          y += story.paragraphSpacing
        }
      }
    }
    usedBottom.set(node.id, frameUsed)
  }
  return { lines, done, usedBottom }
}
