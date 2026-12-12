/**
 * E2E tests — accessibility (R7 adaptation of the focus-containment suite).
 *
 * The start screen is a modal dialog (REQUIREMENTS §2.1) and every overlay
 * is modal-like: while one is up, the app shell behind must be `inert` so
 * Tab/AT cannot reach background controls. R7 changes the cast — the
 * category switch is GONE with the categories (D86): the start screen
 * carries the how-to card only (no tiles to click), the picker is the
 * only group switch, and every surface speaks the one English table
 * (D89). Covered here: the start dialog's semantics + focus, the app's
 * landmarks (topbar banner, stage main, progressbar), the panels' a11y
 * state, the paste + data dialog focus traps, the zoom overlay containment,
 * the absence of any category switch, and the English-only chrome.
 */
import { test, expect, Page } from '@playwright/test';
import { openApp, waitForStartScreen } from './helpers';

/** True when the focused element is the body or inside `sel`. */
function focusedInside(page: Page, sel: string): Promise<boolean> {
  return page.evaluate((selector) => {
    const el = document.activeElement;
    return el === document.body || (el instanceof Element && el.closest(selector) !== null);
  }, sel);
}

/** The class of the focused element (focus-trap assertions). */
function activeClass(page: Page): () => Promise<string> {
  return () => page.evaluate(() => (document.activeElement?.className ?? '').toString());
}

/** A contract-4 payload for the start card's inline fill (D89: no families). */
const START_PAYLOAD = JSON.stringify({
  contract: 4,
  key: 'a11y-probe',
  items: [{ name: 'Kerze' }],
});

