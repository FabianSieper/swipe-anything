/**
 * Shared e2e helpers.
 *
 * The app shows a full-screen category-select on boot (REQUIREMENTS.md §2)
 * and every swipe persists to the server's data files — so tests must
 * (a) dismiss the start screen and (b) reset the data between tests.
 */

import { Page, APIRequestContext, BrowserContext, expect } from '@playwright/test';

/** Swipe-category ids (mirror of src/app/data/categories.ts). */
export type Category = 'mtg-cards' | 'mtg-commanders' | 'geschenke';

/** Restore the server's data files to the seed snapshots. */
export async function resetData(request: APIRequestContext): Promise<void> {
  const res = await request.post('/__test/reset');
  expect(res.ok()).toBeTruthy();
}

/**
 * Grants clipboard permissions for the copy tests. Chromium grants both.
 * WebKit (1.65.x) does NOT accept `clipboard-write` once the context has a
 * page — its per-page permission path (Emulation.grantPermissions) only
 * knows `clipboard-read` — so the combined grant throws there and we fall
 * back to the read grant. WebKit's read-BACK stays impossible regardless
 * (readText refuses even with activation): the copy tests capture the
 * app's writeText there (installClipboardHook).
 */
export async function grantClipboard(context: BrowserContext): Promise<void> {
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  } catch {
    try {
      await context.grantPermissions(['clipboard-read']);
    } catch {
      /* nothing grantable — the hook covers the WebKit read side */
    }
  }
}

/**
 * WebKit refuses `clipboard.readText()` even with user activation (no
 * permission model to grant). For WebKit runs the copy tests install this
 * hook instead: it records every writeText before the app loads, and
 * readClipboard returns the last recorded write. Chromium keeps reading the
 * real clipboard.
 */
export async function installClipboardHook(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __clipboardWrites?: string[] };
    w.__clipboardWrites = [];
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = (text: string) => {
      w.__clipboardWrites!.push(text);
      return write(text);
    };
  });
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
 * Reads the clipboard. Chromium/Firefox: callers must have granted
 * `clipboard-read` (see grantClipboard) and the page must be focused.
 * WebKit (installClipboardHook): returns the last writeText the app made —
 * readText is not allowed there.
 */
export async function readClipboard(page: Page): Promise<string> {
  await page.bringToFront();
  const captured = await page.evaluate(() => {
    const w = window as unknown as { __clipboardWrites?: string[] };
    const writes = w.__clipboardWrites;
    return Array.isArray(writes) && writes.length ? writes[writes.length - 1] : null;
  });
  if (captured !== null) return captured;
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