/**
 * E2E tests — panel interactions (liked/suggested lists).
 */

import { test, expect } from '@playwright/test';
import { PanelPage } from './pages/panel.page';

test.describe('Panel interactions', () => {
  test('user can open liked panel', async ({ page }) => {
    await page.goto('/');
    
    const panel = new PanelPage(page);
    await panel.openLiked();
    
    await expect(panel.likedPanel).toBeVisible();
  });

  test('user can open suggested panel', async ({ page }) => {
    await page.goto('/');
    
    const panel = new PanelPage(page);
    await panel.openSuggested();
    
    await expect(panel.suggestedPanel).toBeVisible();
  });

  test('user can close panel', async ({ page }) => {
    await page.goto('/');
    
    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.close();
    
    await expect(panel.likedPanel).not.toBeVisible();
  });
});
