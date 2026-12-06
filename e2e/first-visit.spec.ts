/**
 * E2E tests — the first-visit how-to card (REQUIREMENTS.md §2) and the
 * app's empty start (D73): with no pool carrying a single item — the
 * fresh-start default since the seed removal — the start screen shows the
 * how-to card with its paste entry (D64) instead of the category tiles.
 * A successful import dismisses the screen and lands on the imported
 * pool (design §4.3); emptying every pool brings the card back.
 *
 * Browser-only (R1b): the pools live in the browser database (IndexedDB) —
 * the tests empty/fill them via clearPools/injectPool, always AFTER the
 * first boot (the database must exist before the versionless helper open
 * would poison it, F2-B).
 */

import { test, expect } from '@playwright/test';
import { clearPools, injectPool, waitForStartScreen } from './helpers';

test.describe('First-visit how-to', () => {
  test('a fresh start shows the how-to card with its paste entry', async ({ page }) => {
    // The app starts EMPTY (D73 — no auto-seed): a fresh context lands on
    // the how-to card instead of the category tiles.
    await page.goto('/');
    await waitForStartScreen(page);
    const howto = page.locator('.howto-card');
    await expect(howto).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
    // The card points at the agent contract and carries the fill entry
    // (D64 — the paste modal opens over the start screen).
    await expect(howto).toContainText('/__agent');
    await expect(page.locator('.howto-paste')).toBeVisible();
    // The empty-pool load error must not steal the screen (the how-to IS
    // the empty state).
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('tiles and how-to trade places with the pools', async ({ page }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    // A pool gets filled → reload → the app is usable again: tiles back,
    // no error overlay covering the start screen.
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'anna',
      items: [{ name: 'Kerze' }],
      extraSections: { meta: { name: 'Anna' } },
    });
    await page.reload();
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toHaveCount(0);
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.overlay.show')).toHaveCount(0);

    // Every pool emptied again → reload → the how-to card is back: the
    // condition is derived from the real pools, not a stale flag (D73).
    await clearPools(page);
    await page.reload();
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
  });

  test("the start card's paste entry fills the app and lands on the imported pool", async ({
    page,
  }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    // The fill entry opens the paste modal OVER the start screen (D64):
    // the start dialog turns inert so only one dialog owns the a11y tree.
    await page.locator('.howto-paste').click();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.mode-select')).toHaveAttribute('inert', '');
    await expect(page.locator('.paste-input')).toBeFocused();

    // A contract-3 payload imports and lands live (design §4.3): the
    // dialog closes, the start screen dismisses and the imported pool is
    // on screen — no reload.
    await page.locator('.paste-input').fill(
      JSON.stringify({
        contract: 3,
        family: 'geschenke',
        key: 'anna',
        items: [
          { id: 'kerze', name: 'Kerze' },
          { id: 'tasse', name: 'Tasse' },
        ],
      }),
    );
    await page.locator('.paste-insert').click();

    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/);
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await expect(page.locator('.progress-label')).toContainText('/ 2');
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('cancelling the paste from the start card keeps the card and returns focus', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    // Escape closes the modal without an import: the start screen stands
    // (the card IS the empty state) and focus returns to the paste entry —
    // the topbar trigger would sit inert behind the start screen, so
    // close() routes the focus by state (D77(f)).
    await page.locator('.howto-paste').click();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.mode-select')).not.toHaveClass(/dismissed/);
    await expect(page.locator('.mode-select')).not.toHaveAttribute('inert', '');
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.howto-paste')).toBeFocused();
  });

  test('a broken default category must not block the start screen', async ({ page }) => {
    // The default category (mtg-cards) carries no pool while geschenke is
    // healthy: the boot load of the default category fails ("No deck
    // loaded yet" — the IDB counterpart of a corrupt server file), but
    // the start screen must survive and the healthy family be reachable.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'oma',
      items: [{ name: 'Kerze' }],
      extraSections: { meta: { name: 'Oma' } },
    });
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