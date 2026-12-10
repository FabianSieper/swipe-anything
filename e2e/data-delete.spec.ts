/**
 * E2E tests — the data dialog, the app's delete surface (REQUIREMENTS
 * §3 item 16, D16/D85). R7 keeps THREE operations — the category wipe is
 * gone with the categories (D86): delete the current group, reset the
 * active group's swipe progress, delete everything. Every operation sits
 * behind its own confirmation (the preview counts BEFORE yes — D16) and
 * reports its true outcome inline; deletes are permanent (the hint says
 * so before the first click).
 *
 * The fixtures carry two groups («movie-nights» 3 items, «oma-erika»
 * 4 items), so the quantity lines are concrete: 1 group / 3 items for
 * the fixture group, 2 groups / 7 items for the wipe-all.
 *
 * No locale pinning: since D89 the dialog is the one English table —
 * there is no category/family language to follow anymore.
 */

import { test, expect, Page } from '@playwright/test';
import { openApp, readSection } from './helpers';
import { StagePage } from './pages/stage.page';

/** Opens the data dialog from the topbar trigger. */
async function openDataDialog(page: Page): Promise<void> {
  await page.locator('[data-data]').click();
  await expect(page.locator('.data-modal')).toHaveClass(/open/);
  await expect(page.locator('.data-card[role="dialog"]')).toBeVisible();
}

/** The class of the focused element (focus-discipline assertions). */
function activeClass(page: Page): () => Promise<string> {
  return () => page.evaluate(() => (document.activeElement?.className ?? '').toString());
}

