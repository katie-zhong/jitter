import { readFileSync, readdirSync } from 'node:fs'
import { migrateDoc } from '@jitter/schema'
import { describe, expect, it } from 'vitest'

const dir = new URL('../public/docs/', import.meta.url)

describe('playground docs', () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    it(`${file} is a valid current-version doc`, () => {
      const doc = migrateDoc(JSON.parse(readFileSync(new URL(file, dir), 'utf8')))
      expect(doc.order.length).toBeGreaterThan(0)
    })
  }
})
