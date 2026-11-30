import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Perf gate (SPEC §8). Runs the reference scene in headless Chromium and fails over budget.
export default defineConfig({
  test: {
    include: ['bench/**/*.bench.test.ts'],
    testTimeout: 120_000,
    silent: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
})
