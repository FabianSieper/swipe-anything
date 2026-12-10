/**
 * Expanding topbar buttons (D94): at rest the row is a compact icon strip
 * (each label clipped to zero width); on hover the glyph morphs into its
 * text label and the button grows into a pill, sliding the right-hand
 * neighbours right into the row's free glass. The labels are decorative
 * (aria-hidden) — the accessible names stay the full titles.
 */
import { test, expect } from '@playwright/test';
import { openApp } from './helpers';

test.describe('Expanding topbar buttons (D94)', () => {
  test('the hover label is collapsed at rest, unrolls on hover and pushes right', async ({
    page,
  }) => {
    await openApp(page);

    const suggested = page.locator('[data-panel="suggested"]');
    const label = suggested.locator('.expand-label');
    const liked = page.locator('[data-panel="liked"]');

    // At rest the label is clipped to zero width — the row is icons only.
    await expect(label).toBeHidden();

    // Hovering morphs the glyph into the label (the unroll settles inside
    // the visibility retry window) and slides the right-hand neighbour
    // right into the free glass.
    const before = (await liked.boundingBox())!.x;
    await suggested.hover();
    await expect(label).toBeVisible();
    await expect(label).toHaveText('Show swiped');
    await page.waitForTimeout(500); // let the morph + push settle
    const after = (await liked.boundingBox())!.x;
    expect(after).toBeGreaterThan(before);

    // Leaving the hover collapses the label again.
    await page.locator('.logo').hover();
    await expect(label).toBeHidden();
  });

  test('every expanding button carries its hover label', async ({ page }) => {
    await openApp(page);
    const labels: Array<[string, string]> = [
      ['[data-paste]', 'Add'],
      ['[data-brief]', 'Export'],
      ['[data-data]', 'Delete'],
      ['[data-panel="suggested"]', 'Show swiped'],
      ['[data-panel="liked"]', 'Show Liked'],
    ];
    for (const [selector, text] of labels) {
      await expect(page.locator(`${selector} .expand-label`)).toHaveText(text);
    }
  });
});