test.describe('Data dialog (delete operations)', () => {
  test('the dialog opens on the three operations with the permanence hint', async ({ page }) => {
    await openApp(page);

    const trigger = page.locator('[data-data]');
    await expect(trigger).toHaveAttribute('title', 'Manage data (delete)');
    await trigger.click();
    await expect(page.locator('.data-modal')).toHaveClass(/open/);
    await expect(page.locator('.data-card[role="dialog"]')).toBeVisible();

    // The hint states the permanence BEFORE the first click (D16).
    await expect(page.locator('.data-title')).toHaveText('Data');
    await expect(page.locator('.data-hint')).toHaveText(
      'Manage what the app stores in this browser. Deletes are permanent — there is no undo.',
    );

    // Exactly THREE operations (D86 — the category wipe is gone).
    await expect(page.locator('.data-action')).toHaveCount(3);
    await expect(page.locator('[data-action="key"]')).toContainText('Delete current group');
    await expect(page.locator('[data-action="progress"]')).toContainText('Reset progress');
    await expect(page.locator('[data-action="all"]')).toContainText('Delete everything');
    await expect(page.locator('[data-action="category"]')).toHaveCount(0);
    // The wipe-all is the visually marked danger operation.
    await expect(page.locator('[data-action="all"]')).toHaveClass(/data-danger/);

    // The outcome line is a persistent live region (always rendered).
    await expect(page.locator('.data-result[role="status"]')).toHaveCount(1);

    // Escape closes; the shell wakes up and focus returns to the trigger.
    await page.keyboard.press('Escape');
    await expect(page.locator('.data-modal')).not.toHaveClass(/open/);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-data')))
      .toBe(true);
  });

  test('the confirm step previews the counts — Cancel returns untouched', async ({ page }) => {
    await openApp(page);
    await openDataDialog(page);

    // The key action's confirm step: the preview counts (D16 — the user
    // sees the numbers BEFORE saying yes). The fixture group carries
    // 3 items, all in its current list.
    await page.locator('[data-action="key"]').click();
    await expect(page.locator('.data-title')).toHaveText('Delete current group');
    await expect(page.locator('.data-desc')).toHaveText(
      'Removes the active group with all its items and notes.',
    );
    await expect(page.locator('.data-counts')).toHaveText('This removes 1 group and 3 items.');
    // Focus lands on CANCEL — never on the destructive Delete.
    await expect.poll(activeClass(page)).toContain('data-cancel');

    // Cancel returns to the actions list — nothing ran.
    await page.locator('.data-cancel').click();
    await expect(page.locator('.data-hint')).toBeVisible();
    await expect(page.locator('.data-action')).toHaveCount(3);
    await expect(page.locator('.data-counts')).toHaveCount(0);

    // The pool is untouched.
    const current = await readSection(page, 'current');
    expect(current?.['movie-nights']).toHaveLength(3);
  });

  test('deleting the active group removes it everywhere and falls back to the next', async ({
    page,
  }) => {
    await openApp(page);

    // Switch to «oma-erika» first: the switch REMEMBERS the key, so the
    // delete exercises the stored-preference hygiene (N7 — the delete
    // clears the slot when it points at the deleted key).
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-item').filter({ hasText: 'oma-erika' }).click();
    await expect(page.locator('.picker-btn-name')).toHaveText('oma-erika');
    expect(await page.evaluate(() => localStorage.getItem('swipe-group'))).toBe('oma-erika');

    await openDataDialog(page);
    await page.locator('[data-action="key"]').click();
    await expect(page.locator('.data-counts')).toHaveText('This removes 1 group and 4 items.');
    await page.locator('.data-confirm').click();

    // The true outcome reports inline; the dialog stays (data remains).
    await expect(page.locator('.data-result')).toHaveText('Deleted: 1 group, 4 items');
    await expect(page.locator('.data-action')).toHaveCount(3);

    await page.keyboard.press('Escape');
    // The loader fell back to the surviving group — and with a single
    // group left the picker hides itself (§3 item 10: nothing to switch).
    await expect(page.locator('.picker-btn')).toHaveCount(0);
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');

    // IDB: the deleted key is gone from every section — pools AND note …
    const current = await readSection(page, 'current');
    expect(Object.keys(current ?? {})).toEqual(['movie-nights']);
    const context = await readSection(page, 'groupContext');
    expect(Object.keys(context ?? {})).toEqual(['movie-nights']);
    // … and the stored preference no longer points at the dead key (N7).
    expect(await page.evaluate(() => localStorage.getItem('swipe-group'))).toBeNull();
  });

  test('resetting progress moves the swiped items back into the pool', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    // The data button stands down while the fly-off animates (M7) —
    // wait it out, then open the dialog.
    await expect(page.locator('[data-data]')).toBeEnabled();

    await openDataDialog(page);
    await page.locator('[data-action="progress"]').click();
    await expect(page.locator('.data-counts')).toHaveText(
      'This moves 1 swiped item back to the unswiped list.',
    );
    await page.locator('.data-confirm').click();
    await expect(page.locator('.data-result')).toHaveText(
      'Progress reset: 1 item back in the unswiped list',
    );

    await page.keyboard.press('Escape');
    // The progress sections are clear again; the restored item APPENDS
    // (the original pre-swipe order is not reconstructable), so the top
    // card is the second fixture item, not the swiped one.
    await expect(stage.progressLabel).toHaveText('0 / 3 items');
    await expect(stage.suggestedBadge).toBeHidden();
    await expect(page.locator('.card.top .card-name')).toHaveText('Whiplash');

    // IDB: the current list carries all 3 items again (the restored one
    // keeps its fields); the key's progress entries were deleted, not
    // emptied.
    const current = await readSection(page, 'current');
    expect(current?.['movie-nights']).toHaveLength(3);
    const suggested = await readSection(page, 'suggested');
    expect((suggested?.['movie-nights'] as unknown[] | undefined) ?? []).toHaveLength(0);

    // The restored item is swipable again: swipe the two survivors and
    // «Interstellar» (the restored one) is back on top of the stack.
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await stage.like();
    await expect(stage.progressLabel).toHaveText('2 / 3 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');
  });

  test('wipe-all empties every group and returns to the how-to start', async ({ page }) => {
    await openApp(page);
    await openDataDialog(page);

    const allAction = page.locator('[data-action="all"]');
    await allAction.click();
    // Two fixture groups, 3 + 4 items.
    await expect(page.locator('.data-counts')).toHaveText(
      'This removes every group and item — 2 groups, 7 items. The app returns to the start.',
    );
    await page.locator('.data-confirm').click();

    // Home: the start screen took over (how-to — every pool is empty),
    // the dialog closed WITHOUT the focus handback (the trigger sits in
    // the now-inert shell) and the remembered key is gone (D85).
    await expect(page.locator('.data-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.mode-select')).toBeVisible();
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.howto-card h2')).toHaveText('Nothing to swipe yet');
    await expect(page.locator('.mode-option')).toHaveCount(0);
    // The empty-pool load error must not steal the screen.
    await expect(page.locator('.overlay.show')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('swipe-group'))).toBeNull();

    // IDB: every key is gone from the three pool sections.
    for (const section of ['current', 'suggested', 'liked']) {
      const record = await readSection(page, section);
      expect(Object.keys(record ?? {})).toHaveLength(0);
    }
  });

  test('a progress reset with nothing swiped reports the no-op', async ({ page }) => {
    await openApp(page);
    await openDataDialog(page);

    // No swipe happened: the preview counts zeros …
    await page.locator('[data-action="progress"]').click();
    await expect(page.locator('.data-counts')).toHaveText(
      'This moves 0 swiped items back to the unswiped list.',
    );
    await page.locator('.data-confirm').click();

    // … and the outcome is the no-op line, not a fake count (the delete
    // core is idempotent for unknown/empty state). The dialog returns to
    // the actions list; the pool is untouched.
    await expect(page.locator('.data-result')).toHaveText('Nothing matched — nothing was changed.');
    await expect(page.locator('.data-action')).toHaveCount(3);
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');
    const current = await readSection(page, 'current');
    expect(current?.['movie-nights']).toHaveLength(3);
  });

  test('a failing write reports the storage error and keeps the confirm step', async ({ page }) => {
    await openApp(page);

    // Simulate a rejected IndexedDB write — the ONLY error outcome
    // reachable through the UI: busy and no-key are gated by disabled
    // controls (M7: the data button stands down mid fly-off/load; the
    // key/progress actions need an active key, which the loaded state
    // always has). The delete commits through tx.store.put — making that
    // throw exercises the storage-failed mapping end to end. (The patch
    // lands AFTER the fixtures were injected; nothing else writes here.)
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new Error('simulated storage failure');
      };
    });

    await openDataDialog(page);
    await page.locator('[data-action="key"]').click();
    // The preview is read-only — the counts still arrive …
    await expect(page.locator('.data-counts')).toHaveText('This removes 1 group and 3 items.');
    await page.locator('.data-confirm').click();

    // … but the commit fails: the error reports inline (styled as error)
    // and the confirm step STAYS so the user can retry or cancel.
    const result = page.locator('.data-result');
    await expect(result).toHaveClass(/error/);
    await expect(result).toHaveText('Deleting failed — the browser storage rejected the write.');
    await expect(page.locator('.data-title')).toHaveText('Delete current group');
    await expect(page.locator('.data-confirm')).toBeVisible();

    // Cancel steps back; nothing was deleted.
    await page.locator('.data-cancel').click();
    await expect(page.locator('.data-action')).toHaveCount(3);
    const current = await readSection(page, 'current');
    expect(current?.['movie-nights']).toHaveLength(3);
  });

  test('global shortcuts stand down while the dialog is open', async ({ page }) => {
    // The modal discipline (REQUIREMENTS §3 item 16 like item 14): the
    // dialog owns the keyboard — arrows must not decide behind the inert
    // shell, Space must not zoom.
    await openApp(page);
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');

    await openDataDialog(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom.open')).toHaveCount(0);

    // The shortcuts work again once the dialog is gone.
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.progress-label')).toHaveText('1 / 3 items');
  });
});
