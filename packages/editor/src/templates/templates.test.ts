import { Doc } from '@jitter/schema'
import { describe, expect, it } from 'vitest'
import { TEMPLATES } from './index'

describe('templates', () => {
  for (const t of TEMPLATES) {
    it(`${t.label} builds a valid doc each time`, () => {
      const a = t.build()
      const b = t.build()
      expect(Doc.safeParse(a).success).toBe(true)
      expect(a).not.toBe(b)
    })
  }
})
