/**
 * Expanding topbar buttons (D94, D96): at rest the row is a compact icon
 * strip (each label clipped to zero width); on hover the glyph morphs into
 * its text label and the button grows into a pill — swelling symmetrically
 * around its glyph (D96): the progress display narrows by half the growth,
 * the pill's left edge lands in the freed width while the right-hand
 * neighbours are nudged along into the row's free glass. The labels are
 * decorative (aria-hidden) — the accessible names stay the full titles.
 */
import { test, expect } from '@playwright/test';
import { openApp } from './helpers';

test.describe('Expanding topbar buttons (D94, D96)', () => {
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
    // the visibility retry window) and nudges the right-hand neighbour
    // right — by half the growth now (D96: the other half comes out of
    // the progress display) — into the free glass.
    const before = (await liked.boundingBox())!.x;
    await suggested.hover();
    await expect(label).toBeVisible();
    await expect(label).toHaveText('Show swiped');
    await page.waitForTimeout(500); // let the morph + yield settle
    const after = (await liked.boundingBox())!.x;
    expect(after).toBeGreaterThan(before);

    // Leaving the hover collapses the label again.
    await page.locator('.logo').hover();
    await expect(label).toBeHidden();
  });

  test('the pill swells symmetrically and the progress display yields the left half', async ({
    page,
  }) => {
    await openApp(page);

    const suggested = page.locator('[data-panel="suggested"]');
    const progress = page.locator('.progress-wrap');

    const restPill = (await suggested.boundingBox())!;
    const restBar = (await progress.boundingBox())!;

    await suggested.hover();
    await expect(suggested.locator('.expand-label')).toBeVisible();
    await page.waitForTimeout(600); // morph + yield settle (0.44s transitions)
    const grownPill = (await suggested.boundingBox())!;
    const grownBar = (await progress.boundingBox())!;

    // The pill swells half to each side of its glyph: the left and the
    // right edge move by the same amount (the growth is split evenly).
    const leftShift = restPill.x - grownPill.x;
    const rightShift = grownPill.x + grownPill.width - (restPill.x + restPill.width);
    expect(leftShift).toBeGreaterThan(4); // it really grew ("Show swiped")
    expect(Math.abs(leftShift - rightShift)).toBeLessThanOrEqual(1.5);

    // The left half comes out of the progress display: the bar narrowed
    // by (about) the width the pill moved left — the space was made,
    // not overlapped (D96).
    const barShrink = restBar.width - grownBar.width;
    expect(barShrink).toBeGreaterThan(4);
    expect(Math.abs(barShrink - leftShift)).toBeLessThanOrEqual(1.5);

    // Leaving the hover grows the bar back to its rest width.
    await page.locator('.logo').hover();
    await page.waitForTimeout(600);
    const settledBar = (await progress.boundingBox())!;
    expect(Math.abs(settledBar.width - restBar.width)).toBeLessThanOrEqual(1);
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
