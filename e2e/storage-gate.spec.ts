/**
 * E2E tests — the storage gate (R4, D84; REQUIREMENTS §2 item 6): the
 * pre-boot check replaces the app with a full-screen card when the
 * browser blocks or hangs storage, so the app never boots into a
 * silently broken state.
 *
 * The failures are shadowed via addInitScript — the script runs before
 * any page code, exactly like a real blocked-storage environment would.
 * The hang case may reach the card via the 5 s timeout OR via idb's own
 * error handling of the stubbed request (both are the gate's job: the
 * card must appear); the unit test pins the timeout race itself.
 */

import { test, expect, Page } from '@playwright/test';

/** Shadows window.indexedDB with the given source before any app code. */
function shadowIndexedDB(page: Page, source: string): Promise<void> {
  return page.addInitScript(
    `Object.defineProperty(window, 'indexedDB', { value: ${source}, configurable: true });`,
  );
}

test.describe('Storage gate', () => {
  test.use({ locale: 'en-US' });

  test('a missing IndexedDB shows the gate card and focuses the retry', async ({ page }) => {
    await shadowIndexedDB(page, 'undefined');
    await page.goto('/');

    await expect(page.locator('.gate-card h1')).toHaveText('Storage unavailable', {
      timeout: 15_000,
    });
    await expect(page.locator('.gate-card button')).toBeFocused();
    // The app itself never boots — no start screen behind the card.
    await expect(page.locator('.mode-select')).toHaveCount(0);
  });

  test('a throwing database open shows the gate card', async ({ page }) => {
    await shadowIndexedDB(page, "{ open: () => { throw new Error('storage blocked'); } }");
    await page.goto('/');
    await expect(page.locator('.gate-card h1')).toBeVisible({ timeout: 15_000 });
  });

  test('a hanging open lands on the gate card', async ({ page }) => {
    // An IDBOpenDBRequest surface that never fires an event — the wrapped
    // open stays pending; the gate's timeout must declare the failure.
    await shadowIndexedDB(
      page,
      `{ open: () => { const req = {}; req.addEventListener = () => {}; req.removeEventListener = () => {}; return req; } }`,
    );
    await page.goto('/');
    // Generous budget: the production timeout is 5 s (plus the boot itself).
    await expect(page.locator('.gate-card h1')).toBeVisible({ timeout: 20_000 });
  });

  test('blocked localStorage shows the gate card even with a healthy database', async ({
    page,
  }) => {
    // The private-browsing shape: localStorage writes throw while
    // indexedDB works — the strict probe must still fail the gate.
    await page.addInitScript(() => {
      const real = window.localStorage;
      Object.defineProperty(window, 'localStorage', {
        value: {
          getItem: (key: string) => real.getItem(key),
          setItem: () => {
            throw new Error('storage is disabled');
          },
          removeItem: (key: string) => real.removeItem(key),
        },
        configurable: true,
      });
    });
    await page.goto('/');
    await expect(page.locator('.gate-card h1')).toBeVisible({ timeout: 15_000 });
  });

  test('the retry button reloads and re-runs the gate', async ({ page }) => {
    await shadowIndexedDB(page, 'undefined');
    let navigations = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations++;
    });
    await page.goto('/');
    await expect(page.locator('.gate-card h1')).toBeVisible({ timeout: 15_000 });

    await page.locator('.gate-card button').click();
    // The reload re-runs the init script — the gate fails again. Wait for
    // the navigation, then for the fresh card, so the assertion cannot
    // pass on the pre-reload DOM.
    await expect.poll(() => navigations).toBeGreaterThanOrEqual(2);
    await expect(page.locator('.gate-card h1')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Storage gate — non-English browser', () => {
  // R7 (D89): the app is English-only — the card does not follow the
  // browser language anymore (the old German table is gone).
  test.use({ locale: 'de-DE' });

  test('the card stays English', async ({ page }) => {
    await shadowIndexedDB(page, 'undefined');
    await page.goto('/');
    await expect(page.locator('.gate-card h1')).toHaveText('Storage unavailable', {
      timeout: 15_000,
    });
    await expect(page.locator('.gate-card button')).toHaveText('Try again');
  });
});