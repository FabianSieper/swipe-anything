/**
 * E2E tests — the zoom overlay (Space toggles it, arrows swipe while
 * zoomed; REQUIREMENTS.md §3 item 7).
 *
 * Covers: open/close/toggle, Escape + backdrop close, the full face
 * (name, description, the price when set — D86), the 🃏 fallback for
 * items without an image, the item's own image when set (route-mocked to
 * stay hermetic, D88), the broken-image fallback, the re-zoom after a
 * zoomed swipe and the no-re-zoom on an exhausted pool.
 */

import { test, expect, Page } from '@playwright/test';
import { ZoomPage } from './pages/zoom.page';
import { StagePage } from './pages/stage.page';
import { openApp, injectPool, waitForStartScreen } from './helpers';

/** A 1x1 transparent PNG — the route-mocked image body. */
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Boots a single-item probe group: the app must have booted once (the
 * database exists) before the IDB inject; after the reload the one group
 * auto-dismisses the start screen (N2) and lands on the item.
 */
async function openProbe(page: Page, item: Record<string, unknown>): Promise<void> {
  await page.goto('/');
  await waitForStartScreen(page);
  await injectPool(page, { key: 'zoom-probe', items: [item] });
  await page.reload();
  await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('.progress-label')).toHaveText('0 / 1 items', { timeout: 15_000 });
}

test.describe('Zoom overlay', () => {
  test('Space opens and closes the zoom', async ({ page }) => {
    await openApp(page);

    const zoom = new ZoomPage(page);
    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeVisible();
    await expect(zoom.zoom).toHaveClass(/open/);

    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeHidden();
  });

  test('Escape closes the zoom', async ({ page }) => {
    await openApp(page);

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.zoom')).toBeHidden();
  });

  test('clicking the backdrop closes the zoom', async ({ page }) => {
    await openApp(page);

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();

    // The backdrop fills the screen; the card sits in the middle.
    await page.mouse.click(20, 20);
    await expect(page.locator('.zoom')).toBeHidden();
  });

  test('the zoom shows the full face of the current item', async ({ page }) => {
    await openApp(page); // movie-nights — Interstellar is on top

    const zoom = new ZoomPage(page);
    await page.keyboard.press('Space');
    await expect(zoom.zoom).toBeVisible();

    // The overlay shows exactly the card that is on top of the stack —
    // name + description, the 🃏 fallback (no image on the fixture items)
    // and no price line (the items carry none).
    await expect(zoom.zoomName).toHaveText('Interstellar');
    await expect(page.locator('.zoom-desc')).toHaveText('Sci-Fi, 169 min');
    await expect(page.locator('.zoom .art-fallback')).toBeVisible();
    await expect(page.locator('.zoom .art-fallback')).toHaveText('🃏');
    await expect(page.locator('.zoom-img')).toHaveCount(0);
    await expect(page.locator('.zoom-price')).toHaveCount(0);
  });

  test('the zoom shows the price when the item carries one', async ({ page }) => {
    await openProbe(page, {
      name: 'Kerze',
      description: 'Handgegossen, 200 g',
      price: '19,99 €',
    });

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();
    await expect(page.locator('.zoom-name')).toHaveText('Kerze');
    await expect(page.locator('.zoom-desc')).toHaveText('Handgegossen, 200 g');
    // The price line (D86) sits where the old Scryfall price used to.
    await expect(page.locator('.zoom-price')).toHaveText('19,99 €');
    // No image → the 🃏 fallback face.
    await expect(page.locator('.art-fallback')).toBeVisible();
  });

  test('an item with an image shows it in the zoom (route-mocked)', async ({ page }) => {
    // Hermetic (REQUIREMENTS §8): the third-party image URL is answered
    // by a local route — the suite never touches the network.
    await page.route('**/zoom-fixture.png', (route) =>
      route.fulfill({ contentType: 'image/png', body: PNG_1PX }),
    );
    await openProbe(page, { name: 'Kerze', image: 'https://example.com/zoom-fixture.png' });

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();
    await expect(page.locator('.zoom-name')).toHaveText('Kerze');
    await expect(page.locator('.zoom-img')).toBeVisible();
    await expect(page.locator('.zoom-img')).toHaveAttribute(
      'src',
      'https://example.com/zoom-fixture.png',
    );
    // The image replaces the fallback face — both never show at once.
    await expect(page.locator('.art-fallback')).toHaveCount(0);
  });

  test('a broken image falls back to the 🃏 face (route abort)', async ({ page }) => {
    await page.route('**/zoom-broken.png', (route) => route.abort());
    await openProbe(page, { name: 'Defekt', image: 'https://example.com/zoom-broken.png' });

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toBeVisible();

    // The image error degrades to the 🃏 fallback — never the browser's
    // broken-image icon (REQUIREMENTS §3 item 7).
    await expect(page.locator('.zoom-img')).toHaveCount(0);
    await expect(page.locator('.art-fallback')).toBeVisible();
    await expect(page.locator('.art-fallback')).toHaveText('🃏');
  });

  test('arrows decide while zoomed and re-zoom on the next card', async ({ page }) => {
    await openApp(page); // movie-nights: Interstellar, Whiplash, Past Lives

    const zoom = new ZoomPage(page);
    const stage = new StagePage(page);
    // The OPEN overlay — scoped to the class: the closed .zoom stays
    // computed-visible through its 0.25s visibility transition and most
    // of the fly-off, so a bare visibility check would pass mid-flight
    // (and a decision pressed then would be swallowed by the busy gate).
    const openZoom = page.locator('.zoom.open');
    await page.keyboard.press('Space');
    await expect(openZoom).toBeVisible();
    await expect(zoom.zoomName).toHaveText('Interstellar');

    // Like while zoomed: the session advances and the overlay comes back
    // on the next card (re-zoom).
    await page.keyboard.press('ArrowRight');
    await expect(stage.progressLabel).toHaveText('1 / 3 items');
    await expect(openZoom).toBeVisible();
    await expect(openZoom.locator('.zoom-name')).toHaveText('Whiplash');

    // Reject while zoomed works the same way.
    await page.keyboard.press('ArrowLeft');
    await expect(stage.progressLabel).toHaveText('2 / 3 items');
    await expect(openZoom).toBeVisible();
    await expect(openZoom.locator('.zoom-name')).toHaveText('Past Lives');

    // The last item empties the pool: the swipe decides, but there is no
    // card left to re-zoom on — the empty state shows instead, and the
    // drained state opens the refill dialog by itself (D105).
    await page.keyboard.press('ArrowRight');
    await expect(stage.progressLabel).toHaveText('3 / 3 items');
    await expect(zoom.zoom).toBeHidden();
    await expect(page.locator('.empty')).toBeVisible();
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
  });
});