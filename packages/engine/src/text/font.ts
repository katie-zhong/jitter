import { GENERIC_FAMILIES, type TextCase, type TextStyle } from '@jitter/schema'

const GENERIC = new Set<string>(GENERIC_FAMILIES)

/** CSS/canvas font shorthand for a style at a given size, e.g. `italic 700 18px "Source Serif 4", Georgia, serif`. */
export function fontString(
  style: Pick<TextStyle, 'family' | 'weight' | 'italic'>,
  size: number,
): string {
  const families = style.family
    .map((f) => (GENERIC.has(f.toLowerCase()) ? f : `"${f.replace(/["\\]/g, '')}"`))
    .join(', ')
  return `${style.italic ? 'italic ' : ''}${style.weight} ${size}px ${families}`
}

/**
 * Applies the case transform to the text itself. Pretext doesn't model CSS `text-transform`, so the
 * painted and measured string must be the transformed one.
 */
export function applyCase(text: string, textCase: TextCase, lang: string): string {
  switch (textCase) {
    case 'upper':
      return text.toLocaleUpperCase(lang)
    case 'lower':
      return text.toLocaleLowerCase(lang)
    case 'none':
      return text
  }
}

/** Splits story text into paragraphs (blank-line or newline separated), trimming each. */
export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
}
