/**
 * E2E tests — the end-of-pool empty state (REQUIREMENTS.md §3 item 6).
 *
 * Swipes through the whole fixture group (movie-nights: Interstellar,
 * Whiplash, Past Lives) and checks the empty-state screen: title
 * "All done", the group item-count summary ("X liked · Y rejected" —
 * every group shows the same count since the families are gone, N13) and
 * the hint pointing at the fill path. The state carries exactly one
 * button — the refill entry (D92; still no restart, N13) — but the paste
 * dialog ALSO opens by itself once the fly-off settles (D105: the
 * "add more" click would be one redundant step). The second test proves
 * the self-opening refill: from the drained state the append frame fills
 * the active group live (no reload, R2c) and a successful import closes
 * the dialog instantly (D106 — the live cards are the feedback).
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp } from './helpers';

/** Swipes the whole fixture pool away, waiting out each fly-off. */
async function swipeAll(page: import('@playwright/test').Page, total: number): Promise<void> {
  const stage = new StagePage(page);
  for (let i = 1; i <= total; i++) {
    await page.keyboard.press('ArrowRight');
    await expect(stage.progressLabel).toHaveText(`${i} / ${total} items`, { timeout: 5_000 });
    // Wait out the fly-off so the next keypress isn't swallowed by the busy
    // gate. (The last swipe empties the pool — the undo button hides with
    // the actions row, so the wait stops before it.)
    if (i < total) await expect(stage.undoButton).toBeEnabled({ timeout: 5_000 });
  }
  // The final fly-off still holds the busy gate: the pool is already empty
  // (the empty state is up) but the data service keeps `animating` for the
  // full fly-off, which is exactly what the paste insert checks. Wait for
  // the flying snapshot to leave the DOM — both 340 ms timers are scheduled
  // in the same turn and the data one fires first, so once the node is
  // gone the gate is open again.
  await expect(page.locator('.card.flying')).toHaveCount(0, { timeout: 5_000 });
}

test.describe('Empty state', () => {
  test('the empty screen shows after the last item, with the group summary', async ({ page }) => {
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives

    // Two likes, one reject — the summary must tell both apart. Each
    // keypress waits out the previous fly-off (the busy gate would
    // otherwise swallow the next decision).
    const stage = new StagePage(page);
    const decisions = ['ArrowRight', 'ArrowRight', 'ArrowLeft'] as const;
    for (let i = 0; i < decisions.length; i++) {
      await page.keyboard.press(decisions[i]);
      await expect(stage.progressLabel).toHaveText(`${i + 1} / 3 items`, { timeout: 5_000 });
      if (i < decisions.length - 1) await expect(stage.undoButton).toBeEnabled({ timeout: 5_000 });
    }

    await expect(page.locator('.empty')).toBeVisible();
    await expect(page.locator('.empty h2')).toHaveText('All done');
    // The group item count (data service emptySummary): 2 liked · 1 rejected.
    await expect(page.locator('.empty-summary')).toHaveText('2 liked · 1 rejected');
    // The hint points at the fill path (the paste contract, §6 item 4).
    await expect(page.locator('.empty p')).toHaveText(
      'Want more? Ask your AI agent for a new JSON payload and paste it into the app — no reload needed.',
    );
    // The stack and the action buttons leave the stage.
    await expect(stage.cardStack).toBeHidden();
    await expect(stage.likeButton).toBeHidden();
    // The refill entry (D92) still exists as the MANUAL path — the empty
    // state's ONE button. But the dialog opens BY ITSELF too (D105): once
    // the fly-off settles, the append frame appears without a click.
    await expect(page.locator('.empty button')).toHaveCount(1);
    await expect(page.locator('.empty .empty-add')).toHaveText('Add more — paste JSON');
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Add suggestions');
    // Escape closes it — and a manual close does NOT re-arm the auto-open
    // (C4 guard): the dialog stays shut until the user asks for it again.
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
  });

  test('the drained state refills the group by itself (D105/D106)', async ({ page }) => {
    await openApp(page);
    await swipeAll(page, 3);
    await expect(page.locator('.empty')).toBeVisible();

    // The drained state opens the refill dialog BY ITSELF (D105) in the
    // append frame — no click needed; the payload appends to the active
    // group «movie-nights».
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await page.locator('.paste-input').fill(
      JSON.stringify({
        contract: 4,
        key: 'movie-nights',
        items: [{ name: 'Dune' }, { name: 'Arrival' }],
      }),
    );
    await page.locator('.paste-insert').click();
    // Success auto-closes the dialog (D106) — the live cards are the
    // feedback; no 'Added: 2' line, no Escape.
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);

    // The stack comes back live — no reload (R2c) — and the new pool is
    // exactly the import (the three swiped items stay swiped).
    await expect(page.locator('.empty')).toHaveCount(0);
    await expect(page.locator('.card.top .card-name')).toHaveText('Dune');
    await expect(page.locator('.progress-label')).toHaveText('0 / 2 items');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).toHaveText('Arrival');
    await expect(page.locator('.progress-label')).toHaveText('1 / 2 items');
  });
});