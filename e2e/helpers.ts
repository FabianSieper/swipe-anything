/**
 * Shared e2e helpers.
 *
 * The app shows a full-screen mode-select on boot (todo §4.5.1) and every
 * swipe persists to the server's data files — so tests must (a) dismiss the
 * start screen and (b) reset the data between tests.
 */

import { Page, APIRequestContext, expect } from '@playwright/test';

export type Mode = 'mtg' | 'geschenke';

/** Restore the server's data files to the seed snapshots. */
export async function resetData(request: APIRequestContext): Promise<void> {
  const res = await request.post('/__test/reset');
  expect(res.ok()).toBeTruthy();
}

/**
 * Open the app, pick a mode on the start screen and wait until the session
 * has loaded (the progress label shows a non-zero total).
 */
export async function openApp(page: Page, mode: Mode = 'mtg'): Promise<void> {
  await page.goto('/');

  const select = page.locator('.mode-select');
  await expect(select).toBeVisible();
  await page
    .locator(mode === 'geschenke' ? '.mode-option:has-text("Geschenke")' : '.mode-option:has-text("MTG")')
    .click();
  await expect(select).toBeHidden();

  // Wait for the data: "0 / 0 …" while loading → "0 / 8 cards" once loaded.
  await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
}