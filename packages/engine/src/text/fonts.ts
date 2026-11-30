import type { Doc, TextStyle } from '@jitter/schema'
import { fontString } from './font'

/**
 * Every (font, sample text) pair a doc needs. `document.fonts.load` must get the text itself: Google
 * Fonts split families by `unicode-range`, and only the subsets the text uses load.
 */
export function docFontRequests(doc: Doc): { font: string; sample: string }[] {
  const out = new Map<string, string>()
  const add = (style: Pick<TextStyle, 'family' | 'weight' | 'italic'>, text: string): void => {
    const font = fontString(style, 16)
    out.set(font, (out.get(font) ?? '') + text)
  }
  for (const story of Object.values(doc.stories)) {
    add(story.style, story.text)
    for (const o of Object.values(story.overrides ?? {})) {
      add({ ...story.style, ...o.style }, story.text)
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.type === 'fitText') add(node.style, node.text)
  }
  return [...out].map(([font, text]) => ({ font, sample: uniqueChars(text) }))
}

function uniqueChars(text: string): string {
  return [...new Set(text)].join('') || 'a'
}

/**
 * Waits for the doc's fonts. Returns true when any face finished loading during this call, in which
 * case prepared text measured with fallback fonts is stale and the caller must clear its caches.
 */
export async function loadDocFonts(
  doc: Doc,
  fonts: FontFaceSet = document.fonts,
): Promise<boolean> {
  const requests = docFontRequests(doc)
  const before = requests.map((r) => fonts.check(r.font, r.sample))
  await Promise.all(requests.map((r) => fonts.load(r.font, r.sample).catch(() => [])))
  return requests.some((r, i) => !before[i] && fonts.check(r.font, r.sample))
}
