/**
 * E2E tests — panel interactions (liked/suggested lists, Escape, preview).
 */

import { test, expect } from '@playwright/test';
import { PanelPage } from './pages/panel.page';
import { StagePage } from './pages/stage.page';
import { PreviewPage } from './pages/preview.page';
import { openApp, resetData } from './helpers';

test.describe('Panel interactions', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('user can open liked panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();

    await expect(panel.likedPanel).toBeVisible();
  });

  test('user can open suggested panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openSuggested();

    await expect(panel.suggestedPanel).toBeVisible();
  });

  test('user can close panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.close();

    await expect(panel.likedPanel).toBeHidden();
  });

  test('Escape closes an open panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();
    await expect(panel.likedPanel).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(panel.likedPanel).toBeHidden();
  });

  test('hovering a liked row shows the card preview (mtg)', async ({ page }) => {
    await openApp(page);

    // Like one card so the liked panel has a row to hover.
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');

    const panel = new PanelPage(page);
    await panel.openLiked();

    const preview = new PreviewPage(page);
    await preview.show();
    await expect(page.locator('.preview.show')).toBeVisible();

    // Moving the pointer away hides it again.
    await page.mouse.move(600, 500);
    await expect(page.locator('.preview.show')).toHaveCount(0);
  });
});