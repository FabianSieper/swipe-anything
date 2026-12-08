/**
 * E2E tests — the zoom overlay (Space toggles it, arrows swipe while zoomed).
 *
 * Covers: open/close/toggle, Escape + backdrop close, and the re-zoom after a
 * zoomed swipe (the overlay must come back showing the next card).
 */

import { test, expect } from '@playwright/test';
import { ZoomPage } from './pages/zoom.page';
import { StagePage } from './pages/stage.page';
import { openApp, waitForStartScreen, injectPool } from './helpers';

test.describe('Zoom overlay', () => {
  test('Space opens and closes the zoom', async ({ page }) => {
    await openApp(page, 'geschenke');

    const zoom = new ZoomPage(page);
    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeVisible();
    await expect(zoom.zoom).toHaveClass(/open/);

    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeHidden();
  });

  test('Escape closes the zoom', async ({ page }) => {
    await openApp(page, 'geschenke');

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.zoom')).toBeHidden();
  });

  test('clicking the backdrop closes the zoom', async ({ page }) => {
    await openApp(page, 'geschenke');

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();

    // The backdrop fills the screen; the card sits in the middle.
    await page.mouse.click(20, 20);
    await expect(page.locator('.zoom')).toBeHidden();
  });

  test('zoom shows the current gift (geschenke)', async ({ page }) => {
    await openApp(page, 'geschenke');

    const zoom = new ZoomPage(page);
    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeVisible();

    // The overlay shows exactly the card that is on top of the stack.
    await expect(zoom.zoomName).toHaveText('Puzzle');
  });

  test('swiping while zoomed advances the card and re-zooms on the next one', async ({ page }) => {
    await openApp(page, 'geschenke');

    const zoom = new ZoomPage(page);
    const stage = new StagePage(page);
    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeVisible();
    await expect(zoom.zoomName).toHaveText('Puzzle');

    await page.keyboard.press('ArrowRight'); // like while zoomed

    // The session advanced…
    await expect(stage.progressLabel).toHaveText('1 / 4 Ideen');
    // …and the overlay came back on the next card (re-zoom).
    await expect(zoom.zoom).toBeVisible();
    await expect(zoom.zoomName).toHaveText('Wolldecke');
  });
});

test.describe('Zoom (MTG)', () => {
  test('shows the fallback face + name for items without an image', async ({ page }) => {
    await openApp(page, 'mtg-cards');

    const zoom = new ZoomPage(page);
    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeVisible();
    // MTG fixture items are plain strings — no image URL — so the zoom
    // shows the fallback face plus the name (R7 Phase A, D88: the item's
    // own image is the only image path).
    await expect(zoom.zoomName).toHaveText('Sol Ring');
    await expect(page.locator('.zoom .art-fallback')).toBeVisible();
  });
});

test.describe('Zoom image path', () => {
  test('shows the item image when the item carries one', async ({ page }) => {
    // Hermetic (REQUIREMENTS §8): the third-party image URL is answered
    // by a local route.
    await page.route('**/zoom-fixture.png', async (route) => {
      await route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        ),
      });
    });
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'zoom-probe',
      items: [{ name: 'Kerze', image: 'https://example.com/zoom-fixture.png' }],
      extraSections: { meta: {} },
    });
    await page.reload();
    const select = page.locator('.mode-select');
    await expect(select).toBeVisible({ timeout: 15_000 });
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(select).toBeHidden();

    await page.keyboard.press('Space');
    const zoom = new ZoomPage(page);
    await expect(zoom.zoom).toBeVisible();
    await expect(zoom.zoomName).toHaveText('Kerze');
    await expect(page.locator('.zoom-img')).toHaveAttribute(
      'src',
      'https://example.com/zoom-fixture.png',
    );
  });
});
