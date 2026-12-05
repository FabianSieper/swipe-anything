/**
 * E2E tests — the end-of-pool empty state.
 *
 * Swipes through the whole seed pool (8 cards / 4 gifts) and checks the
 * empty-state screen: the stack and action buttons disappear, the summary
 * (geschenke only) reports the final counts.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp, resetData } from './helpers';

test.describe('Empty state', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('mtg shows the empty screen after the last card', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    for (let i = 1; i <= 8; i++) {
      await page.keyboard.press('ArrowRight');
      await expect(stage.progressLabel).toHaveText(`${i} / 8 cards`, { timeout: 5_000 });
      // Wait out the fly-off so the next keypress isn't swallowed by the busy
      // gate (the undo button is only enabled while a card is on the stack).
      if (i < 8) await expect(stage.undoButton).toBeEnabled({ timeout: 5_000 });
    }

    await expect(page.locator('.empty')).toBeVisible();
    await expect(page.locator('.empty h2')).toHaveText('All done');
    await expect(stage.cardStack).toBeHidden();
    await expect(stage.likeButton).toBeHidden();
    // mtg has no end-of-pool summary line.
    await expect(page.locator('.empty-summary')).toHaveCount(0);
  });

  test('geschenke shows the empty screen with the final summary', async ({ page }) => {
    await openApp(page, 'geschenke');

    const stage = new StagePage(page);
    for (let i = 1; i <= 4; i++) {
      await page.keyboard.press('ArrowRight'); // like every gift
      await expect(stage.progressLabel).toHaveText(`${i} / 4 Ideen`, { timeout: 5_000 });
      if (i < 4) await expect(stage.undoButton).toBeEnabled({ timeout: 5_000 });
    }

    await expect(page.locator('.empty')).toBeVisible();
    await expect(page.locator('.empty-summary')).toHaveText('💘 4 gefällt · 🚫 0 abgelehnt');
    await expect(stage.cardStack).toBeHidden();
  });
});