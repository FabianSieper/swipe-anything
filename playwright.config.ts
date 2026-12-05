import { defineConfig, devices } from '@playwright/test';

/**
 * The e2e suite runs against the real stack: serve.mjs serves the built app
 * from dist/ AND the data API (the app has no backend of its own). Tests
 * mutate persisted data (swipes write liked/suggested lists), so they run
 * serially and reset the data to the seed snapshots in a beforeEach hook
 * (see e2e/helpers.ts → POST /__test/reset).
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Safari engine — the app supports Safari and Chrome (REQUIREMENTS §8):
      // localStorage persistence, pointer events and the WebGL stage must
      // behave identically here.
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: 'npm run build && node serve.mjs',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});