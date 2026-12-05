/**
 * E2E tests — the cursor ring handover (REQUIREMENTS.md §5): over the
 * stage card the 3D ring hides behind the opaque DOM card and a matching
 * round DOM ring rides the cursor; leaving the card hands the ring back.
 */

import { test, expect } from '@playwright/test';
import { openApp, resetData } from './helpers';

test.describe('Cursor ring', () => {
  test.beforeEach(async ({ page }) => {
    await resetData(page.request);
  });

  test('the DOM ring rides the cursor over the card and hides off it', async ({ page }) => {
    await openApp(page);
    const box = (await page.locator('.card.top').boundingBox())!;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.card-ring')).toHaveClass(/on/);

    // Below the card is water: the DOM ring hands the cursor back.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 100);
    await expect(page.locator('.card-ring')).not.toHaveClass(/on/);
  });
});