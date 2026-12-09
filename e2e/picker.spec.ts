/**
 * E2E tests — the group picker (R7, D87; REQUIREMENTS §3 item 10).
 *
 * The picker REPLACES the old category/mode switch (mode-switch.spec is
 * gone with the categories, D86): the chip shows the active group key with
 * its group-note stub and an initials avatar; the menu lists every
 * candidate group (a key is a candidate once its pool carries items);
 * selecting one loads that group's pool and remembers the key
 * (`swipe-group`). The fixtures carry two groups («movie-nights»,
 * «oma-erika»), so the fixture state IS the two-group case — the
 * single-group (hidden) case injects its own pools.
 *
 * Browser-only (R1b): injections happen AFTER the app booted (the database
 * must exist — F2-B) and the app picks the data up on the next load.
 *
 * No locale pinning: since D89 every surface is the one English table —
 * the picker entry, the dialog frames and the menu labels do not follow
 * the browser language anymore.
 */

import { test, expect, Page } from '@playwright/test';
import { PickerPage } from './pages/picker.page';
import { openApp, injectPool, waitForStartScreen } from './helpers';

/** The two fixture groups (injectFixturePools, helpers.ts). */
const FIXTURE_GROUPS = ['movie-nights', 'oma-erika'] as const;

/** A URL-shaped key: the avatar must degrade to «H» (the first
 *  alphanumeric word), the key itself stays the label (D87). */
const URL_KEY = 'https://example.com/x';

/** The focused element's text (the picker moves focus into the menu). */
function activeText(page: Page): () => Promise<string> {
  return () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
}

