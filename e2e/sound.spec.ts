/**
 * E2E tests — the hover-sound mute toggle (REQUIREMENTS.md §3).
 *
 * The tick itself is inaudible in a headless browser; what is testable is
 * the toggle: initial state, the flip, and persistence across a reload
 * (localStorage).
 */

import { test, expect } from '@playwright/test';
import { openApp, resetData } from './helpers';

test.describe('Sound toggle', () => {
  test.beforeEach(async ({ page }) => {
    await resetData(page.request);
  });

  test('the topbar sound button flips and persists its state', async ({ page }) => {
    await openApp(page);
    const btn = page.locator('[data-sound]');
    await expect(btn).toHaveAttribute('aria-pressed', 'true');

    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('swipe-sound-muted'))).toBe('1');

    // The state survives a reload.
    await page.reload();
    await expect(page.locator('[data-sound]')).toHaveAttribute('aria-pressed', 'false');
  });
});