import { defineConfig } from 'vitest/config'

// Document operations and the store are pure and run in Node. Stage interactions are covered by the
// apps/web Playwright end-to-end test.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})
