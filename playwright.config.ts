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
 *
 * Split into two groups (E2E runtime optimization):
 * - `api` — the agent-*.spec files. They share the server's data files
 *   (the management endpoints wipe whole categories; POST /__test/reset
 *   restores them), so they run SERIALLY in one project. HTTP behaviour
 *   is browser-independent, so one browser project suffices — the
 *   app-facing tests cover both engines below. The name is the contract:
 *   a new agent-*.spec.ts file joins this serial group — give
 *   app-facing specs any other name.
 * - `chromium` + `webkit` — everything else. Every test gets a fresh
 *   browser context (fresh IndexedDB) and never touches server state,
 *   so the files run in PARALLEL (the npm scripts raise --workers;
 *   the config default stays serial for a bare `playwright test`).
 *
 * Run via `npm run test:e2e` (api serial → app parallel). The two
 * invocations each manage the webServer lifecycle (build + serve — the
 * Angular build runs twice, the accepted price of self-contained
 * invocations). The api run reports to the console only (--reporter=list)
 * so the app run's HTML report cannot overwrite it.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Safe default: a bare `playwright test` stays serial (the api group's
  // shared server fixtures forbid parallelism). The app-group npm script
  // overrides this with --workers.
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'api',
      testMatch: '**/agent*.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      testIgnore: '**/agent*.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Safari engine — the app supports Safari and Chrome (REQUIREMENTS §8):
      // localStorage persistence, pointer events and the WebGL stage must
      // behave identically here.
      name: 'webkit',
      testIgnore: '**/agent*.spec.ts',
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