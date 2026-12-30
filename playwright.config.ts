import { defineConfig, devices } from '@playwright/test'

// End-to-end tests: a phone-size browser taps through the built app
// (npm run test:e2e). The unit tests are separate: npm test.

const PORT = 4179

export default defineConfig({
  testDir: 'tests-e2e',
  testMatch: '*.e2e.ts',
  outputDir: 'tests-e2e/results',
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  // A test that passes on the second try is reported as "flaky", not hidden.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://localhost:${PORT}`,
    // Skips the opening animation. slow-internet.e2e.ts plays it.
    contextOptions: { reducedMotion: 'reduce' },
    screenshot: 'only-on-failure',
    // A missing button fails here, not at the end of the whole test's 30 s.
    actionTimeout: 8000,
  },
  webServer: {
    command: `npm run build -- --outDir node_modules/.cache/e2e-dist && npm run preview -- --outDir node_modules/.cache/e2e-dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
    env: {
      // Sync is in the build, like on the live site, but points at nothing:
      // app.ts decides how that server behaves. The others stay off, so a test
      // can never reach a real service, even with a .env.local.
      VITE_DEXIE_CLOUD_URL: 'https://sync.coast.test',
      VITE_CALENDAR_FEED_URL: '',
      VITE_PUSH_URL: '',
      VITE_VAPID_PUBLIC_KEY: '',
    },
  },
})
