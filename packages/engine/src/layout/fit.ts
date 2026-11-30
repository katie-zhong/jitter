import type { FitTextNode } from '@jitter/schema'
import { applyCase, fontString } from '../text/font'
import {
  blockHeight,
  breaksInsideWord,
  nextLine,
  START_CURSOR,
  type LayoutCursor,
  type PrepareCache,
} from '../text/pretext'
import type { Box } from './resolve'

export interface FitResult {
  size: number
  font: string
  lineHeight: number
  letterSpacing: number
  lines: { text: string; width: number }[]
  /** Width of the widest line. */
  width: number
  height: number
}

/**
 * Largest integer font size in [minSize, maxSize] at which the text fits the box without breaking
 * inside a word. Binary search over Pretext's arithmetic layout; prepared text is cached per size.
 */
export function fitText(
  node: FitTextNode,
  text: string,
  box: Box,
  lang: string,
  cache: PrepareCache,
): FitResult {
  const content = applyCase(text, node.style.case, lang)
  const tryAt = (size: number) => {
    const font = fontString(node.style, size)
    const letterSpacing = node.style.trackingEm * size
    const lineHeight = Math.round(size * node.lineHeightRatio)
    const prepared = cache.get(content, font, letterSpacing)
    const fits =
      !breaksInsideWord(prepared, box.w) && blockHeight(prepared, box.w, lineHeight) <= box.h
    return { font, letterSpacing, lineHeight, prepared, fits }
  }

  let lo = Math.max(1, Math.ceil(node.minSize))
  let hi = Math.max(lo, Math.floor(node.maxSize))
  let best = lo
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (tryAt(mid).fits) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  const chosen = tryAt(best)
  const lines: { text: string; width: number }[] = []
  let cursor: LayoutCursor = START_CURSOR
  let width = 0
  for (;;) {
    const line = nextLine(chosen.prepared, Math.max(1, box.w), cursor)
    if (line === null) break
    lines.push({ text: line.text, width: line.width })
    if (line.width > width) width = line.width
    cursor = line.end
  }
  return {
    size: best,
    font: chosen.font,
    lineHeight: chosen.lineHeight,
    letterSpacing: chosen.letterSpacing,
    lines,
    width,
    height: lines.length * chosen.lineHeight,
  }
}
