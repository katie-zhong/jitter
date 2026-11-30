import { Doc, DOC_VERSION } from '@jitter/schema'
import { describe, expect, it } from 'vitest'
import {
  insertHeadline,
  insertImage,
  insertShape,
  insertTextBlock,
  removeNode,
  renameDoc,
  reorder,
  resetOverride,
  resetStoryStyle,
  storyForFrame,
  updateBreakpointWidth,
  updateNode,
  updatePage,
  updateStory,
} from './ops'

const blank = (): Doc =>
  Doc.parse({
    version: DOC_VERSION,
    id: 'd',
    name: 'Blank',
    page: { designWidth: 1200 },
    breakpoints: [{ id: 'phone', name: 'Phone', maxWidth: 600 }],
    nodes: {},
    order: [],
  })

const at = { x: 100, y: 100, w: 400, h: 300 }
const asset = {
  id: 'asset-1',
  name: 'vase.png',
  mime: 'image/png' as const,
  width: 400,
  height: 600,
  src: 'data:image/png;base64,AAAA',
}

/** Every op must leave a doc the schema still accepts. */
const valid = (doc: Doc) => expect(Doc.safeParse(doc).success).toBe(true)

describe('inserting', () => {
  it('adds a text block as a frame plus a threaded story', () => {
    const { doc, id } = insertTextBlock(blank(), at)
    valid(doc)
    expect(doc.nodes[id]?.type).toBe('frame')
    expect(doc.order).toEqual([id])
    expect(storyForFrame(doc, id)?.frames).toEqual([id])
  })

  it('adds headlines, shapes and images on top', () => {
    let doc = blank()
    const h = insertHeadline(doc, at)
    doc = h.doc
    const c = insertShape(doc, 'blob', at)
    doc = c.doc
    const img = insertImage(
      doc,
      asset,
      [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ],
      at,
    )
    doc = img.doc
    valid(doc)
    expect(doc.order).toEqual([h.id, c.id, img.id])
    const node = doc.nodes[img.id]
    expect(node?.type === 'image' && node.wrapShape).toBe('alpha')
    expect(doc.assets['asset-1']?.name).toBe('vase.png')
  })

  it('images without an outline wrap by their box', () => {
    const { doc, id } = insertImage(blank(), asset, null, at)
    const node = doc.nodes[id]
    expect(node?.type === 'image' && node.wrapShape).toBe('box')
  })
})

describe('breakpoint-aware updates', () => {
  it('writes layout and overridable props to the base, or to the breakpoint override', () => {
    const { doc: d0, id } = insertTextBlock(blank(), at)
    const base = updateNode(d0, id, { layout: { x: 120 }, columns: 2 }, null)
    expect(base.nodes[id]).toMatchObject({ columns: 2, layout: { x: 120, y: 100 } })

    const phone = updateNode(
      base,
      id,
      { layout: { x: 20, w: 1160 }, columns: 1, name: 'Body' },
      'phone',
    )
    valid(phone)
    const node = phone.nodes[id]!
    // base untouched for overridable props; name is not overridable so it writes the base
    expect(node).toMatchObject({ columns: 2, name: 'Body', layout: { x: 120, w: 400 } })
    expect(node.overrides?.phone).toEqual({ layout: { x: 20, w: 1160 }, columns: 1 })

    // layout overrides merge field by field
    const again = updateNode(phone, id, { layout: { y: 50 } }, 'phone')
    expect(again.nodes[id]!.overrides?.phone?.layout).toEqual({ x: 20, w: 1160, y: 50 })
  })

  it('resets single overrides and drops empty override objects', () => {
    const { doc: d0, id } = insertShape(blank(), 'circle', at)
    let doc = updateNode(d0, id, { layout: { x: 5 }, fill: '#000' }, 'phone')
    doc = resetOverride(doc, id, 'phone', 'layout', 'x')
    expect(doc.nodes[id]!.overrides?.phone).toEqual({ fill: '#000' })
    doc = resetOverride(doc, id, 'phone', 'fill')
    expect(doc.nodes[id]!.overrides?.phone).toBeUndefined()
    valid(doc)
  })

  it('edits story text on the base and style per breakpoint', () => {
    const { doc: d0, id } = insertTextBlock(blank(), at)
    const story = storyForFrame(d0, id)!
    let doc = updateStory(d0, story.id, { text: 'New text', style: { size: 15 } }, 'phone')
    doc = updateStory(doc, story.id, { style: { color: '#ff0000' } }, null)
    valid(doc)
    const s = doc.stories[story.id]!
    expect(s.text).toBe('New text')
    expect(s.style).toMatchObject({ size: 18, color: '#ff0000' })
    expect(s.overrides?.phone).toEqual({ style: { size: 15 } })
  })

  it('does not mutate the input doc', () => {
    const { doc: d0, id } = insertTextBlock(blank(), at)
    const snapshot = JSON.stringify(d0)
    updateNode(d0, id, { layout: { x: 1 } }, null)
    expect(JSON.stringify(d0)).toBe(snapshot)
  })
})

describe('removing and ordering', () => {
  it('removing a frame deletes its story when no frames are left', () => {
    const { doc: d0, id } = insertTextBlock(blank(), at)
    const doc = removeNode(d0, id)
    valid(doc)
    expect(doc.order).toEqual([])
    expect(Object.keys(doc.stories)).toEqual([])
  })

  it('removing the last image using an asset drops the asset', () => {
    const a = insertImage(blank(), asset, null, at)
    const b = insertImage(a.doc, asset, null, at)
    let doc = removeNode(b.doc, a.id)
    expect(doc.assets['asset-1']).toBeDefined()
    doc = removeNode(doc, b.id)
    expect(doc.assets['asset-1']).toBeUndefined()
    valid(doc)
  })

  it('reorders paint order', () => {
    let doc = blank()
    const ids: string[] = []
    for (const kind of ['circle', 'rect', 'blob'] as const) {
      const r = insertShape(doc, kind, at)
      doc = r.doc
      ids.push(r.id)
    }
    expect(reorder(doc, ids[0]!, 'top').order).toEqual([ids[1], ids[2], ids[0]])
    expect(reorder(doc, ids[2]!, 'down').order).toEqual([ids[0], ids[2], ids[1]])
    expect(reorder(doc, ids[1]!, 'bottom').order).toEqual([ids[1], ids[0], ids[2]])
  })
})

describe('page and document', () => {
  it('updates page settings, breakpoint widths and name; fixed height gets a default', () => {
    let doc = updatePage(blank(), { heightMode: 'fixed', background: '#000000' })
    doc = updateBreakpointWidth(doc, 'phone', 480)
    doc = renameDoc(doc, 'Poster')
    valid(doc)
    expect(doc.page).toMatchObject({ heightMode: 'fixed', height: 900, background: '#000000' })
    expect(doc.breakpoints[0]?.maxWidth).toBe(480)
    expect(doc.name).toBe('Poster')
  })

  it('resets one story style override', () => {
    const { doc: d0, id } = insertTextBlock(blank(), at)
    const sid = storyForFrame(d0, id)!.id
    let doc = updateStory(d0, sid, { style: { size: 15, color: '#111111' } }, 'phone')
    doc = resetStoryStyle(doc, sid, 'phone', 'size')
    expect(doc.stories[sid]!.overrides?.phone).toEqual({ style: { color: '#111111' } })
    doc = resetStoryStyle(doc, sid, 'phone', 'color')
    expect(doc.stories[sid]!.overrides?.phone).toBeUndefined()
    valid(doc)
  })
})
