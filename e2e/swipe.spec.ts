/**
 * E2E tests — swipe flows (like, reject, undo).
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';

test.describe('Swipe flows', () => {
  test('user can like a card', async ({ page }) => {
    await page.goto('/');
    
    const stage = new StagePage(page);
    await stage.like();
    
    // Card should be removed from stack
    await expect(stage.topCard).not.toBeVisible();
  });

  test('user can reject a card', async ({ page }) => {
    await page.goto('/');
    
    const stage = new StagePage(page);
    await stage.nope();
    
    // Card should be removed from stack
    await expect(stage.topCard).not.toBeVisible();
  });

  test('user can undo a swipe', async ({ page }) => {
    await page.goto('/');
    
    const stage = new StagePage(page);
    await stage.like();
    await stage.undo();
    
    // Card should be back in stack
    await expect(stage.topCard).toBeVisible();
  });

  test('keyboard shortcuts work', async ({ page }) => {
    await page.goto('/');
    
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    
    // Cards should be swiped
    await expect(page.locator('.card.top')).not.toBeVisible();
  });
});