test.describe('Focus containment & landmarks (R7)', () => {
  test('the start screen is a dialog that owns the focus; the shell behind is inert', async ({
    page,
  }) => {
    // A fresh context: no data → the how-to card (D73/R7: no tiles anymore).
    await page.goto('/');
    await waitForStartScreen(page);

    // Dialog semantics: a real dialog, modal, labeled.
    const dialog = page.locator('.mode-select');
    await expect(dialog).toHaveAttribute('role', 'dialog');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAttribute('aria-label', 'swipe-anything');
    // Keyboard focus lands on the dialog itself (tabindex=-1).
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.classList.contains('mode-select')))
      .toBe(true);

    // The shell behind the dialog is inert (no focus, no AT exposure).
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector('.app-content')?.hasAttribute('inert')),
      )
      .toBe(true);

    // A blind Tab walk never leaves the dialog (copy-instructions button,
    // the JSON field; the insert button is absent while the field is empty
    // — paste-only UX, so there is nothing extra to Tab through).
    const escapees: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Tab');
      const ok = await focusedInside(page, '.mode-select');
      if (!ok) {
        escapees.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return el ? el.tagName + '.' + String(el.className).split(' ')[0] : 'null';
          }),
        );
      }
    }
    expect(escapees).toEqual([]);

    // Dismissing lifts the inert flag — via the inline fill (R2b-3: the
    // start card fills itself, no modal, no tile click).
    await page.locator('.howto-json-input').fill(START_PAYLOAD);
    await page.locator('.howto-insert').click();
    await expect(page.locator('.mode-select')).toHaveClass(/dismissed/, { timeout: 15_000 });
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector('.app-content')?.hasAttribute('inert')),
      )
      .toBe(false);

    // Focus drops to <body> on the dismissal blur (the paste-modal
    // pattern) — so an immediate Space zooms instead of re-activating a
    // soon-hidden control (the review-2 race, the R7 counterpart of the
    // old tile-click race).
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toHaveClass(/open/);
  });

  test('the app exposes its landmarks: banner (topbar), main (stage), labeled progressbar', async ({
    page,
  }) => {
    await openApp(page);

    // Exactly one banner (the topbar header) and one main (the stage).
    const banner = page.getByRole('banner');
    await expect(banner).toHaveCount(1);
    await expect(banner).toContainClass('topbar');
    const main = page.getByRole('main');
    await expect(main).toHaveCount(1);
    await expect(main.locator('.card.top')).toBeVisible();

    // The progress bar is a labeled progressbar; its value tracks the
    // swipe state (1 of 3 items → 33%).
    const bar = page.getByRole('progressbar');
    await expect(bar).toHaveAttribute('aria-label', 'Swipe progress');
    await expect(bar).toHaveAttribute('aria-valuemin', '0');
    await expect(bar).toHaveAttribute('aria-valuemax', '100');
    await expect(bar).toHaveAttribute('aria-valuenow', '0');
    await page.keyboard.press('ArrowRight');
    await expect(bar).toHaveAttribute('aria-valuenow', '33');
  });

  test('the panels carry their a11y state; Escape closes them', async ({ page }) => {
    await openApp(page);
    // Give the liked panel one row to render.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.progress-label')).toHaveText('1 / 3 items');

    // Closed panels leave the a11y tree (aria-hidden).
    await expect(page.locator('aside.panel').first()).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByRole('complementary')).toHaveCount(0);

    // Open the liked panel: it becomes a complementary landmark, the rows
    // are buttons, the headings are the English titles.
    await page.locator('[data-panel="liked"]').click();
    const liked = page.locator('aside.panel').first();
    await expect(liked).toHaveClass(/open/);
    await expect(liked).not.toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByRole('complementary')).toHaveCount(1);
    await expect(liked.locator('h3')).toContainText('Liked items');
    const row = liked.locator('.match-row');
    await expect(row).toHaveAttribute('role', 'button');
    await expect(row).toHaveAttribute('tabindex', '0');
    await expect(row.locator('strong')).toHaveText('Interstellar');
    // The row's accessible name announces the action (D92 —
    // clicking it copies the name; the icon alone is visual-only).
    await expect(row).toHaveAttribute('aria-label', 'Copy: Interstellar');
    await expect(liked.locator('.panel-head .close')).toHaveAttribute('aria-label', 'Close');

    // Escape closes the panel (the global handler) — it leaves the tree again.
    await page.keyboard.press('Escape');
    await expect(liked).not.toHaveClass(/open/);
    await expect(liked).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByRole('complementary')).toHaveCount(0);
  });

  test('the paste modal is a trapped, labeled dialog; Escape hands focus back', async ({ page }) => {
    await openApp(page);
    await page.locator('[data-paste]').click();

    const modal = page.locator('.paste-modal');
    const dialog = page.locator('.paste-card[role="dialog"]');
    await expect(modal).toHaveClass(/open/);
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAttribute('aria-labelledby', 'paste-modal-title');
    await expect(page.locator('.paste-title')).toHaveText('Add suggestions');

    // Focus lands in the textarea (the dialog owns the keyboard); the
    // shell behind is inert.
    await expect.poll(activeClass(page)).toContain('paste-input');
    await expect(page.locator('.app-content')).toHaveAttribute('inert', '');

    // Focus trap — empty text: the insert button is disabled, so the
    // forward cycle is textarea → ask-chatgpt → close → textarea (the
    // Ask-ChatGPT anchor joins the trap as a focusable, D101).
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-ask');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-close');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-input');

    // Shift+Tab walks the cycle backwards: textarea → close → ask →
    // textarea. The close button sits first in DOM, so Shift+Tab from the
    // textarea lands straight on it (D101).
    await page.keyboard.press('Shift+Tab');
    await expect.poll(activeClass(page)).toContain('paste-close');
    await page.keyboard.press('Shift+Tab');
    await expect.poll(activeClass(page)).toContain('paste-ask');
    await page.keyboard.press('Shift+Tab');
    await expect.poll(activeClass(page)).toContain('paste-input');

    // With text the insert button joins the cycle: ask → insert → close →
    // back.
    await page.keyboard.type('x');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-ask');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-insert');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-close');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-input');

    // Escape closes; the shell wakes up and focus returns to the trigger.
    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/open/);
    await expect(page.locator('.app-content')).not.toHaveAttribute('inert', '');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-paste')))
      .toBe(true);
  });

  test('the data dialog is a trapped, labeled dialog; the confirm step never focuses Delete', async ({
    page,
  }) => {
    await openApp(page);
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

    // A blind Tab walk never leaves the dialog (3 actions + close).
    const escapees: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const ok = await focusedInside(page, '.data-modal');
      if (!ok) {
        escapees.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return el ? el.tagName + '.' + String(el.className).split(' ')[0] : 'null';
          }),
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

  test('the open zoom keeps Tab inside the overlay', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toHaveClass(/open/);
    // The shell behind the overlay is inert while it is up.
    await expect(page.locator('.app-content')).toHaveAttribute('inert', '');

    const escapees: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      const ok = await focusedInside(page, '.zoom');
      if (!ok) {
        escapees.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return el ? el.tagName + '.' + String(el.className).split(' ')[0] : 'null';
          }),
        );
      }
    }
    expect(escapees).toEqual([]);
  });

  test('no category switch remains — the picker is the only switch', async ({ page }) => {
    await openApp(page);

    // The old switcher is gone from the DOM entirely: no category tiles,
    // no data-category attribute anywhere.
    await expect(page.locator('.mode-option')).toHaveCount(0);
    await expect(page.locator('[data-category]')).toHaveCount(0);

    // The picker replaces it: one chip for the active group, and its menu
    // lists GROUPS (the fixture keys), never categories.
    await expect(page.locator('.picker-btn')).toBeVisible();
    await page.locator('.picker-btn').click();
    await expect(page.locator('.picker-menu-label')).toHaveText('Groups');
    await expect(page.locator('.picker-menu-item-name')).toHaveText(['movie-nights', 'oma-erika']);
  });

  test('every surface is English-only (D89)', async ({ page }) => {
    // Document chrome: static identity — title, lang en.
    await page.goto('/');
    await waitForStartScreen(page);
    await expect(page).toHaveTitle('swipe-anything');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    // The how-to card speaks English (it is the pre-app surface).
    await expect(page.locator('.howto-card h2')).toHaveText('Nothing to swipe yet');

    // The in-app chrome: one English table (D89) — the topbar entries,
    // the progress unit and the dialogs. The pre-R7 German strings
    // («Daten verwalten», «Neue Gruppe») must not appear anywhere.
    await openApp(page);
    await expect(page.locator('[data-paste]')).toHaveAttribute(
      'title',
      'Add suggestions — paste the JSON from your agent',
    );
    await expect(page.locator('[data-data]')).toHaveAttribute('title', 'Manage data (delete)');
    await expect(page.locator('[data-brief]')).toHaveAttribute('title', /sharing it actively/);
    await expect(page.locator('[data-sound]')).toHaveAttribute('title', 'Mute hover sounds');
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');

    await page.locator('[data-data]').click();
    await expect(page.locator('.data-title')).toHaveText('Data');
    await expect(page.locator('.data-hint')).toContainText('Deletes are permanent');
    await page.keyboard.press('Escape');

    await page.locator('.picker-btn').click();
    await expect(page.locator('.picker-menu-new')).toContainText('New group');
    const body = (await page.locator('body').textContent()) ?? '';
    expect(body).not.toContain('Neue Gruppe');
    expect(body).not.toContain('Daten verwalten');
    expect(body).not.toContain('Hinzufügen');
  });
});
