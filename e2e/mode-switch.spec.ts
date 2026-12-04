/**
 * E2E tests — mode switching.
 */

import { test, expect } from '@playwright/test';
import { TopbarPage } from './pages/topbar.page';

test.describe('Mode switching', () => {
  test('user can switch to MTG mode', async ({ page }) => {
    await page.goto('/');
    
    const topbar = new TopbarPage(page);
    await topbar.switchToMTG();
    
    await expect(topbar.mtgButton).toHaveClass(/active/);
  });

  test('user can switch to Geschenke mode', async ({ page }) => {
    await page.goto('/');
    
    const topbar = new TopbarPage(page);
    await topbar.switchToGeschenke();
    
    await expect(topbar.geschenkeButton).toHaveClass(/active/);
  });

  test('mode persists after reload', async ({ page }) => {
    await page.goto('/');
    
    const topbar = new TopbarPage(page);
    await topbar.switchToGeschenke();
    
    await page.reload();
    
    await expect(topbar.geschenkeButton).toHaveClass(/active/);
  });
});
