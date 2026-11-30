import { Doc, DOC_VERSION } from '@jitter/schema'

/**
 * SPEC §8 reference scene: 3 columns, 6 obstacles (2 ellipses, 2 rects, 2 polygons), a 2,000-word
 * story in content (grow) mode. `t` moves the obstacles, as a drag or animation would.
 */
export const REFERENCE_WIDTH = 1200
export const REFERENCE_FONT = { family: ['Inter', 'sans-serif'], size: 18, lineHeight: 28 }

const VOCAB =
  'layout measure glyph column orb text line break width font paragraph reflow canvas browser obstacle region slot cursor thread frame story band interval prepare arithmetic segment grapheme kerning page spread headline'.split(
    ' ',
  )

export function referenceText(wordCount = 2000, paragraphs = 12): string {
  let seed = 7
  const words: string[] = []
  for (let i = 0; i < wordCount; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    let w = VOCAB[seed % VOCAB.length]!
    if (i % 17 === 0) w = w[0]!.toUpperCase() + w.slice(1)
    words.push(w)
  }
  const per = Math.ceil(wordCount / paragraphs)
  const out: string[] = []
  for (let p = 0; p < paragraphs; p++) out.push(`${words.slice(p * per, (p + 1) * per).join(' ')}.`)
  return out.join('\n\n')
}

const TEXT = referenceText()

// A 40-vertex blob and a 10-point star, normalized to their boxes.
const blob: [number, number][] = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2
  const r = 0.38 + 0.1 * Math.sin(a * 3) + 0.04 * Math.cos(a * 7)
  return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]
})
const star: [number, number][] = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2
  const r = i % 2 === 0 ? 0.5 : 0.22
  return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]
})

export function referenceScene(t: number): Doc {
  const wave = (phase: number, amp: number) => Math.sin(t * 0.05 + phase) * amp
  return Doc.parse({
    version: DOC_VERSION,
    id: 'reference',
    name: 'Reference scene',
    page: { designWidth: REFERENCE_WIDTH },
    nodes: {
      body: {
        type: 'frame',
        id: 'body',
        layout: { x: 48, y: 48, w: 1104, h: 400 },
        columns: 3,
        columnGap: 40,
      },
      o1: {
        type: 'obstacle',
        id: 'o1',
        layout: { x: 250 + wave(0, 120), y: 200 + wave(1, 80), w: 180, h: 180 },
        shape: { kind: 'ellipse' },
        fill: '#e4572e',
      },
      o2: {
        type: 'obstacle',
        id: 'o2',
        layout: { x: 800 + wave(2, 150), y: 600 + wave(3, 120), w: 140, h: 220 },
        shape: { kind: 'ellipse' },
        fill: '#17bebb',
      },
      o3: {
        type: 'obstacle',
        id: 'o3',
        layout: { x: 520 + wave(4, 60), y: 900 + wave(5, 100), w: 220, h: 120 },
        shape: { kind: 'rect' },
        fill: '#ffc914',
      },
      o4: {
        type: 'obstacle',
        id: 'o4',
        layout: { x: 100, y: 1300 + wave(6, 150), w: 160, h: 90, rotation: 15 + wave(0, 20) },
        shape: { kind: 'rect' },
        fill: '#2e282a',
      },
      o5: {
        type: 'obstacle',
        id: 'o5',
        layout: { x: 900 + wave(1, 100), y: 1100 + wave(2, 120), w: 240, h: 240 },
        shape: { kind: 'polygon', rings: [blob] },
        fill: '#76b041',
      },
      o6: {
        type: 'obstacle',
        id: 'o6',
        layout: { x: 400 + wave(3, 200), y: 1600 + wave(4, 80), w: 200, h: 200, rotation: t },
        shape: { kind: 'polygon', rings: [star] },
        fill: '#7d5ba6',
      },
    },
    order: ['body', 'o1', 'o2', 'o3', 'o4', 'o5', 'o6'],
    stories: {
      main: {
        id: 'main',
        text: TEXT,
        style: REFERENCE_FONT,
        paragraphSpacing: 12,
        frames: ['body'],
      },
    },
  })
}

export interface Percentiles {
  p50: number
  p95: number
  max: number
}

export function percentiles(samples: number[]): Percentiles {
  const s = [...samples].sort((a, b) => a - b)
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]!
  return { p50: at(0.5), p95: at(0.95), max: s[s.length - 1]! }
}

/**
 * Runs `round` several times and returns the round with the median p95. Single-round p95 on shared
 * CI machines flaps with GC pauses and scheduler noise; the median round is stable without loosening
 * the budget itself.
 */
export function medianRound(rounds: Percentiles[]): Percentiles {
  return [...rounds].sort((a, b) => a.p95 - b.p95)[rounds.length >> 1]!
}

/** SPEC §8 budgets, ms (mid-range laptop). */
export const BUDGET = { layoutP95: 4, commitP95: 4 }
