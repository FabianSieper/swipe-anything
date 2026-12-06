import { defineConfig, devices } from '@playwright/test';

/**
 * The e2e suite runs against the real stack: serve.mjs serves the built
 * app from dist/ AND the still-live server contract (until R5).
 *
 * Browser-only (R1b): the app keeps ALL user data in the browser
 * (IndexedDB) — a fresh Playwright context is a fresh, EMPTY database
 * (D73 — no auto-seed), so app-facing specs inject the seed-equivalent
 * fixtures (injectFixturePools) or shape pools through the IDB helpers
 * (injectPool / clearPools / readSection in e2e/helpers.ts); the server
 * data reset (POST /__test/reset) is kept ONLY for the pure-API specs.
 * Tests still run serially (shared dev server, shared server fixtures).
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