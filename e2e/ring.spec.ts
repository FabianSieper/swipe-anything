/**
 * E2E tests — the cursor-ring surface rule (REQUIREMENTS.md §5): over the
 * stage card the 3D ring hides behind the opaque DOM card and the card's
 * tilted DOM twin rides the cursor; over every other visible UI object
 * (action buttons, empty state, …) the flat twin rides the cursor while the
 * 3D ring hides; over the topbar and the water the twin stays off and the
 * water ring keeps showing.
 */

import { test, expect } from '@playwright/test';
import { StagePage } from './pages/stage.page';
import { openApp } from './helpers';

test.describe('Cursor ring', () => {
  test('the DOM ring rides the cursor over the card and hides off it', async ({ page }) => {
    await openApp(page);
    const box = (await page.locator('.card.top').boundingBox())!;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.card-ring')).toHaveClass(/on/);
    // The card carries its own tilted twin — the flat global one stays off.
    await expect(page.locator('.cursor-ring')).not.toHaveClass(/on/);

    // Below the card is water: the DOM ring hands the cursor back.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 100);
    await expect(page.locator('.card-ring')).not.toHaveClass(/on/);
    await expect(page.locator('.cursor-ring')).not.toHaveClass(/on/);
  });

  test('the flat ring rides the action buttons and stays off the topbar', async ({ page }) => {
    await openApp(page);

    const like = (await page.locator('.act.like').boundingBox())!;
    await page.mouse.move(like.x + like.width / 2, like.y + like.height / 2);
    await expect(page.locator('.cursor-ring')).toHaveClass(/on/);

    const undo = (await page.locator('.act.undo').boundingBox())!;
    await page.mouse.move(undo.x + undo.width / 2, undo.y + undo.height / 2);
    await expect(page.locator('.cursor-ring')).toHaveClass(/on/);

    // The topbar is chrome: no twin, the water ring keeps showing.
    const bar = (await page.locator('.topbar').boundingBox())!;
    await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
    await expect(page.locator('.cursor-ring')).not.toHaveClass(/on/);
  });

  test('the flat ring rides the start card, not the backdrop beside it', async ({ page }) => {
    // No fixtures → the how-to start screen shows. The whole modal suppresses
    // the 3D water ring (user-reported bug: it showed through the backdrop,
    // oversized and jittery near the viewport edges), and the flat twin rides
    // only the how-to card — not the dark backdrop beside it (user ask).
    await page.goto('/');
    await expect(page.locator('.howto-card')).toBeVisible({ timeout: 15_000 });

    // The backdrop margin beside the centered column: the flat twin stays
    // hidden there (the 3D ring's suppression over the whole modal is a
    // scene visual — covered by probes, not by this DOM assertion).
    await page.mouse.move(100, 360, { steps: 5 });
    await expect(page.locator('.cursor-ring')).not.toHaveClass(/on/);

    // The card itself: the flat twin rides it.
    const card = (await page.locator('.howto-card').boundingBox())!;
    await page.mouse.move(card.x + card.width / 2, card.y + 40, { steps: 5 });
    await expect(page.locator('.cursor-ring')).toHaveClass(/on/);
  });

  test('the flat ring rides the empty state card', async ({ page }) => {
    await openApp(page);

    // Swipe through the whole fixture pool until the empty state shows
    // (the default active group «movie-nights» carries 3 items; R7 unit).
    const stage = new StagePage(page);
    for (let i = 1; i <= 3; i++) {
      await page.keyboard.press('ArrowRight');
      await expect(stage.progressLabel).toHaveText(`${i} / 3 items`, { timeout: 5_000 });
      if (i < 3) await expect(stage.undoButton).toBeEnabled({ timeout: 5_000 });
    }
    const empty = page.locator('.empty');
    await expect(empty).toBeVisible();

    // The drained state opens the refill dialog by itself (D105) — close
    // it again so the empty card is exposed for the ring test.
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);

    const box = (await empty.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.cursor-ring')).toHaveClass(/on/);
  });
});
