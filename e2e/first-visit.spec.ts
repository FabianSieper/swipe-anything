/**
 * E2E tests — the first-visit start card (REQUIREMENTS.md §2) and the
 * app's empty start (D73): with no group carrying a single item — the
 * fresh-start default since the seed removal — the start screen shows the
 * how-to card instead of the category tiles. The card carries the whole
 * fill flow inline (R2b-3): a button that copies the agent guide and a
 * JSON field. A successful import dismisses the screen and lands on the
 * imported pool (design §4.3); emptying every pool brings the card back.
 *
 * Browser-only (R1b): the pools live in the browser database (IndexedDB) —
 * the tests empty/fill them via clearPools/injectPool, always AFTER the
 * first boot (the database must exist before the versionless helper open
 * would poison it, F2-B).
 *
 * The locale is pinned to en-US so the inline result/error and the toast
 * strings are stable — the start card follows the browser language, like
 * the paste modal.
 */

import { test, expect } from '@playwright/test';
import {
  clearPools,
  injectPool,
  waitForStartScreen,
  grantClipboard,
  installClipboardHook,
  readClipboard,
} from './helpers';

test.use({ locale: 'en-US' });

test.describe('First-visit how-to', () => {
  test('a fresh start shows the how-to card with its inline fill flow', async ({ page }) => {
    // The app starts EMPTY (D73 — no auto-seed): a fresh context lands on
    // the how-to card instead of the category tiles.
    await page.goto('/');
    await waitForStartScreen(page);
    const howto = page.locator('.howto-card');
    await expect(howto).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
    // The card carries the fill flow inline (R2b-3): a copy-instructions
    // button and a JSON field — no paste modal, no stale /__agent pointer.
    await expect(page.locator('.howto-copy-instructions')).toBeVisible();
    await expect(page.locator('.howto-json-input')).toBeVisible();
    await expect(howto).not.toContainText('/__agent');
    // The insert button starts disabled — nothing pasted yet.
    await expect(page.locator('.howto-insert')).toBeDisabled();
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

  test('emptying every pool returns the app to the first-visit how-to', async ({ page }) => {
    // Boot first so the database exists, give the app a pool (the fresh
    // start is the how-to card — D73), then wipe every family's pools.
    // Moved here from agent-management.spec (E2E split): it shapes the
    // browser database directly and tests no management endpoint.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'oma',
      items: [{ name: 'Kerze' }],
      extraSections: { meta: { name: 'Oma' } },
    });
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await clearPools(page);
    await page.goto('/');
    // Every pool is empty → the start screen shows the how-to card (§2.5).
    await expect(page.locator('.howto-card')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.mode-option')).toHaveCount(0);
  });

  test("the start card's JSON field fills the app and lands on the imported pool", async ({
    page,
  }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    // A contract-3 payload imports inline and lands live (design §4.3): the
    // start screen dismisses and the imported pool is on screen — no reload,
    // no modal.
    await page.locator('.howto-json-input').fill(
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
    await expect(page.locator('.howto-insert')).toBeEnabled();
    await page.locator('.howto-insert').click();

    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/);
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await expect(page.locator('.progress-label')).toContainText('/ 2');
    await expect(page.locator('.overlay.show')).toHaveCount(0);
  });

  test('an invalid payload keeps the start card and reports inline', async ({ page }) => {
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page.locator('.howto-card')).toBeVisible();

    await page.locator('.howto-json-input').fill('this is not a payload');
    await page.locator('.howto-insert').click();

    // The card stays (the import was rejected) and the error reports inline
    // in the persistent live region; the pasted text is kept for fixing.
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.howto-result')).toHaveClass(/error/);
    await expect(page.locator('.howto-result')).toHaveText(
      'Could not find readable JSON in this paste.',
    );
    await expect(page.locator('.howto-json-input')).toHaveValue('this is not a payload');
    await expect(page.locator('.mode-select')).not.toHaveClass(/dismissed/);
  });

  test('the copy-instructions button copies the agent guide', async ({ page, context }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await page.goto('/');
    await waitForStartScreen(page);

    await page.locator('.howto-copy-instructions').click();
    await expect(page.locator('.toast.show')).toContainText('Instructions copied');

    // The copied text is the agent guide (the /agent.md content).
    const copied = await readClipboard(page);
    expect(copied).toContain('swipe-anything');
    expect(copied).toContain('contract');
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
