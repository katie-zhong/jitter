/**
 * The only module that imports Pretext. Everything else goes through these functions, so an
 * upstream API change (an API review is pending upstream) touches one file.
 */
import {
  clearCache as pretextClearCache,
  layout,
  layoutNextLine,
  measureNaturalWidth,
  prepareWithSegments,
  setLocale,
  walkLineRanges,
  type LayoutCursor,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'

export type { LayoutCursor }
export type Prepared = PreparedTextWithSegments

export interface TextLine {
  text: string
  width: number
  end: LayoutCursor
}

export const START_CURSOR: Readonly<LayoutCursor> = Object.freeze({
  segmentIndex: 0,
  graphemeIndex: 0,
})

/**
 * Cache of prepared paragraphs keyed by (font, letter spacing, text). `prepare` is the expensive
 * step (segmentation plus canvas measurement); layout is cheap arithmetic over its result.
 * Bounded LRU so an editing session that cycles through many fonts doesn't grow without limit.
 */
export class PrepareCache {
  private readonly entries = new Map<string, Prepared>()
  hits = 0
  misses = 0

  constructor(private readonly capacity = 4000) {}

  get(text: string, font: string, letterSpacing: number): Prepared {
    const key = `${font}\u0000${letterSpacing}\u0000${text}`
    const hit = this.entries.get(key)
    if (hit !== undefined) {
      this.hits++
      // refresh LRU position
      this.entries.delete(key)
      this.entries.set(key, hit)
      return hit
    }
    this.misses++
    const prepared = prepareWithSegments(
      text,
      font,
      letterSpacing === 0 ? undefined : { letterSpacing },
    )
    this.entries.set(key, prepared)
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
    return prepared
  }

  get size(): number {
    return this.entries.size
  }

  /** Drops our handles and Pretext's own segment caches (after a font loads, or lang/DPR changes). */
  clear(): void {
    this.entries.clear()
    pretextClearCache()
  }
}

export function nextLine(
  prepared: Prepared,
  maxWidth: number,
  start: LayoutCursor,
): TextLine | null {
  const line = layoutNextLine(prepared, maxWidth, start)
  if (line === null) return null
  return { text: line.text, width: line.width, end: line.end }
}

/** Whether the cursor is at the end of the prepared paragraph. */
export function isAtEnd(prepared: Prepared, cursor: LayoutCursor): boolean {
  return cursor.segmentIndex >= prepared.segments.length
}

export function blockHeight(prepared: Prepared, maxWidth: number, lineHeight: number): number {
  return layout(prepared, maxWidth, lineHeight).height
}

export function naturalWidth(prepared: Prepared): number {
  return measureNaturalWidth(prepared)
}

/** Whether laying out at this width breaks a word between graphemes (a word wider than the line). */
export function breaksInsideWord(prepared: Prepared, maxWidth: number): boolean {
  let found = false
  walkLineRanges(prepared, maxWidth, (line) => {
    if (line.end.graphemeIndex !== 0) found = true
  })
  return found
}

export function setTextLocale(lang: string): void {
  setLocale(lang)
}
