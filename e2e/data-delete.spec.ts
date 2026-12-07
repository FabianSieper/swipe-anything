/**
 * E2E tests — the data dialog (D16/D85, REQUIREMENTS §6 item 3): the
 * delete surface's four operations with their confirm step — the preview
 * counts before yes, the true outcome after, and the view discipline
 * around them (the start screen takes over when a delete empties what
 * was on screen).
 *
 * The locale is pinned to en-US for the MTG category so the inline
 * strings are stable; one test pins the dialog's category-language rule
 * (the geschenke category speaks German regardless of the browser).
 */

import { test, expect } from '@playwright/test';
import { openApp, injectPool, readSection, waitForStartScreen } from './helpers';
import { StagePage } from './pages/stage.page';

test.use({ locale: 'en-US' });

/** The fixture MTG key (injectFixturePools, helpers.ts). */
const DECK = 'https://archidekt.com/decks/test-deck';

/** Opens the data dialog from the topbar trigger. */
async function openDataDialog(page: import('@playwright/test').Page): Promise<void> {
  await page.locator('[data-data]').click();
  await expect(page.locator('.data-modal')).toHaveClass(/open/);
  await expect(page.locator('.data-card[role="dialog"]')).toBeVisible();
}

test.describe('Data dialog (delete operations)', () => {
  test('the confirm step shows the counts — cancelling keeps everything', async ({ page }) => {
    await openApp(page, 'mtg-cards');
    await openDataDialog(page);

    // The key action's confirm step: the preview counts (D16 — the user
    // sees the numbers BEFORE saying yes). A key delete spans the whole
    // family: 8 cards + 5 commanders.
    await page.locator('[data-action="key"]').click();
    await expect(page.locator('.data-title')).toHaveText('Delete current group');
    await expect(page.locator('.data-counts')).toHaveText('This removes 1 group and 13 items.');

    // Cancel returns to the actions list — nothing ran.
    await page.locator('.data-cancel').click();
    await expect(page.locator('.data-hint')).toBeVisible();
    await expect(page.locator('.data-action')).toHaveCount(4);

    // Close hands focus back to the trigger.
    await page.keyboard.press('Escape');
    await expect(page.locator('.data-modal')).not.toHaveClass(/open/);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-data')))
      .toBe(true);

    // The pool is untouched.
    const current = await readSection(page, 'mtg', 'cards', 'current');
    expect(current?.[DECK]).toHaveLength(8);
  });

  test('deleting the active key removes it everywhere and falls back to the next deck', async ({
    page,
  }) => {
    // A second deck so the delete leaves data behind (the fallback path).
    // The key sorts AFTER the fixture deck ('u' > 't'): the loader's
    // fallback picks the first data-carrying key, so the fixture deck
    // stays the active one across the reload.
    await openApp(page, 'mtg-cards');
    await injectPool(page, {
      family: 'mtg',
      feature: 'cards',
      key: 'https://archidekt.com/decks/ulysses-deck',
      items: ['Rhystic Study', 'Path to Exile'],
      extraSections: { deck: ['Mountain'], meta: { name: 'Ulysses Deck' } },
    });
    await page.reload();
    await waitForStartScreen(page);
    await page.locator('.mode-option[data-category="mtg-cards"]').click();
    await expect(page.locator('.progress-label')).toHaveText(/\/ 8 cards/);

    await openDataDialog(page);
    await page.locator('[data-action="key"]').click();
    await expect(page.locator('.data-counts')).toHaveText('This removes 1 group and 13 items.');
    await page.locator('.data-confirm').click();

    // The true outcome reports inline; the dialog stays (data remains).
    await expect(page.locator('.data-result')).toHaveText('Deleted: 1 group, 13 items');
    await expect(page.locator('.data-action')).toHaveCount(4);

    await page.keyboard.press('Escape');
    // The loader fell back to the surviving deck.
    await expect(page.locator('.progress-label')).toHaveText('0 / 2 cards');
    // MTG card faces carry the name in the art's alt (no .card-name node).
    await expect(page.locator('.card.top img.card-img')).toHaveAttribute('alt', 'Rhystic Study');

    // IDB: the deleted key is gone from every section of the family …
    const current = await readSection(page, 'mtg', 'cards', 'current');
    expect(Object.keys(current ?? {})).toEqual(['https://archidekt.com/decks/ulysses-deck']);
    // … including the shared registration sections.
    const meta = await readSection(page, 'mtg', '', 'meta');
    expect(Object.keys(meta ?? {})).toEqual(['https://archidekt.com/decks/ulysses-deck']);
  });

  test('resetting progress moves the swiped items back into the pool', async ({ page }) => {
    await openApp(page, 'mtg-cards');

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    // The data button stands down while the fly-off animates (M7) —
    // wait it out, then open the dialog.
    await expect(page.locator('[data-data]')).toBeEnabled();

    await openDataDialog(page);
    await page.locator('[data-action="progress"]').click();
    await expect(page.locator('.data-counts')).toHaveText(
      'This moves 1 swiped item back to the pool.',
    );
    await page.locator('.data-confirm').click();
    await expect(page.locator('.data-result')).toHaveText('Progress reset: 1 item back in the pool');

    await page.keyboard.press('Escape');
    // The restored item is swipable again (appended — order is not
    // reconstructable), the progress sections are clear.
    await expect(stage.progressLabel).toHaveText('0 / 8 cards');
    await expect(stage.suggestedBadge).toBeHidden();
    // MTG card faces carry the name in the art's alt (no .card-name node).
    await expect(page.locator('.card.top img.card-img')).toHaveAttribute('alt', 'Counterspell');

    const current = await readSection(page, 'mtg', 'cards', 'current');
    expect(current?.[DECK]).toHaveLength(8);
    // The progress sections lost the key's entry (deleted, not emptied).
    const suggested = await readSection(page, 'mtg', 'cards', 'suggested');
    expect(suggested?.[DECK] ?? []).toHaveLength(0);
  });

  test('emptying the category clears the family and returns to the start screen', async ({
    page,
  }) => {
    await openApp(page, 'mtg-cards');
    await openDataDialog(page);

    await page.locator('[data-action="category"]').click();
    // One key, both MTG features: 8 cards + 5 commanders.
    await expect(page.locator('.data-counts')).toHaveText('This removes 1 group and 13 items.');
    // The MTG family note rides along (its two categories share one data
    // family — the base description alone would under-say it).
    await expect(page.locator('.data-desc')).toContainText('share one data family');
    await page.locator('.data-confirm').click();

    // The MTG family is empty → the start screen took over (tiles, not
    // the how-to — the geschenke data keeps the app off first-visit) and
    // closed the dialog: no focus handback into the inert shell.
    await expect(page.locator('.data-modal')).not.toHaveClass(/open/);
    const select = page.locator('.mode-select');
    await expect(select).toBeVisible();
    await expect(page.locator('.howto-card')).toHaveCount(0);
    await expect(page.locator('.mode-option')).toHaveCount(3);

    // The other category is untouched.
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(select).toBeHidden();
    await expect(page.locator('.progress-label')).toContainText('/ 4');
    const current = await readSection(page, 'mtg', 'cards', 'current');
    expect(current?.[DECK]).toBeUndefined();
  });

  test('wipe-all empties every family and returns to the how-to', async ({ page }) => {
    await openApp(page, 'mtg-cards');
    await openDataDialog(page);

    const allAction = page.locator('[data-action="all"]');
    await expect(allAction).toHaveClass(/data-danger/);
    await allAction.click();
    // Two keys (the MTG deck + Oma Erika), 8 + 5 + 4 items.
    await expect(page.locator('.data-counts')).toHaveText(
      'This removes every group and item — 2 groups, 17 items. All categories return to the start.',
    );
    await page.locator('.data-confirm').click();

    // Home: the how-to card (every pool empty), dialog gone.
    await expect(page.locator('.data-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.mode-select')).toBeVisible();
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
  });

  test('the dialog follows the category language, not the browser', async ({ page }) => {
    // Locale is en-US — but the geschenke category speaks German, and the
    // data dialog operates INSIDE a category (unlike the paste modal,
    // which follows the browser pre-category).
    await openApp(page, 'geschenke');
    await expect(page.locator('[data-data]')).toHaveAttribute('title', 'Daten verwalten (Löschen)');

    await openDataDialog(page);
    await expect(page.locator('.data-title')).toHaveText('Daten');
    await expect(page.locator('[data-action="key"]')).toContainText('Aktuelle Gruppe löschen');
    await expect(page.locator('[data-action="all"]')).toContainText('Alles löschen');
    // The MTG family note stays away outside the MTG family.
    await expect(page.locator('.data-action-desc').first()).not.toContainText('Datenfamilie');
  });

  test('global shortcuts stand down while the dialog is open', async ({ page }) => {
    // The paste-modal discipline (REQUIREMENTS §3.14 item 14): the dialog
    // owns the keyboard — arrows must not decide behind the inert shell,
    // Space must not zoom.
    await openApp(page, 'mtg-cards');
    await expect(page.locator('.card.top img.card-img')).toHaveAttribute('alt', 'Sol Ring');

    await openDataDialog(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');
    await expect(page.locator('.card.top img.card-img')).toHaveAttribute('alt', 'Sol Ring');
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom.open')).toHaveCount(0);

    // The shortcuts work again once the dialog is gone.
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.progress-label')).toContainText('1 / 8 cards');
  });
});