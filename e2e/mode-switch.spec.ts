/**
 * E2E tests — swipe-category switching.
 *
 * Every boot shows the category-select start screen; tests pick a category
 * there via openApp() and then use the topbar's category menu. Categories are
 * flat peers (MTG Cards / MTG Commanders / Geschenke) — see
 * src/app/data/categories.ts.
 */

import { test, expect } from '@playwright/test';
import { TopbarPage } from './pages/topbar.page';
import { openApp, resetData } from './helpers';

test.describe('Category switching', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('user can switch to MTG Cards via the topbar menu', async ({ page }) => {
    await openApp(page, 'geschenke');

    const topbar = new TopbarPage(page);
    await topbar.switchTo('mtg-cards');

    await expect(topbar.categoryButton).toContainText('MTG Cards');
    await expect(topbar.categoryMenu.locator('.category-option.active')).toHaveAttribute(
      'data-category',
      'mtg-cards'
    );
  });

  test('user can switch to Geschenke', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    await topbar.switchTo('geschenke');

    await expect(topbar.categoryButton).toContainText('Geschenke');
    await expect(topbar.categoryMenu.locator('.category-option.active')).toHaveAttribute(
      'data-category',
      'geschenke'
    );
  });

  test('MTG Commanders is a peer category with its own data', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    await topbar.switchTo('mtg-commanders');

    // The commanders pool loads (5 commander suggestions in the seed).
    await expect(page.locator('.progress-label')).toHaveText('0 / 5 cards');
    await expect(topbar.categoryButton).toContainText('MTG Commanders');
  });

  test('the menu lists every registered category', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    const options = await topbar.openMenu();
    await expect(options).toHaveCount(3);
    await expect(options.nth(0)).toHaveAttribute('data-category', 'mtg-cards');
    await expect(options.nth(1)).toHaveAttribute('data-category', 'mtg-commanders');
    await expect(options.nth(2)).toHaveAttribute('data-category', 'geschenke');
    await page.keyboard.press('Escape');
  });

  test('category persists after reload', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    await topbar.switchTo('geschenke');
    await expect(topbar.categoryButton).toContainText('Geschenke');

    await page.reload();

    // The start screen appears again; no tile is pre-selected or ringed —
    // the accent rim is hover-only. The persisted category still continues.
    const select = page.locator('.mode-select');
    await expect(select).toBeVisible();
    await expect(page.locator('.mode-option.active')).toHaveCount(0);
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(select).toBeHidden();

    await expect(topbar.categoryButton).toContainText('Geschenke');
    // …and the geschenke data really loaded (4 gift ideas).
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 Ideen');
  });

  test('mtg categories show the english strings', async ({ page }) => {
    await openApp(page);

    const topbar = new TopbarPage(page);
    await expect(topbar.categoryButton).toContainText('MTG Cards');
    await expect(page.locator('.progress-label')).toHaveText(/cards$/);
  });

  test('geschenke shows the german strings', async ({ page }) => {
    await openApp(page, 'geschenke');

    const topbar = new TopbarPage(page);
    await expect(topbar.categoryButton).toContainText('Geschenke');
    await expect(page.locator('.progress-label')).toHaveText(/Ideen$/);
  });
});