test.describe('Picker — group switching', () => {
  test('the chip shows the active group; the menu lists both fixture groups', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    // No stored key → the first candidate (alphabetical) is active.
    await expect(page.locator('.picker-btn-name')).toHaveText('movie-nights');
    // The chip carries the group-note stub as meta (D75).
    await expect(page.locator('.picker-btn-meta')).toHaveText('Movie night with Leo');

    await picker.open();
    await expect(picker.pickerMenu).toHaveClass(/open/);
    await expect(picker.pickerItems).toHaveCount(2);

    // The menu lists the group KEYS as labels (D87 — no display names).
    await expect(picker.pickerItems.nth(0).locator('.picker-menu-item-name')).toHaveText('movie-nights');
    await expect(picker.pickerItems.nth(1).locator('.picker-menu-item-name')).toHaveText('oma-erika');
    // The active entry is marked (class + listbox selection semantics).
    const active = picker.pickerItems.filter({ hasText: 'movie-nights' });
    await expect(active).toHaveClass(/active/);
    await expect(active).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.picker-menu-list')).toHaveAttribute('role', 'listbox');
    await expect(page.locator('.picker-menu-item').first()).toHaveAttribute('role', 'option');

    // The meta lines carry the groupContext stubs of both fixture groups.
    await expect(picker.pickerItems.nth(0).locator('.picker-menu-item-meta')).toHaveText(
      'Movie night with Leo',
    );
    await expect(picker.pickerItems.nth(1).locator('.picker-menu-item-meta')).toHaveText(
      'Oma Erika, Geburtstag',
    );

    // Avatar initials: the first letter of the first alphanumeric word.
    await expect(page.locator('.picker-btn .picker-avatar')).toHaveText('M');
    await expect(picker.pickerItems.nth(0).locator('.picker-avatar')).toHaveText('M');
    await expect(picker.pickerItems.nth(1).locator('.picker-avatar')).toHaveText('O');
  });

  test('a URL key degrades its avatar to «H» and shows no meta without a note', async ({
    page,
  }) => {
    await openApp(page);
    // A third group whose key is a URL: «https://…» sorts before the
    // fixture keys, so after the reload it becomes the active group — the
    // chip exercises the degradation directly. No groupContext: the meta
    // line stays away (the chip hides an empty stub).
    await injectPool(page, { key: URL_KEY, items: [{ name: 'Probe' }] });
    // Plain reload (NOT openApp again): the database already carries the
    // fixtures, so the start screen dismisses itself at boot.
    await page.reload();
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });

    await expect(page.locator('.picker-btn-name')).toHaveText(URL_KEY);
    await expect(page.locator('.picker-btn .picker-avatar')).toHaveText('H');
    await expect(page.locator('.picker-btn-meta')).toHaveCount(0);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerItems).toHaveCount(3);
    const urlItem = picker.pickerItems.filter({ hasText: URL_KEY });
    await expect(urlItem.locator('.picker-avatar')).toHaveText('H');
    await expect(urlItem.locator('.picker-menu-item-meta')).toHaveCount(0);
    // The fixture groups keep their meta lines.
    await expect(picker.pickerItems.filter({ hasText: 'oma-erika' }).locator('.picker-menu-item-meta')).toHaveText(
      'Oma Erika, Geburtstag',
    );
  });

  test('switching groups loads that group\'s pool', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('.progress-label')).toHaveText('0 / 3 items');

    const picker = new PickerPage(page);
    await picker.open();
    await picker.selectKey('oma-erika');

    // The menu closes; the chip and the whole session move to the group.
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.picker-btn-name')).toHaveText('oma-erika');
    await expect(page.locator('.picker-btn-meta')).toHaveText('Oma Erika, Geburtstag');
    // The progress label counts the NEW group's pool (4 items).
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 items');
    await expect(page.locator('.card.top .card-name')).toHaveText('Puzzle');
  });

  test('the switched group persists across a reload (localStorage swipe-group)', async ({
    page,
  }) => {
    await openApp(page);
    const picker = new PickerPage(page);
    await picker.open();
    await picker.selectKey('oma-erika');
    await expect(page.locator('.picker-btn-name')).toHaveText('oma-erika');

    // The choice is remembered under the R7 storage key (D87).
    expect(await page.evaluate(() => localStorage.getItem('swipe-group'))).toBe('oma-erika');

    await page.reload();
    // Data exists → the start screen dismisses itself (N2); the stored key
    // wins over the alphabetical fallback.
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.picker-btn-name')).toHaveText('oma-erika');
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 items');
  });

  test('arrow keys move the focus, Enter selects, Escape closes', async ({ page }) => {
    await openApp(page);
    const picker = new PickerPage(page);
    await picker.open();

    // Opening lands focus on the active entry.
    await expect.poll(activeText(page)).toContain('movie-nights');
    // ArrowRight moves to the next entry, ArrowLeft cycles back.
    await page.keyboard.press('ArrowRight');
    await expect.poll(activeText(page)).toContain('oma-erika');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(activeText(page)).toContain('movie-nights');
    // Enter activates the focused entry — the group switches.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.picker-btn-name')).toHaveText('oma-erika');
    await expect(page.locator('.progress-label')).toHaveText('0 / 4 items');

    // Escape closes the menu and hands focus back to the chip.
    await picker.open();
    await expect(page.locator('.picker-menu.open')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.classList.contains('picker-btn')))
      .toBe(true);
  });

  test('clicking outside closes the menu', async ({ page }) => {
    await openApp(page);
    const picker = new PickerPage(page);
    await picker.open();
    await expect(page.locator('.picker-menu.open')).toHaveCount(1);

    await page.mouse.click(600, 500); // somewhere on the stage
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.picker-btn')).toHaveAttribute('aria-expanded', 'false');
  });

  test('the menu carries a new-group entry that opens the create-group frame', async ({
    page,
  }) => {
    await openApp(page);
    const picker = new PickerPage(page);
    await picker.open();
    // The action sits below the candidate entries (English-only, D89).
    await expect(picker.newGroupEntry).toContainText('New group');
    await picker.openNewGroup();

    // The menu closes; the dialog opens in its create-group frame.
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');
    await expect(page.locator('.paste-hint')).toContainText('creates the group');
    await expect(page.locator('.paste-insert')).toHaveText('Add');

    // Escape closes; focus returns to the picker chip the entry lives
    // behind (not the topbar paste button).
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.classList.contains('picker-btn')),
      )
      .toBe(true);

    // The topbar entry still opens the append frame — the create-group
    // mode never leaks into the next session.
    await page.locator('[data-paste]').click();
    await expect(page.locator('.paste-title')).toHaveText('Add suggestions');
  });

  test('the new-group entry is reachable and activatable with the keyboard', async ({ page }) => {
    await openApp(page);
    const picker = new PickerPage(page);
    await picker.open();
    // Opening lands focus on the active entry; the action follows the
    // candidate entries in the tab order — Tab reaches it, Enter activates
    // it (the picker's arrow cycle stays within the options; the document
    // handler ignores Enter outside them, so native activation fires).
    let onEntry = false;
    for (let i = 0; i < 6 && !onEntry; i++) {
      await page.keyboard.press('Tab');
      onEntry = await page.evaluate(
        () => document.activeElement?.classList.contains('picker-menu-new') ?? false,
      );
    }
    expect(onEntry).toBe(true);
    await page.keyboard.press('Enter');

    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');
  });

  test('stays hidden while a single group carries data; returns with a second', async ({
    page,
  }) => {
    // REQUIREMENTS §3 item 10: a single filled group — the common agent
    // case — shows no picker at all. Boot first (the database must exist),
    // then inject ONE group.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, { key: 'alpha-group', items: [{ name: 'Kerze' }] });
    await page.reload();
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.picker-btn')).toHaveCount(0);
    await expect(page.locator('.progress-label')).toHaveText('0 / 1 items');

    // A second data-carrying group makes the picker appear again — with no
    // stored key the first candidate (alphabetical) is active.
    await injectPool(page, { key: 'beta-group', items: [{ name: 'Tasse' }] });
    await page.reload();
    await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.picker-btn')).toBeVisible();
    await expect(page.locator('.picker-btn-name')).toHaveText('alpha-group');

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerItems.nth(0).locator('.picker-menu-item-name')).toHaveText('alpha-group');
    await expect(picker.pickerItems.nth(1).locator('.picker-menu-item-name')).toHaveText('beta-group');
  });
});
