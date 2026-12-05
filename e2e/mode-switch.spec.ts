/**
 * E2E tests — mode switching.
 *
 * Every boot shows the mode-select start screen (todo §4.5.1); tests pick a
 * mode there via openApp() and then use the topbar's mode buttons.
 */

import { test, expect } from '@playwright/test';
import { TopbarPage } from './pages/topbar.page';
import { openApp, resetData } from './helpers';

test.describe('Mode switching', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('user can switch to MTG mode', async ({ page }) => {
    await openApp(page, 'geschenke');

    const topbar = new TopbarPage(page);
    await topbar.switchToMTG();

    await expect(topbar.mtgButton).toHaveClass(/active/);
    await expect(topbar.geschenkeButton).not.toHaveClass(/active/);
  });

  test('user can switch to Geschenke mode', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    await topbar.switchToGeschenke();

    await expect(topbar.geschenkeButton).toHaveClass(/active/);
    await expect(topbar.mtgButton).not.toHaveClass(/active/);
  });

  test('mode persists after reload', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    await topbar.switchToGeschenke();
    await expect(topbar.geschenkeButton).toHaveClass(/active/);

    await page.reload();

    // The start screen appears again; the persisted mode is pre-selected.
    const select = page.locator('.mode-select');
    await expect(select).toBeVisible();
    await expect(page.locator('.mode-option:has-text("Geschenke")')).toHaveClass(/active/);
    await page.locator('.mode-option:has-text("Geschenke")').click();
    await expect(select).toBeHidden();

    await expect(topbar.geschenkeButton).toHaveClass(/active/);
    // …and the geschenke data really loaded (4 gift ideas).
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 Ideen');
  });

  test('mtg mode shows the english strings', async ({ page }) => {
    await openApp(page);

    await expect(page.locator('.hint')).toHaveText('← reject · → like · Space: Zoom');
    await expect(page.locator('.progress-label')).toHaveText(/cards$/);
    await expect(page.locator('.mode-name')).toContainText('🃏');
  });

  test('geschenke mode shows the german strings', async ({ page }) => {
    await openApp(page, 'geschenke');

    await expect(page.locator('.hint')).toHaveText('← ablehnen · → gefallen · Leertaste: Zoom');
    await expect(page.locator('.progress-label')).toHaveText(/Ideen$/);
    await expect(page.locator('.mode-name')).toContainText('🎁');
  });

  test('the feature tabs only show in mtg mode', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('.tabs')).toBeVisible();
    await expect(page.locator('.tab', { hasText: 'Karten' })).toHaveClass(/active/);

    const topbar = new TopbarPage(page);
    await topbar.switchToGeschenke();
    await expect(page.locator('.tabs')).toHaveCount(0);
  });
});