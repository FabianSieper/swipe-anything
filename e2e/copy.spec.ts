/**
 * E2E tests — copy list functionality.
 *
 * Both modes use the same `1x <name>` / `- <name>` copy formats as the
 * reference (mtg: "1x", geschenke: "-"), so each list is exercised in its
 * natural mode after one swipe has filled it.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { PanelPage } from './pages/panel.page';
import { openApp, resetData } from './helpers';

test.describe('Copy list', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('user can copy liked list', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page);

    // Like one card so the liked list is not empty (copy stays disabled).
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.copyList();

    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('1x');
    expect(clipboardText).toContain('Sol Ring');
  });

  test('user can copy suggested list', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApp(page, 'geschenke');

    // One swiped gift lands in the suggested list ("- <name>" format).
    const stage = new StagePage(page);
    await stage.nope();
    await expect(stage.progressLabel).toHaveText('1 / 4 Ideen');

    const panel = new PanelPage(page);
    await panel.openSuggested();
    await panel.copyList();

    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toContain('-');
    expect(clipboardText).toContain('Puzzle');
  });
});