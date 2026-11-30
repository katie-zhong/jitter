import { describe, expect, it } from 'vitest'
import { DOC_VERSION } from '../version'
import { migrateDoc } from './index'

/** A doc exactly as version 1 stored it (no `assets`). */
const v1 = {
  version: 1,
  id: 'old',
  name: 'Saved before images',
  page: { designWidth: 1000 },
  nodes: {
    a: { type: 'frame', id: 'a', layout: { x: 0, y: 0, w: 900, h: 300 } },
  },
  order: ['a'],
  stories: {
    s: {
      id: 's',
      text: 'Hello',
      style: { family: ['Inter', 'sans-serif'], size: 16, lineHeight: 24 },
      frames: ['a'],
    },
  },
}

describe('migrations', () => {
  it('upgrades a version 1 doc to the current version', () => {
    const doc = migrateDoc(structuredClone(v1))
    expect(doc.version).toBe(DOC_VERSION)
    expect(doc.assets).toEqual({})
    expect(doc.stories.s?.text).toBe('Hello')
  })

  it('does not mutate the input', () => {
    const raw = structuredClone(v1)
    migrateDoc(raw)
    expect(raw).toEqual(v1)
  })
})
