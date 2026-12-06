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
});
