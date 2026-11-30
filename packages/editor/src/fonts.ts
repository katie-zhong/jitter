/**
 * MVP1 font presets (the searchable Google Fonts picker comes in MVP2). Each preset is a full named
 * stack (Pretext can't measure generic families reliably) with the weights it loads.
 */
export interface FontPreset {
  label: string
  family: string[]
  weights: number[]
  italic: boolean
  /** Google Fonts CSS2 family spec. */
  google: string
}

export const FONT_PRESETS: FontPreset[] = [
  {
    label: 'Source Serif 4',
    family: ['Source Serif 4', 'Georgia', 'serif'],
    weights: [400, 600, 700],
    italic: true,
    google: 'Source+Serif+4:ital,wght@0,400;0,600;0,700;1,400',
  },
  {
    label: 'Playfair Display',
    family: ['Playfair Display', 'Georgia', 'serif'],
    weights: [400, 700, 800, 900],
    italic: true,
    google: 'Playfair+Display:ital,wght@0,400;0,700;0,800;0,900;1,400',
  },
  {
    label: 'Fraunces',
    family: ['Fraunces', 'Georgia', 'serif'],
    weights: [400, 700, 900],
    italic: true,
    google: 'Fraunces:ital,wght@0,400;0,700;0,900;1,400',
  },
  {
    label: 'DM Serif Display',
    family: ['DM Serif Display', 'Georgia', 'serif'],
    weights: [400],
    italic: true,
    google: 'DM+Serif+Display:ital@0;1',
  },
  {
    label: 'Inter',
    family: ['Inter', 'Helvetica Neue', 'Arial', 'sans-serif'],
    weights: [400, 600, 800],
    italic: false,
    google: 'Inter:wght@400;600;800',
  },
  {
    label: 'Space Grotesk',
    family: ['Space Grotesk', 'Helvetica Neue', 'Arial', 'sans-serif'],
    weights: [400, 700],
    italic: false,
    google: 'Space+Grotesk:wght@400;700',
  },
  {
    label: 'Archivo Black',
    family: ['Archivo Black', 'Arial Black', 'sans-serif'],
    weights: [400],
    italic: false,
    google: 'Archivo+Black',
  },
  {
    label: 'IBM Plex Mono',
    family: ['IBM Plex Mono', 'Courier New', 'monospace'],
    weights: [400, 600],
    italic: true,
    google: 'IBM+Plex+Mono:ital,wght@0,400;0,600;1,400',
  },
]

export function presetFor(family: readonly string[]): FontPreset | undefined {
  return FONT_PRESETS.find((p) => p.family[0] === family[0])
}

/** Adds one stylesheet link for every preset (idempotent). Faces only download once text uses them. */
export function ensureFontStylesheet(doc: Document = document): void {
  if (doc.querySelector('link[data-jitter-fonts]') !== null) return
  const href = `https://fonts.googleapis.com/css2?${FONT_PRESETS.map((p) => `family=${p.google}`).join('&')}&display=swap`
  const link = Object.assign(doc.createElement('link'), { rel: 'stylesheet', href })
  link.dataset.jitterFonts = ''
  doc.head.append(link)
}
