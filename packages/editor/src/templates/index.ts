import { Doc, DOC_VERSION, type DocInput } from '@jitter/schema'
import { editorial } from './editorial'
import { FISH_OUTLINE, fishAsset, LEAF_OUTLINE, leafAsset } from './silhouettes'

const serif = ['Source Serif 4', 'Georgia', 'serif']
const display = ['Playfair Display', 'Georgia', 'serif']
const grotesk = ['Space Grotesk', 'Helvetica Neue', 'Arial', 'sans-serif']
const BREAKPOINTS = [
  { id: 'tablet', name: 'Tablet', maxWidth: 900 },
  { id: 'phone', name: 'Phone', maxWidth: 600 },
]

const POSTER_TEXT = `Most of what drifts through the ocean is too small to see. Fragments of packaging, threads shed by clothing in the wash, flecks of paint from hulls: they break down, but they do not go away. They travel instead, carried by currents for years, gathering wherever the water slows.

Small animals mistake them for food. Larger animals eat the small ones. The fragments move up the chain the way everything in the sea does, quietly and in bulk, until they turn up in places no one put them.

None of this is new, but it has become easier to measure. Sampling nets that once came back with plankton now come back with confetti, and the counts keep rising. The useful question is no longer whether the fragments are there, but where they collect and what they carry with them.

The answers are slowly getting sharper. Rivers matter more than beaches. Cities matter more than ships. And the most effective fixes start upstream, long before anything reaches the coast, where a single filter can stop what a thousand cleanups cannot.`

const SHAPE_TEXT = `A line of type does not have to run edge to edge. Set inside a circle it bows outward at the middle and draws in at the top and bottom, and the reader feels the shape before reading a word. The text is still just a story flowing line after line; only the region it flows through has changed. Every line here was measured before it was drawn, and every break was chosen so the words sit entirely inside the curve, never clipped, never hyphenated by accident. Resize the page and the circle recomputes its lines at the new size, the same way a column of a newspaper would if a column could be round.`

const imageWrap: DocInput = {
  version: DOC_VERSION,
  id: 'image-wrap',
  name: 'Image-wrap poster',
  lang: 'en',
  page: { designWidth: 1200, background: '#eef5f6', paddingBottom: 64 },
  breakpoints: BREAKPOINTS,
  assets: { [fishAsset.id]: fishAsset, [leafAsset.id]: leafAsset },
  nodes: {
    headline: {
      type: 'fitText',
      id: 'headline',
      name: 'Headline',
      layout: { x: 56, y: 64, w: 560, h: 240, constraintX: 'scale' },
      text: 'Small things travel far',
      style: {
        family: grotesk,
        weight: 700,
        size: 80,
        lineHeight: 80,
        color: '#123542',
        trackingEm: -0.02,
      },
      minSize: 28,
      maxSize: 110,
      lineHeightRatio: 0.95,
      wrap: null,
      overrides: { phone: { layout: { x: 30, w: 1140 }, maxSize: 64 } },
    },
    body: {
      type: 'frame',
      id: 'body',
      name: 'Body',
      layout: { x: 56, y: 300, w: 1088, h: 600, constraintX: 'stretch' },
      columns: 3,
      columnGap: 40,
      minSlotWidth: 96,
      // One side of each silhouette per line, so the text never splits into fragments around a fin.
      wrapMode: 'largest',
      overrides: {
        tablet: { columns: 2 },
        phone: { columns: 1, layout: { x: 20, y: 210, w: 1160 }, wrapMode: 'largest' },
      },
    },
    fish: {
      type: 'image',
      id: 'fish',
      name: 'Fish',
      layout: { x: 650, y: 40, w: 500, h: 300, constraintX: 'scale', constraintY: 'scale' },
      asset: fishAsset.id,
      alt: 'Silhouette of a fish',
      wrapShape: 'alpha',
      hull: FISH_OUTLINE,
      wrap: { padX: 18, padY: 6 },
      overrides: { phone: { layout: { x: 600, y: 1500, w: 600, h: 360 } } },
    },
    leaf: {
      type: 'image',
      id: 'leaf',
      name: 'Leaf',
      layout: {
        x: 444,
        y: 360,
        w: 160,
        h: 213,
        rotation: -24,
        constraintX: 'scale',
        constraintY: 'scale',
      },
      asset: leafAsset.id,
      alt: 'Silhouette of a leaf',
      wrapShape: 'alpha',
      hull: LEAF_OUTLINE,
      wrap: { padX: 16, padY: 6 },
      overrides: { phone: { hidden: true } },
    },
  },
  order: ['headline', 'body', 'fish', 'leaf'],
  stories: {
    main: {
      id: 'main',
      name: 'Body copy',
      text: POSTER_TEXT,
      style: { family: serif, size: 18, lineHeight: 29, color: '#1d3640' },
      paragraphSpacing: 14,
      frames: ['body'],
      overflow: 'grow',
      slot: 'body',
      overrides: { phone: { style: { size: 17, lineHeight: 27 } } },
    },
  },
}

