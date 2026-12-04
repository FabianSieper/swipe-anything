/**
 * E2E tests — swipe flows (like, reject, undo).
 *
 * The seed deck has 8 cards; the progress label ("0 / 8 cards") and the panel
 * badge counts are the observable proof that a swipe advanced the session.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp, resetData } from './helpers';

test.describe('Swipe flows', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('user can like a card', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();

    // The swiped card leaves the stack; the next one takes its place.
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    await expect(stage.likedBadge).toHaveText('1');
    await expect(stage.topCard).toBeVisible();
  });

  test('user can reject a card', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.nope();

    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    await expect(stage.suggestedBadge).toHaveText('1');
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.topCard).toBeVisible();
  });

  test('user can undo a swipe', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');

    await stage.undo();

    await expect(stage.progressLabel).toHaveText('0 / 8 cards');
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.topCard).toBeVisible();
  });

  test('keyboard shortcuts work', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await page.keyboard.press('ArrowRight');
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    // Wait out the fly-off animation — swipes during it are ignored.
    await expect(stage.undoButton).toBeEnabled();
    await page.keyboard.press('ArrowLeft');
    await expect(stage.progressLabel).toHaveText('2 / 8 cards');
  });
});