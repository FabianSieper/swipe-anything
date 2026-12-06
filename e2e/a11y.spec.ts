/**
 * Focus containment (review 4 findings F-1/F-2).
 *
 * The start screen is a modal dialog (REQUIREMENTS §2.1) and the zoom overlay
 * is modal-like (§3.7): while either is up, the app shell behind must be
 * `inert` so Tab/AT cannot reach background controls (the reviewer could
 * switch category *behind* the still-open start dialog). And closed menus
 * must keep their buttons out of the tab order (the export format buttons
 * used to stay focusable while invisible).
 */
import { test, expect } from '@playwright/test';
import { openApp, waitForStartScreen, injectPool } from './helpers';

/** True when the focused element is the body or inside `sel`. */
function focusedInside(page: import('@playwright/test').Page, sel: string): Promise<boolean> {
  return page.evaluate((selector) => {
    const el = document.activeElement;
    return el === document.body || (el instanceof Element && el.closest(selector) !== null);
  }, sel);
}

test.describe('Focus containment', () => {
  test('the start dialog makes the app shell inert and traps Tab', async ({ page }) => {
    // Fresh start: the how-to card (D73). Inject a pool and reload so the
    // test runs on the TILE screen it was written for.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'anna',
      items: [{ name: 'Kerze' }],
      extraSections: { meta: { name: 'Anna' } },
    });
    await page.reload();
    const select = page.locator('.mode-select');
    await expect(select).toBeVisible({ timeout: 15_000 });

    // The shell behind the dialog is inert (no focus, no AT exposure).
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector('.app-content')?.hasAttribute('inert'))
      )
      .toBe(true);

    // A blind Tab walk never leaves the dialog.
    const escapees: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Tab');
      const ok = await focusedInside(page, '.mode-select');
      if (!ok) {
        escapees.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return el ? el.tagName + '.' + String(el.className).split(' ')[0] : 'null';
          })
        );
      }
    }
    expect(escapees).toEqual([]);

    // Dismissing lifts the inert flag.
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(select).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector('.app-content')?.hasAttribute('inert'))
      )
      .toBe(false);
  });

  test('the open zoom keeps Tab inside the overlay', async ({ page }) => {
    await openApp(page, 'geschenke');
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toHaveClass(/open/);

    const escapees: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      const ok = await focusedInside(page, '.zoom');
      if (!ok) {
        escapees.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return el ? el.tagName + '.' + String(el.className).split(' ')[0] : 'null';
          })
        );
      }
    }
    expect(escapees).toEqual([]);
  });

  test('closed export menu keeps its buttons out of the tab order', async ({ page }) => {
    await openApp(page);
    const tabindex = () =>
      page.evaluate(
        () => document.querySelector('.export-format-btn')?.getAttribute('tabindex')
      );

    expect(await tabindex()).toBe('-1'); // closed: not tabbable
    await page.locator('[data-export]').click();
    expect(await tabindex()).toBe('0'); // open: tabbable
    await page.keyboard.press('Escape');
    expect(await tabindex()).toBe('-1');
  });

  test('picking a tile drops focus so an immediate Space zooms', async ({ page }) => {
    // Fresh start: the how-to card (D73) — inject a pool so the tiles
    // (and the geschenke tile this test clicks) are there.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'anna',
      items: [{ name: 'Kerze' }],
      extraSections: { meta: { name: 'Anna' } },
    });
    await page.reload();
    await page.locator('.mode-option[data-category="geschenke"]').click();

    // choose() blurs the tile synchronously (REQUIREMENTS §2.1): focus never
    // rests on a soon-hidden element…
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

    // …so a Space pressed inside the 0.4s fade window zooms instead of
    // re-activating the tile (the review-2 race, pinned by review-5 T-3).
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toHaveClass(/open/);
  });
});