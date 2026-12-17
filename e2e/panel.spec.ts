/**
 * E2E tests — panel interactions (liked/suggested lists): the topbar
 * badges open them, rows carry the generic 🃏 glyph + name + description
 * (R7 D86), rows copy on click/Enter/Space (D91), the foot carries the
 * copy-list + close buttons, and hovering a row previews the item's OWN
 * image (D88) — rows without an image show none.
 */

import { test, expect } from '@playwright/test';
import { PanelPage } from './pages/panel.page';
import { StagePage } from './pages/stage.page';
import { PreviewPage } from './pages/preview.page';
import {
  openApp,
  waitForStartScreen,
  injectPool,
  grantClipboard,
  installClipboardHook,
} from './helpers';

const FIXTURE_IMAGE = 'https://example.com/preview-fixture.png';

/** A 1×1 transparent PNG — the hermetic answer for the mocked image URL. */
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Counts the clipboard writes the capture hook recorded. */
function writeCount(page: import('@playwright/test').Page): () => Promise<number> {
  return () =>
    page.evaluate(() => {
      const w = window as unknown as { __clipboardWrites?: string[] };
      return w.__clipboardWrites?.length ?? 0;
    });
}

test.describe('Panel interactions', () => {
  test('the topbar badge opens the liked panel; rows carry glyph, name and description', async ({
    page,
  }) => {
    await openApp(page);

    // The liked badge stays hidden while the list is empty (count 0).
    const likedBadge = page.locator('[data-panel="liked"] .badge-count');
    await expect(likedBadge).toBeHidden();

    // One like fills it — the badge counts.
    const stage = new StagePage(page);
    await stage.like();
    await expect(likedBadge).toHaveText('1');

    const panel = new PanelPage(page);
    await panel.openLiked();
    await expect(panel.likedPanel).toBeVisible();

    // One row shape for every item (R7 D86): the generic 🃏 glyph, the
    // name and the description.
    const row = panel.likedPanel.locator('.match-row').first();
    await expect(row).toBeVisible();
    await expect(row.locator('.match-glyph')).toHaveText('🃏');
    await expect(row.locator('.info strong')).toHaveText('Interstellar');
    await expect(row.locator('.info small')).toHaveText('Sci-Fi, 169 min');
  });

  test('the suggested panel opens from its badge and lists the swiped item', async ({ page }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.nope(); // Interstellar lands in the block-list
    await expect(page.locator('[data-panel="suggested"] .badge-count')).toHaveText('1');

    const panel = new PanelPage(page);
    await panel.openSuggested();
    await expect(panel.suggestedPanel).toBeVisible();
    // The rename (D92): the panel is titled «Swiped items» — it
    // holds EVERYTHING swiped — and the foot button names its list (the
    // panels sit side by side, so «Copy list» alone was ambiguous).
    await expect(panel.suggestedPanel.locator('.panel-head h3')).toContainText('Swiped items');
    await expect(panel.copyButton).toHaveText('Copy swiped list');
    await expect(
      panel.suggestedPanel.locator('.match-row').first().locator('.info strong'),
    ).toHaveText('Interstellar');
  });

  test('rows copy on click, Enter and Space', async ({ page, context }) => {
    await grantClipboard(context);
    // The capture hook on BOTH engines: the toast slot replaces its
    // message, so counting the recorded writes proves EVERY activation
    // (click, Enter, Space) actually copied.
    await installClipboardHook(page);
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');

    const panel = new PanelPage(page);
    await panel.openLiked();
    const row = panel.openPanel.locator('.match-row').first();
    const writes = writeCount(page);

    // Click.
    await row.click();
    await expect(page.locator('.toast.show')).toHaveText('Copied: Interstellar');
    await expect.poll(writes).toBe(1);

    // Enter on the focused row (keyboard parity with the click).
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.toast.show')).toHaveText('Copied: Interstellar');
    await expect.poll(writes).toBe(2);

    // Space on the focused row — the row handler copies; the app-level
    // Space handler defers to the focused [role="button"] (no zoom).
    await page.keyboard.press(' ');
    await expect(page.locator('.toast.show')).toHaveText('Copied: Interstellar');
    await expect.poll(writes).toBe(3);
    await expect(page.locator('.zoom.open')).toHaveCount(0);
  });

  test('the foot carries the copy-list and close buttons; both close paths work', async ({
    page,
  }) => {
    await openApp(page);

    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 3 items');

    const panel = new PanelPage(page);
    await panel.openLiked();

    // The foot: the copy button (enabled with items — it names its list)
    // + the ghost Close.
    await expect(panel.copyButton).toHaveText('Copy liked list');
    await expect(panel.copyButton).toBeEnabled();
    await expect(panel.footCloseButton).toHaveText('Close');

    // The head close button closes the panel.
    await panel.close();
    await expect(panel.likedPanel).toBeHidden();

    // …and so does the foot close button.
    await panel.openLiked();
    await panel.footCloseButton.click();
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

  test('hovering a row previews the item image; image-less rows show none', async ({ page }) => {
    // The preview shows the item's OWN image URL (R7 Phase A, D88). The
    // fixture image stays hermetic: a route answers the third-party URL.
    await page.route('**/preview-fixture.png', async (route) => {
      await route.fulfill({ contentType: 'image/png', body: PNG_1PX });
    });
    await page.goto('/');
    await waitForStartScreen(page);
    // ONE group with two items: one carrying an image, one not — no
    // picker needed (the single group loads as the active key).
    await injectPool(page, {
      key: 'preview-probe',
      items: [
        { name: 'Kerze', image: FIXTURE_IMAGE },
        { name: 'Docht' },
      ],
    });
    await page.reload();
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.progress-label')).toHaveText('0 / 2 items', { timeout: 15_000 });

    // Like both items so the liked panel has a row for each case.
    const stage = new StagePage(page);
    await stage.like(); // Kerze
    await expect(stage.progressLabel).toHaveText('1 / 2 items');
    await expect(stage.likeButton).toBeEnabled();
    await stage.like(); // Docht
    await expect(stage.progressLabel).toHaveText('2 / 2 items');

    // The drained state opened the refill dialog by itself (D105) — its
    // shell-inert backdrop swallows the topbar, so the panel entry cannot
    // open behind it. Close it once: a manual close does NOT re-arm the
    // auto-open (C4 guard), the topbar stays live.
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);

    const panel = new PanelPage(page);
    await panel.openLiked();

    // Row 0 (Kerze) carries an image — the hover preview shows it.
    const preview = new PreviewPage(page);
    await preview.show();
    await expect(page.locator('.preview.show')).toBeVisible();
    await expect(page.locator('.preview.show img')).toHaveAttribute('src', FIXTURE_IMAGE);

    // Moving the pointer away hides it again.
    await page.mouse.move(600, 500);
    await expect(page.locator('.preview.show')).toHaveCount(0);

    // Row 1 (Docht) has no image — no preview, ever.
    await panel.openPanel.locator('.match-row').nth(1).hover();
    await expect(page.locator('.preview.show')).toHaveCount(0);
  });
});