import { defineConfig, devices } from '@playwright/test'

const PORT = 3100

// End-to-end tests run against a production build (`pnpm build` first; `test:e2e` does both).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}/editor`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
