/**
 * E2E tests — copy functionality.
 *
 * Both families use the same `1x <name>` / `- <name>` copy formats (mtg:
 * "1x", geschenke: "-"), so each list is exercised in its natural family
 * after one swipe has filled it. Row clicks copy a single item in the same
 * format (REQUIREMENTS.md §3).
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { PanelPage } from './pages/panel.page';
import { openApp, resetData, readClipboard, grantClipboard, installClipboardHook } from './helpers';

test.describe('Copy list', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('user can copy liked list', async ({ page, context }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page);

    // Like one card so the liked list is not empty (copy stays disabled).
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.copyList();

    // The success toast proves the write actually resolved (on WebKit the
    // capture hook records before the promise settles — the toast confirms).
    await expect(page.locator('.toast.show')).toContainText('Copied');

    const clipboardText = await readClipboard(page);
    expect(clipboardText).toContain('1x');
    expect(clipboardText).toContain('Sol Ring');
  });

  test('user can copy suggested list', async ({ page, context }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page, 'geschenke');

    // One swiped gift lands in the suggested list ("- <name>" format).
    const stage = new StagePage(page);
    await stage.nope();
    await expect(stage.progressLabel).toHaveText('1 / 4 Ideen');

    const panel = new PanelPage(page);
    await panel.openSuggested();
    await panel.copyList();

    // The success toast proves the write actually resolved (see above).
    await expect(page.locator('.toast.show')).toContainText('Kopiert');

    const clipboardText = await readClipboard(page);
    expect(clipboardText).toContain('-');
    expect(clipboardText).toContain('Puzzle');
  });

  test('clicking a liked row copies the single card (1x format)', async ({ page, context }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like(); // Sol Ring is the first card of the seed deck
    await expect(stage.progressLabel).toHaveText('1 / 8 cards');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.clickRow(0);

    await expect(page.locator('.toast.show')).toContainText('Copied');
    const clipboardText = await readClipboard(page);
    expect(clipboardText).toBe('1x Sol Ring');
  });

  test('clicking a suggested row copies the single gift (- format)', async ({ page, context }) => {
    await grantClipboard(context);
    // WebKit has no clipboard-read permission — capture the app's writes.
    if (test.info().project.name === 'webkit') await installClipboardHook(page);
    await openApp(page, 'geschenke');

    const stage = new StagePage(page);
    await stage.nope(); // Puzzle is the first gift of the seed person
    await expect(stage.progressLabel).toHaveText('1 / 4 Ideen');

    const panel = new PanelPage(page);
    await panel.openSuggested();
    await panel.clickRow(0);

    await expect(page.locator('.toast.show')).toContainText('Kopiert');
    const clipboardText = await readClipboard(page);
    expect(clipboardText).toBe('- Puzzle');
  });
});