const textInShape: DocInput = {
  version: DOC_VERSION,
  id: 'text-in-shape',
  name: 'Text in a shape',
  lang: 'en',
  page: { designWidth: 1200, background: '#14222a', paddingBottom: 80 },
  breakpoints: BREAKPOINTS,
  nodes: {
    headline: {
      type: 'fitText',
      id: 'headline',
      name: 'Headline',
      layout: { x: 160, y: 56, w: 880, h: 150, constraintX: 'scale' },
      text: 'The shape of a paragraph',
      style: { family: display, weight: 800, size: 80, lineHeight: 80, color: '#f2ede4' },
      minSize: 28,
      maxSize: 96,
      lineHeightRatio: 1,
    },
    circle: {
      type: 'frame',
      id: 'circle',
      name: 'Circle text',
      layout: { x: 300, y: 240, w: 600, h: 600, constraintX: 'scale', constraintY: 'scale' },
      shape: { kind: 'ellipse' },
      minSlotWidth: 30,
      overrides: { phone: { layout: { x: 30, w: 1140, h: 1140 } } },
    },
  },
  order: ['headline', 'circle'],
  stories: {
    main: {
      id: 'main',
      name: 'Circle copy',
      text: SHAPE_TEXT,
      style: { family: serif, size: 24, lineHeight: 34, color: '#f2ede4' },
      frames: ['circle'],
      overflow: 'clip',
      overrides: { phone: { style: { size: 21, lineHeight: 29 } } },
    },
  },
}

const blank: DocInput = {
  version: DOC_VERSION,
  id: 'untitled',
  name: 'Untitled',
  lang: 'en',
  page: { designWidth: 1200, background: '#fbfaf7' },
  breakpoints: BREAKPOINTS,
  nodes: {},
  order: [],
}

export interface Template {
  id: string
  label: string
  description: string
  build: () => Doc
}

export const TEMPLATES: Template[] = [
  {
    id: 'editorial',
    label: 'Editorial spread',
    description: 'Fitted headline, three balanced columns, shapes to drag around.',
    build: () => Doc.parse(structuredClone(editorial)),
  },
  {
    id: 'image-wrap',
    label: 'Image-wrap poster',
    description: 'Text that wraps around transparent images by their outline.',
    build: () => Doc.parse(structuredClone(imageWrap)),
  },
  {
    id: 'text-in-shape',
    label: 'Text in a shape',
    description: 'A story set inside a circle instead of a column.',
    build: () => Doc.parse(structuredClone(textInShape)),
  },
  {
    id: 'blank',
    label: 'Blank page',
    description: 'An empty 1200px page with tablet and phone breakpoints.',
    build: () => Doc.parse(structuredClone(blank)),
  },
]
