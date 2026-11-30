import type { DocInput } from '@jitter/schema'

/** Editorial spread: fitted headline, three balanced columns, shapes the text wraps around. */
export const editorial: DocInput = {
  version: 2 as const,
  id: 'editorial',
  name: 'Editorial spread',
  lang: 'en',
  page: {
    designWidth: 1200,
    heightMode: 'content',
    paddingBottom: 64,
    background: '#fbfaf7',
  },
  breakpoints: [
    {
      id: 'tablet',
      name: 'Tablet',
      maxWidth: 900,
    },
    {
      id: 'phone',
      name: 'Phone',
      maxWidth: 600,
    },
  ],
  nodes: {
    headline: {
      type: 'fitText',
      id: 'headline',
      name: 'Headline',
      layout: {
        x: 56,
        y: 48,
        w: 1088,
        h: 230,
        constraintX: 'stretch',
      },
      text: 'Text that makes room for everything else',
      style: {
        family: ['Playfair Display', 'Georgia', 'serif'],
        weight: 800,
        size: 96,
        lineHeight: 96,
        trackingEm: -0.01,
        color: '#1d1b18',
      },
      minSize: 28,
      maxSize: 104,
      lineHeightRatio: 0.98,
      wrap: {
        padX: 0,
        padY: 24,
      },
      overrides: {
        phone: {
          maxSize: 52,
          layout: {
            x: 20,
            w: 1160,
          },
        },
      },
    },
    body: {
      type: 'frame',
      id: 'body',
      name: 'Body',
      layout: {
        x: 56,
        y: 48,
        w: 1088,
        h: 600,
        constraintX: 'stretch',
      },
      columns: 3,
      columnGap: 40,
      minSlotWidth: 60,
      overrides: {
        tablet: {
          columns: 2,
          columnGap: 32,
          layout: {
            x: 40,
            w: 1120,
          },
        },
        phone: {
          columns: 1,
          layout: {
            x: 20,
            w: 1160,
          },
          wrapMode: 'largest',
        },
      },
    },
    'orb-red': {
      type: 'obstacle',
      id: 'orb-red',
      name: 'Red orb',
      layout: {
        x: 300,
        y: 420,
        w: 190,
        h: 190,
        constraintX: 'scale',
        constraintY: 'scale',
      },
      shape: {
        kind: 'ellipse',
      },
      fill: '#e4572e',
      wrap: {
        padX: 16,
        padY: 6,
      },
      overrides: {
        phone: {
          layout: {
            w: 330,
            h: 330,
            x: 700,
            y: 1650,
          },
        },
      },
    },
    'orb-teal': {
      type: 'obstacle',
      id: 'orb-teal',
      name: 'Teal orb',
      layout: {
        x: 860,
        y: 700,
        w: 150,
        h: 150,
        constraintX: 'scale',
        constraintY: 'scale',
      },
      shape: {
        kind: 'ellipse',
      },
      fill: '#17bebb',
      wrap: {
        padX: 16,
        padY: 6,
      },
      overrides: {
        phone: {
          hidden: true,
        },
      },
    },
    blob: {
      type: 'obstacle',
      id: 'blob',
      name: 'Blob',
      layout: {
        x: 560,
        y: 980,
        w: 230,
        h: 200,
        rotation: -12,
        constraintX: 'scale',
        constraintY: 'scale',
      },
      shape: {
        kind: 'polygon',
        rings: [
          [
            [0.12, 0.3],
            [0.35, 0.05],
            [0.62, 0.12],
            [0.92, 0.08],
            [0.98, 0.45],
            [0.8, 0.72],
            [0.88, 0.95],
            [0.5, 0.88],
            [0.2, 0.98],
            [0.04, 0.7],
          ],
        ],
      },
      fill: '#ffc914',
      wrap: {
        padX: 14,
        padY: 6,
      },
      overrides: {
        phone: {
          layout: {
            w: 420,
            h: 360,
            x: 60,
            y: 3100,
          },
        },
      },
    },
    'quote-block': {
      type: 'obstacle',
      id: 'quote-block',
      name: 'Pull-quote placeholder',
      layout: {
        x: 56,
        y: 1240,
        w: 330,
        h: 150,
        constraintX: 'scale',
        constraintY: 'scale',
      },
      shape: {
        kind: 'rect',
      },
      fill: '#ece7dd',
      wrap: {
        padX: 20,
        padY: 10,
      },
      overrides: {
        phone: {
          hidden: true,
        },
      },
    },
  },
  order: ['headline', 'body', 'quote-block', 'orb-red', 'orb-teal', 'blob'],
  stories: {
    main: {
      id: 'main',
      name: 'Body copy',
      text: "For most of its history the web has treated text as something that happens to a page rather than something that shapes it. You pour words into a box, the browser decides where each line breaks, and only afterwards can you ask how tall the result turned out to be. Every question about text arrives too late to change the answer.\n\nPrint designers never worked that way. A magazine spread is negotiated: the photograph pushes the column aside, the headline earns its size from the width it is given, a pull quote interrupts the flow and the paragraph closes around it without complaint. Type and image share the page as equals, and the layout is the record of that conversation.\n\nWhat changes when measuring text becomes cheap? If a paragraph can be laid out in a fraction of a millisecond, with no trip through the document and no reflow, then layout stops being a one-time verdict and becomes a material you can push on. Drag a circle across a column and the lines part around it on every frame. Narrow the window and the headline finds a new size that still fits.\n\nThis page is built from a single JSON document. The headline is a fitted block that searches for the largest size at which its words fit without breaking. The body is one story threaded through a frame with three columns, and the frame grows until the story ends, with its columns balanced. The coloured shapes are obstacles; each one carves its silhouette out of every line it touches, with a little padding so the text can breathe.\n\nNone of the line breaks on this page were decided by the browser. Each one was computed in advance, line by line, using the browser's own font engine to measure the words, and then painted at an exact position. That is what makes it possible to wrap text around a shape that is not a rectangle, to flow a story from one region into the next, and to do it again sixty times a second while something moves.\n\nResize the page and watch the layout change its mind. Below the tablet breakpoint the body drops to two columns and the shapes shrink; on a phone it becomes a single column and one of the shapes steps aside. Those are not separate designs. They are small, explicit overrides layered on one base layout, so the page you edit is the page you ship.\n\nThere is more to build. Real pull quotes, drop caps and images that wrap by their own outlines come next, along with type that colours itself from a photograph and letters that travel along a curve. Each of those is a new kind of node or behaviour on top of the same small engine: measure once, lay out often, and only touch what changed.",
      style: {
        family: ['Source Serif 4', 'Georgia', 'serif'],
        weight: 400,
        size: 18,
        lineHeight: 29,
        color: '#2b2824',
      },
      paragraphSpacing: 14,
      frames: ['body'],
      overflow: 'grow',
      slot: 'body',
      overrides: {
        phone: {
          style: {
            size: 17,
            lineHeight: 27,
          },
        },
      },
    },
  },
  assets: {},
}
