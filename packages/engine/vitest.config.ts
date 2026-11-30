import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Pure modules (geometry, resolve) run in Node. Anything that touches Pretext needs a real Canvas,
// so `*.browser.test.ts` runs in headless Chromium.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.browser.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'browser',
          include: ['src/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
})
