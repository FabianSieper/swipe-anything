/**
 * E2E tests — the card face (REQUIREMENTS.md §3/§4): name, description,
 * the price line when the item carries one (D86 — where the old Scryfall
 * price sat, N13), the item's own image when set (R7 Phase A, D88 — the
 * item image is the ONLY image path) and the 🃏 medallion otherwise. A
 * broken image URL degrades to the medallion, never to the browser's
 * broken-image icon (§4 item 2).
 *
 * Item images arrive as third-party URLs (paste import, D58): every spec
 * that injects one answers it through a route mock (or abort), so the
 * suite stays hermetic (REQUIREMENTS §8).
 */

import { test, expect, Page } from '@playwright/test';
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
  await injectPool(page, { key: 'stage-probe', items: [item] });
  await page.reload();
  await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('.progress-label')).toHaveText('0 / 1 items', { timeout: 15_000 });
}

test.describe('Card face', () => {
  test('a plain item shows name, description and the medallion', async ({ page }) => {
    await openApp(page); // movie-nights — the fixture items carry no image

    await expect(page.locator('.card.top .card-name')).toHaveText('Interstellar');
    await expect(page.locator('.card.top .card-desc')).toHaveText('Sci-Fi, 169 min');
    // No image on the item → the 🃏 medallion stands in (D88).
    await expect(page.locator('.card.top .gift-medallion')).toBeVisible();
    await expect(page.locator('.card.top .gift-medallion')).toHaveText('🃏');
    await expect(page.locator('.card.top img.gift-img')).toHaveCount(0);
    // No price / no tags set → those face lines stay hidden.
    await expect(page.locator('.card.top .gift-meta')).toHaveCount(0);
    await expect(page.locator('.card.top .tag-chips')).toHaveCount(0);
  });

  test('the price line and the tag chips render when the item carries them', async ({ page }) => {
    await openProbe(page, {
      name: 'Kerze',
      description: 'Handgegossen, 200 g',
      price: '19,99 €',
      tags: ['home', 'warm'],
    });

    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await expect(page.locator('.card.top .card-desc')).toHaveText('Handgegossen, 200 g');
    // The price line (D86) sits where the old Scryfall price used to.
    await expect(page.locator('.card.top .gift-meta')).toHaveText('19,99 €');
    await expect(page.locator('.card.top .tag-chips li')).toHaveText(['home', 'warm']);
  });

  test('the item image renders when set (route-mocked)', async ({ page }) => {
    // Hermetic (REQUIREMENTS §8): the third-party image URL is answered
    // by a local route — the suite never touches the network.
    await page.route('**/stage-fixture.png', (route) =>
      route.fulfill({ contentType: 'image/png', body: PNG_1PX }),
    );
    await openProbe(page, { name: 'Kerze', image: 'https://example.com/stage-fixture.png' });

    await expect(page.locator('.card.top img.gift-img')).toBeVisible();
    await expect(page.locator('.card.top img.gift-img')).toHaveAttribute(
      'src',
      'https://example.com/stage-fixture.png',
    );
    // The image replaces the medallion — both never show at once.
    await expect(page.locator('.card.top .gift-medallion')).toHaveCount(0);
    // D93 full-bleed: a live image flips the art to the has-image layout.
    await expect(page.locator('.card.top .card-art')).toHaveClass(/has-image/);
  });

  test('a broken image falls back to the medallion (route abort)', async ({ page }) => {
    await page.route('**/stage-broken.png', (route) => route.abort());
    await openProbe(page, { name: 'Defekt', image: 'https://example.com/stage-broken.png' });

    // The image error degrades to the medallion — never the browser's
    // broken-image icon (REQUIREMENTS §4 item 2).
    await expect(page.locator('.card.top .card-name')).toHaveText('Defekt');
    await expect(page.locator('.card.top img.gift-img')).toHaveCount(0);
    await expect(page.locator('.card.top .gift-medallion')).toBeVisible();
    // The failed image drops the full-bleed class — the medallion layout
    // keeps its own framing.
    await expect(page.locator('.card.top .card-art')).not.toHaveClass(/has-image/);
  });
});