/**
 * Shared e2e helpers.
 *
 * The app shows a full-screen category-select on boot (REQUIREMENTS.md §2)
 * and every swipe persists to the server's data files — so tests must
 * (a) dismiss the start screen and (b) reset the data between tests.
 */

import { Page, APIRequestContext, expect } from '@playwright/test';

/** Swipe-category ids (mirror of src/app/data/categories.ts). */
export type Category = 'mtg-cards' | 'mtg-commanders' | 'geschenke';

/** Restore the server's data files to the seed snapshots. */
export async function resetData(request: APIRequestContext): Promise<void> {
  const res = await request.post('/__test/reset');
  expect(res.ok()).toBeTruthy();
}

/**
 * Open the app, pick a swipe category on the start screen and wait until the
 * session has loaded (the progress label shows a non-zero total).
 */
export async function openApp(page: Page, category: Category = 'mtg-cards'): Promise<void> {
  await page.goto('/');

  const select = page.locator('.mode-select');
  await expect(select).toBeVisible();
  await page.locator(`.mode-option[data-category="${category}"]`).click();
  await expect(select).toBeHidden();

  // Wait for the data: "0 / 0 …" while loading → "0 / 8 cards" once loaded.
  await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
}

/**
 * Reads the clipboard. Callers must have granted `clipboard-read` (see
 * context.grantPermissions) and the page must be focused.
 */
export async function readClipboard(page: Page): Promise<string> {
  await page.bringToFront();
  return page.evaluate(() => navigator.clipboard.readText());
}

/**
 * Drags the top card horizontally by `dx` pixels (positive = right/like) and
 * releases — the drag-swipe gesture.
 */
export async function dragCard(page: Page, dx: number): Promise<void> {
  const card = page.locator('.card.top');
  const box = await card.boundingBox();
  if (!box) throw new Error('top card has no bounding box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  // Step in small increments so the drag registers as a real gesture.
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy, { steps: 2 });
  }
  await page.mouse.up();
}