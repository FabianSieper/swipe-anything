/**
 * E2E tests — the 3D stage's lifecycle contract (REQUIREMENTS §5.4): the
 * canvas renders in both supported engines, and a WebGL failure is announced
 * explicitly (html[data-scene="unavailable"]) instead of hiding the canvas
 * silently — a silent vanish would let a webkit-only regression pass the
 * whole suite.
 */

import { test, expect } from '@playwright/test';
import { openApp, waitForStartScreen, injectFixturePools } from './helpers';

/** Blocks every WebGL context so the scene takes its degrade path. */
const BLOCK_WEBGL = () => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
    if (/webgl/i.test(contextId)) return null;
    return (original as unknown as (...args: unknown[]) => unknown).apply(this, [contextId, ...rest]);
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
};

test.describe('Stage lifecycle', () => {
  test('the scene renders on boot (both engines)', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('canvas.bg-canvas')).toBeVisible();
  });

  test('a WebGL failure hides the canvas AND announces itself', async ({ page }) => {
    await page.addInitScript(BLOCK_WEBGL);
    // Fresh start: the how-to card (D73) — inject the fixture pools so the
    // mtg-cards tile this test clicks carries data.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectFixturePools(page);
    await page.reload();
    await expect(page.locator('.mode-select')).toBeVisible({ timeout: 15_000 });

    // The degrade path ran: canvas hidden, explicit marker — never silent.
    await expect(page.locator('canvas.bg-canvas')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'unavailable');

    // …and the app keeps working without the stage.
    await page.locator('.mode-option[data-category="mtg-cards"]').click();
    await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
  });
});