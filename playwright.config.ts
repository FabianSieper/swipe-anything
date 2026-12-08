import { defineConfig, devices } from '@playwright/test';

/**
 * The e2e suite runs against the real stack: serve.mjs serves the built
 * app from dist/ — purely static since R5 (no API, no data files).
 *
 * Browser-only: the app keeps ALL user data in the browser (IndexedDB) —
 * a fresh Playwright context is a fresh, EMPTY database (D73 — no
 * auto-seed), so app-facing specs inject the seed-equivalent fixtures
 * (injectFixturePools) or shape pools through the IDB helpers (injectPool
 * / clearPools / readSection in e2e/helpers.ts). The app makes no
 * external requests of its own (R7 Phase A, D88 — the Scryfall lookup is
 * gone); specs that inject image URLs answer them through data URLs or
 * route mocks, so the suite stays hermetic.
 *
 * Every test gets a fresh browser context (fresh IndexedDB) and never
 * touches shared state, so the spec files run in PARALLEL across the two
 * engine projects (the npm scripts raise --workers; the config default
 * stays serial for a bare `playwright test`). Run via `npm run test:e2e`.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Safe default: a bare `playwright test` stays serial. The app npm
  // script overrides this with --workers.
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