/**
 * E2E tests — copy list functionality.
 */

import { test, expect } from '@playwright/test';
import { PanelPage } from './pages/panel.page';

test.describe('Copy list', () => {
  test('user can copy liked list', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    
    await page.goto('/');
    
    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.copyList();
    
    // Clipboard should contain the list
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('1x');
  });

  test('user can copy suggested list', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    
    await page.goto('/');
    
    const panel = new PanelPage(page);
    await panel.openSuggested();
    await panel.copyList();
    
    // Clipboard should contain the list
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('-');
  });
});
