/**
 * E2E tests — swipe flows (like, reject, undo).
 *
 * The seed deck has 8 cards; the progress label ("0 / 8 cards") and the panel
 * badge counts are the observable proof that a swipe advanced the session.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp, resetData, dragCard } from './helpers';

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

  test('dragging the card right likes it', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await dragCard(page, 220); // past the 90px commit threshold

    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    await expect(stage.likedBadge).toHaveText('1');
  });

  test('dragging the card left rejects it', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await dragCard(page, -220);

    await expect(stage.progressLabel).toHaveText('1 / 8 cards');
    await expect(stage.suggestedBadge).toHaveText('1');
    await expect(stage.likedBadge).toBeHidden();
  });

  test('a short drag snaps back without a decision', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await dragCard(page, 40); // below the threshold

    await expect(stage.progressLabel).toHaveText('0 / 8 cards');
    await expect(stage.likedBadge).toBeHidden();
    await expect(stage.topCard).toBeVisible();
  });
});

test.describe('Mode-select gating', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('keyboard shortcuts are inert while the mode-select is shown', async ({ page }) => {
    await page.goto('/');

    const select = page.locator('.mode-select');
    await expect(select).toBeVisible();

    // The data loads in the background even while the start screen is up —
    // wait for it, so the assertions below prove the shortcuts stay inert.
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards', { timeout: 15_000 });

    // Blur the auto-focused mode option first: Space natively activates a
    // focused button, and we want to test the app's key handler here.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');

    await expect(select).toBeVisible();
    await expect(page.locator('.zoom')).toBeHidden();
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');

    // …and picking a category still works afterwards.
    await page.locator('.mode-option[data-category="mtg-cards"]').click();
    await expect(select).toBeHidden();
    await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
  });
});