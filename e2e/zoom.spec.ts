/**
 * E2E tests — the zoom overlay (Space toggles it, arrows swipe while zoomed).
 *
 * Covers: open/close/toggle, Escape + backdrop close, and the re-zoom after a
 * zoomed swipe (the overlay must come back showing the next card).
 */

import { test, expect } from '@playwright/test';
import { ZoomPage } from './pages/zoom.page';
import { StagePage } from './pages/stage.page';
import { openApp, MOCK_CARD_PNG, scryfallRequestName } from './helpers';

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

test.describe('Zoom art (MTG)', () => {
  test('art landing while the zoom is open re-renders it (cache revision)', async ({ page }) => {
    // Hold every Scryfall call until the test releases it: the art is then
    // GUARANTEED to land after the zoom opened — the cache-revision
    // re-render (review-2 fix, pinned by review-5 T-4) must pick it up.
    // The app queries Scryfall directly (R5): a search first (the lookup
    // accepts the hit only when the name matches — the mock answers with
    // the requested name, so the search path is the one that lands), in
    // the shape of the endpoint that was asked.
    const releases: Array<() => void> = [];
    await page.route('**api.scryfall.com/**', async (route) => {
      const url = new URL(route.request().url());
      const name = scryfallRequestName(url);
      const card = { name, image_uris: { normal: MOCK_CARD_PNG }, prices: { eur: '1.50' } };
      await new Promise<void>((resolve) => releases.push(resolve));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(url.pathname.includes('/search') ? { data: [card] } : card),
      });
    });

    // Own route first, so openApp must NOT add the global mock (the later
    // registration would win and the hold would never fire).
    await openApp(page, 'mtg-cards', { mockCards: false });
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toHaveClass(/open/);
    await expect(page.locator('.zoom .art-fallback')).toBeVisible(); // art not landed yet

    releases.forEach((resolve) => resolve());

    await expect(page.locator('.zoom-img')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.zoom-price')).toHaveText('€1.50');
    await expect(page.locator('.zoom')).toHaveClass(/open/); // overlay stayed open
  });
});