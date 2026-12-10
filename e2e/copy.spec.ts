/**
 * E2E tests — copy functionality (REQUIREMENTS.md §3 items 8–12; R7 D91).
 *
 * One generic item model: every list copies in the SAME D91 format —
 * one bare `<name>` per line, no prefix, no quotes. Row clicks copy a
 * single item, the foot buttons copy the whole list; an empty list
 * refuses (the disabled button + the service guard's toast), and undo
 * reports what it undid.
 *
 * The clipboard assertions: Chromium reads the real clipboard (granted),
 * WebKit captures the app's writeText via the hook (helpers).
 */

import { test, expect, Page, BrowserContext } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { PanelPage } from './pages/panel.page';
import { openApp, readClipboard, grantClipboard, installClipboardHook } from './helpers';

/** Clipboard plumbing shared by every test: permissions + the WebKit hook. */
async function clipboardReady(page: Page, context: BrowserContext): Promise<void> {
  await grantClipboard(context);
  // WebKit has no clipboard-read permission — capture the app's writes.
  if (test.info().project.name === 'webkit') await installClipboardHook(page);
}

test.describe('Copy list', () => {
  test('the liked panel copies the whole list — D91: bare names, one per line', async ({
    page,
    context,
  }) => {
    await clipboardReady(page, context);
    await openApp(page);

    // Two likes fill the liked list (copy stays disabled while empty).
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.likeButton).toBeEnabled(); // the fly-off settled
    await stage.like();
    await expect(stage.progressLabel).toHaveText('2 / 3 items');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.copyList();

    // The success toast proves the write actually resolved (on WebKit the
    // capture hook records before the promise settles — the toast confirms).
    await expect(page.locator('.toast.show')).toHaveText('Copied: 2 items');

    // D91: one bare name per line — no prefix, no quotes, no descriptions.
    const clipboardText = await readClipboard(page);
    expect(clipboardText).toBe('Interstellar\nWhiplash');
  });

  test('the suggested panel copies the whole list', async ({ page, context }) => {
    await clipboardReady(page, context);
    await openApp(page);

    // Two nopees land in the suggested list (the full block-list).
    const stage = new StagePage(page);
    await stage.nope();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.nopeButton).toBeEnabled();
    await stage.nope();
    await expect(stage.progressLabel).toHaveText('2 / 3 items');

    const panel = new PanelPage(page);
    await panel.openSuggested();
    await panel.copyList();

    await expect(page.locator('.toast.show')).toHaveText('Copied: 2 items');
    const clipboardText = await readClipboard(page);
    expect(clipboardText).toBe('Interstellar\nWhiplash');
  });

  test('clicking a row copies exactly that one item (bare name, no prefix)', async ({
    page,
    context,
  }) => {
    await clipboardReady(page, context);
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like(); // Interstellar is the first fixture item
    await expect(stage.progressLabel).toHaveText('1 / 3 items');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.clickRow(0);

    await expect(page.locator('.toast.show')).toHaveText('Copied: Interstellar');
    // D91: the bare name only — the old count prefixes are gone with R7.
    const clipboardText = await readClipboard(page);
    expect(clipboardText).toBe('Interstellar');
  });

  test('an empty list refuses to copy — disabled button AND the service-guard toast', async ({
    page,
    context,
  }) => {
    await clipboardReady(page, context);
    await openApp(page);

    const panel = new PanelPage(page);

    // The liked panel is empty: the foot button is disabled (the primary
    // guard — a user cannot click their way into the toast). The service
    // keeps its own guard (defense in depth): dispatch the click on the
    // disabled button to prove the toast path itself.
    await panel.openLiked();
    await expect(panel.copyButton).toBeDisabled();
    await panel.copyButton.dispatchEvent('click');
    await expect(page.locator('.toast.show')).toHaveText('No liked items');

    // Toggle the liked panel shut again — each topbar toggle switches only
    // its own side, so both panels would be `.open` at once and the foot
    // locator would go strict-mode ambiguous.
    await page.locator('[data-panel="liked"]').click();
    await expect(panel.likedPanel).toBeHidden();

    // Same for the suggested panel.
    await panel.openSuggested();
    await expect(panel.copyButton).toBeDisabled();
    await panel.copyButton.dispatchEvent('click');
    await expect(page.locator('.toast.show')).toHaveText('Nothing swiped yet');
  });

  test('undo reports what it undid (and nothing-to-undo)', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);

    // Nothing swiped yet — the toast says so.
    await stage.undo();
    await expect(page.locator('.toast.show')).toHaveText('Nothing to undo');

    // Like one item, undo it — the toast names it, the card returns.
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(stage.undoButton).toBeEnabled(); // the fly-off settled
    await stage.undo();
    await expect(page.locator('.toast.show')).toHaveText('Undo: Interstellar');
    await expect(stage.progressLabel).toHaveText('0 / 3 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');
  });
});