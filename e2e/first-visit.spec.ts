/**
 * E2E tests — the first-visit how-to card (REQUIREMENTS.md §2): when no
 * category pool carries a single item, the start screen shows a minimalist
 * how-to card instead of the category tiles; the app is inert until a pool
 * is filled again (reload brings the normal start screen back).
 *
 * Browser-only (R1b): the pools live in the browser database (IndexedDB) —
 * the tests empty/fill them via clearPools/injectPool, always AFTER the
 * first boot (the database must exist before the versionless helper open
 * would poison it, F2-B).
 */

import { test, expect } from '@playwright/test';
import { clearPools, injectPool } from './helpers';

test.describe('First-visit how-to', () => {
  test('how-to replaces the tiles only while every pool is empty', async ({ page }) => {
    // Seeded state (a fresh context auto-seeds the browser database): the
    // normal category select. A COLD boot imports the seed assets on the
    // way — the budget matches openApp's, not the 5 s expect default.
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.howto-card')).toHaveCount(0);

    // Empty every pool in the browser database → reload → the how-to card
    // replaces the tiles. The seed marker stays, so the reload must NOT
    // re-import the seed into the emptied pools (No-Seed mode).
    await clearPools(page);
    await page.reload();
    const howto = page.locator('.howto-card');
    await expect(howto).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.mode-option')).toHaveCount(0);
    // The card points at the agent contract, and the empty-pool load error
    // must not steal the screen (the how-to IS the empty state).
    await expect(howto).toContainText('/__agent');
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    // A pool gets filled again → reload → the app is usable again: tiles
    // back, no error overlay covering the start screen (the emptied MTG
    // default category must not block reaching the healthy family).
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'anna',
      items: [{ name: 'Kerze' }],
      extraSections: { meta: { name: 'Anna' } },
    });
    await page.reload();
    await expect(page.locator('.howto-card')).toHaveCount(0);
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('a broken default category must not block the start screen', async ({ page }) => {
    // Boot once (the database exists), then empty the MTG pools while
    // geschenke stays healthy: the boot load of the default category fails
    // ("No deck loaded yet" — the IDB counterpart of a corrupt server
    // file), but the start screen must survive and the healthy family must
    // be reachable.
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await clearPools(page, 'mtg');
    await page.reload();
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    // Premise, proven app-side: the MTG pool really is empty — picking the
    // MTG tile surfaces the boot error ("No deck loaded yet"). Without this
    // a silently no-op family filter would let the test pass vacuously.
    await page.locator('.mode-option[data-category="mtg-cards"]').click();
    await expect(page.locator('.overlay.show')).toContainText('No deck loaded', {
      timeout: 15_000,
    });
    await page.reload();
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });

    // Pick Geschenke → the app loads and swipes.
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/);
    await expect(page.locator('.card.top .card-name')).toBeVisible();
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });
});
