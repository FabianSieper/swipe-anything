/**
 * Focus containment (review 4 findings F-1/F-2).
 *
 * The start screen is a modal dialog (REQUIREMENTS §2.1) and the zoom overlay
 * is modal-like (§3.7): while either is up, the app shell behind must be
 * `inert` so Tab/AT cannot reach background controls (the reviewer could
 * switch category *behind* the still-open start dialog).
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

/** The class of the focused element (focus-trap assertions). */
function activeClass(page: import('@playwright/test').Page): () => Promise<string> {
  return () =>
    page.evaluate(() => (document.activeElement?.className ?? '').toString());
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

  test('the data dialog is a trapped, labeled dialog; Escape closes and hands focus back', async ({
    page,
  }) => {
    await openApp(page, 'mtg-cards');
    await page.locator('[data-data]').click();

    const modal = page.locator('.data-modal');
    const dialog = page.locator('.data-card[role="dialog"]');
    await expect(modal).toHaveClass(/open/);
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAttribute('aria-labelledby', 'data-modal-title');
    // The shell behind is inert — Tab/AT cannot reach background controls.
    await expect(page.locator('.app-content')).toHaveAttribute('inert', '');

    // Focus lands on the first enabled action (the dialog owns the
    // keyboard while shown).
    await expect.poll(activeClass(page)).toContain('data-action');

    // A blind Tab walk never leaves the dialog (4 actions + close).
    const escapees: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const ok = await focusedInside(page, '.data-modal');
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

    // The confirm step moves focus to CANCEL — never onto the destructive
    // Delete (an Enter on the default focus must not delete anything).
    await page.locator('[data-action="key"]').click();
    await expect(page.locator('.data-title')).toHaveText('Delete current group');
    await expect.poll(activeClass(page)).toContain('data-cancel');

    // Enter on Cancel steps back to the actions list (focus follows).
    await page.keyboard.press('Enter');
    await expect(page.locator('.data-title')).toHaveText('Data');
    await expect.poll(activeClass(page)).toContain('data-action');

    // Escape closes; the shell wakes up and focus returns to the trigger.
    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/open/);
    await expect(page.locator('.app-content')).not.toHaveAttribute('inert', '');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-data')))
      .toBe(true);
  });
});