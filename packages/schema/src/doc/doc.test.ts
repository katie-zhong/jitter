import { describe, expect, it } from 'vitest'
import { Doc, type DocInput } from './doc'
import { DocVersionError, migrateDoc } from './migrations'
import { DOC_VERSION } from './version'

const style = { family: ['Inter', 'sans-serif'], size: 18, lineHeight: 28 }

function minimalDoc(): DocInput {
  return {
    version: DOC_VERSION,
    id: 'doc1',
    name: 'Test',
    page: { designWidth: 1200 },
    breakpoints: [{ id: 'phone', name: 'Phone', maxWidth: 600 }],
    nodes: {
      body: {
        type: 'frame',
        id: 'body',
        layout: { x: 40, y: 40, w: 1120, h: 800, constraintX: 'stretch' },
        columns: 3,
        overrides: { phone: { columns: 1 } },
      },
      orb: {
        type: 'obstacle',
        id: 'orb',
        layout: { x: 400, y: 200, w: 160, h: 160 },
        shape: { kind: 'ellipse' },
      },
    },
    order: ['body', 'orb'],
    stories: { main: { id: 'main', text: 'Hello world.', style, frames: ['body'] } },
  }
}

describe('Doc schema', () => {
  it('parses a minimal doc and fills defaults', () => {
    const doc = Doc.parse(minimalDoc())
    expect(doc.page.heightMode).toBe('content')
    expect(doc.lang).toBe('en')
    const body = doc.nodes.body
    expect(body?.type === 'frame' && body.columnGap).toBe(24)
    expect(doc.stories.main?.style.weight).toBe(400)
    expect(doc.stories.main?.overflow).toBe('grow')
  })

  it('rejects system-ui and generic-first font stacks', () => {
    for (const family of [['system-ui'], ['serif', 'Inter'], ['Inter', '-apple-system']]) {
      const input = minimalDoc()
      input.stories = {
        main: { id: 'main', text: 'x', style: { ...style, family }, frames: ['body'] },
      }
      expect(Doc.safeParse(input).success).toBe(false)
    }
  })

  it('rejects inconsistent references', () => {
    const missingFromOrder = minimalDoc()
    missingFromOrder.order = ['body']
    expect(Doc.safeParse(missingFromOrder).success).toBe(false)

    const unknownBreakpoint = minimalDoc()
    unknownBreakpoint.breakpoints = []
    expect(Doc.safeParse(unknownBreakpoint).success).toBe(false)

    const threadsObstacle = minimalDoc()
    threadsObstacle.stories = { main: { id: 'main', text: 'x', style, frames: ['orb'] } }
    expect(Doc.safeParse(threadsObstacle).success).toBe(false)

    const doubleThreaded = minimalDoc()
    doubleThreaded.stories = {
      a: { id: 'a', text: 'x', style, frames: ['body'] },
      b: { id: 'b', text: 'y', style, frames: ['body'] },
    }
    expect(Doc.safeParse(doubleThreaded).success).toBe(false)
  })

  it('keeps overrides sparse: no defaults are filled into patches', () => {
    const input = minimalDoc()
    input.nodes.orb = {
      type: 'obstacle',
      id: 'orb',
      layout: { x: 400, y: 200, w: 160, h: 160, constraintX: 'scale' },
      shape: { kind: 'ellipse' },
      overrides: { phone: { layout: { w: 240 } } },
    }
    input.stories = {
      main: {
        id: 'main',
        text: 'x',
        style: { ...style, color: '#2b2824' },
        frames: ['body'],
        overrides: { phone: { style: { size: 15 } } },
      },
    }
    const doc = Doc.parse(input)
    expect(doc.nodes.orb?.overrides?.phone).toEqual({ layout: { w: 240 } })
    expect(doc.nodes.body?.overrides?.phone).toEqual({ columns: 1 })
    expect(doc.stories.main?.overrides?.phone).toEqual({ style: { size: 15 } })
  })

  it('parses image nodes against the asset table', () => {
    const asset = {
      id: 'img1',
      name: 'vase.png',
      mime: 'image/png',
      width: 400,
      height: 600,
      src: 'data:image/png;base64,AAAA',
    }
    const image = {
      type: 'image',
      id: 'pic',
      layout: { x: 0, y: 0, w: 200, h: 300 },
      asset: 'img1',
    }
    const ok = minimalDoc()
    ok.nodes.pic = image as never
    ok.order = [...ok.order, 'pic']
    ok.assets = { img1: asset as never }
    const doc = Doc.parse(ok)
    const pic = doc.nodes.pic
    expect(pic?.type === 'image' && [pic.fit, pic.wrapShape, pic.hull, pic.wrap]).toEqual([
      'contain',
      'box',
      null,
      { padX: 16, padY: 6 },
    ])

    const missing = { ...ok, assets: {} }
    expect(Doc.safeParse(missing).success).toBe(false)

    const badSrc = { ...ok, assets: { img1: { ...asset, src: 'javascript:alert(1)' } as never } }
    expect(Doc.safeParse(badSrc).success).toBe(false)
  })

  it('rejects unknown properties (strict)', () => {
    const input = minimalDoc() as unknown as Record<string, unknown>
    input.extra = true
    expect(Doc.safeParse(input).success).toBe(false)
  })
})

describe('migrateDoc', () => {
  it('passes a current-version doc through', () => {
    expect(migrateDoc(minimalDoc()).id).toBe('doc1')
  })

  it('refuses docs without a version, or from a newer build', () => {
    const { version: _version, ...unversioned } = minimalDoc()
    expect(() => migrateDoc(unversioned)).toThrow(DocVersionError)
    expect(() => migrateDoc({ ...minimalDoc(), version: DOC_VERSION + 1 })).toThrow(DocVersionError)
    expect(() => migrateDoc('nope')).toThrow(DocVersionError)
  })
})
