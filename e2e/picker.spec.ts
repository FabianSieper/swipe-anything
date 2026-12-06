/**
 * E2E tests — the deck/person picker.
 *
 * The fixture pools carry one deck, so the tests inject a second deck into
 * the browser database (IndexedDB): a deck becomes a picker candidate when
 * its key sits in the shared `deck` section AND its current list carries
 * items. With no stored key the app activates the first candidate
 * (alphabetically the injected "Mono Green Commander" deck), so the
 * switching tests move the active deck to the fixture's "Test Deck".
 *
 * Browser-only (R1b): every injection happens AFTER the app booted (the
 * database must exist — F2-B) and the app picks the data up on the next
 * load (openApp again).
 */

import { test, expect, Page } from '@playwright/test';
import { PickerPage } from './pages/picker.page';
import { openApp, injectPool } from './helpers';

// The picker's «new group» entry opens the paste dialog, whose title and
// hint follow the browser language — pinned like the paste/how-to specs so
// the frame assertions are stable.
test.use({ locale: 'en-US' });

const SECOND_DECK = 'https://archidekt.com/decks/mono-green-commander';
const SECOND_DECK_LABEL = 'Mono Green Commander';
const FIXTURE_DECK = 'https://archidekt.com/decks/test-deck';
const FIXTURE_DECK_LABEL = 'Test Deck';

/**
 * Adds a second deck (deck entry + current list) to the browser database so
 * it becomes a candidate. Prerequisite: the app booted at least once
 * (openApp). Call openApp again afterwards to pick the deck up.
 */
async function addSecondDeck(page: Page): Promise<void> {
  await injectPool(page, {
    family: 'mtg',
    feature: 'cards',
    key: SECOND_DECK,
    items: ['Black Lotus', 'Ancestral Recall'],
    extraSections: { deck: ['Mountain'] },
  });
}

test.describe('Picker', () => {
  test('opens with both candidate decks and the active one marked', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerMenu).toBeVisible();
    await expect(picker.pickerItems).toHaveCount(2);
    // No stored key → the first candidate (alphabetical) is active.
    await expect(picker.pickerItems.filter({ hasText: SECOND_DECK_LABEL })).toHaveClass(/active/);
    await expect(picker.pickerItems.filter({ hasText: FIXTURE_DECK_LABEL })).toBeVisible();
  });

  test('Escape closes the menu', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerMenu).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
  });

  test('clicking outside closes the menu', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerMenu).toBeVisible();

    await page.mouse.click(600, 500); // somewhere on the stage
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
  });

  test('keyboard navigation selects a deck (arrows + Enter)', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    // Focus starts on the active item (Mono Green Commander); one ArrowRight
    // moves to the Test Deck, Enter selects it.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');

    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.picker-btn-name')).toHaveText(FIXTURE_DECK_LABEL);
    // The fixture deck's session loaded (8 cards, no exclusions in the fixture).
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');
  });

  test('clicking an item switches the deck and persists the key', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await picker.selectDeck(FIXTURE_DECK_LABEL);

    await expect(page.locator('.picker-btn-name')).toHaveText(FIXTURE_DECK_LABEL);
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');

    // The active key is persisted under swipe-mtg-deck…
    const stored = await page.evaluate(() => localStorage.getItem('swipe-mtg-deck'));
    expect(stored).toBe(FIXTURE_DECK);
  });

  test('the switched deck survives a reload', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await picker.selectDeck(FIXTURE_DECK_LABEL);
    await expect(page.locator('.picker-btn-name')).toHaveText(FIXTURE_DECK_LABEL);

    await page.reload();
    // Boot shows the mode-select again; pick MTG (the persisted mode).
    await openApp(page);

    // The stored key wins over the alphabetical fallback.
    await expect(page.locator('.picker-btn-name')).toHaveText(FIXTURE_DECK_LABEL);
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');
  });

  test('hides while there is only one candidate (nothing to switch)', async ({ page }) => {
    // Bare fixture: exactly one deck — the picker must not render
    // (REQUIREMENTS §3.10: a single filled pool has nothing to switch).
    await openApp(page);
    await expect(page.locator('.picker-btn')).toHaveCount(0);

    // A second candidate makes it appear again.
    await addSecondDeck(page);
    await openApp(page);
    await expect(page.locator('.picker-btn')).toBeVisible();
  });

  test('geschenke hides the picker for a single person', async ({ page }) => {
    // The fixture carries exactly one person.
    await openApp(page, 'geschenke');
    await expect(page.locator('.picker-btn')).toHaveCount(0);

    // An empty meta entry mirrors the old auto-registration: the key becomes
    // a person (people come from the meta section keys) and the label falls
    // back to the key.
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'second-person',
      items: ['Book'],
      extraSections: { meta: {} },
    });
    await openApp(page, 'geschenke');
    await expect(page.locator('.picker-btn')).toBeVisible();
  });

  test('the menu carries a new-group entry that opens the create-group frame', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    // The action sits below the candidate tiles, labelled in the family
    // language (mtg → en).
    await expect(picker.newGroupEntry).toContainText('New group');
    await picker.openNewGroup();

    // The menu closes; the dialog opens in its create-group frame.
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.paste-modal')).toHaveClass(/open/);
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');
    await expect(page.locator('.paste-hint')).toContainText('new deck or person');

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
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    // Opening lands focus on the active deck; the entry follows the
    // candidate tiles in the tab order — Tab reaches it, Enter activates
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

  test('the geschenke menu labels the entry in the family language', async ({ page }) => {
    // Two people: the fixture's Oma Erika plus an injected second person
    // (an empty meta mirrors auto-registration; the label falls back to
    // the key) — the picker renders with both.
    await openApp(page, 'geschenke');
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'second-person',
      items: ['Book'],
      extraSections: { meta: {} },
    });
    await openApp(page, 'geschenke');

    const picker = new PickerPage(page);
    await picker.open();
    // The entry is a family string (geschenke → de); the dialog frame
    // stays browser-language (pinned en-US here) — two independent
    // surfaces, pinned in one test.
    await expect(picker.newGroupEntry).toContainText('Neue Gruppe');
    await picker.openNewGroup();
    await expect(page.locator('.paste-title')).toHaveText('Create a new group');
  });
});

test.describe('Picker — the create-group frame in a German browser', () => {
  // The dialog frame follows the browser language (like the rest of the
  // modal); the picker entry stays a family string (mtg → en).
  test.use({ locale: 'de-DE' });

  test('the create frame is titled and explained in German', async ({ page }) => {
    await openApp(page);
    await addSecondDeck(page);
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.newGroupEntry).toContainText('New group');
    await picker.openNewGroup();

    await expect(page.locator('.paste-title')).toHaveText('Neue Gruppe anlegen');
    await expect(page.locator('.paste-hint')).toContainText('neues Deck oder eine neue Person');
  });
});
