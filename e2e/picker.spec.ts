/**
 * E2E tests — the deck/person picker.
 *
 * The seed only carries one deck, so the tests inject a second deck through
 * the data API first (a deck needs a `deck` section entry to appear as a
 * candidate). With no stored key the app activates the first candidate
 * (alphabetically the injected "Mono Green Commander" deck), so the switching
 * tests move the active deck to the seed's "Test Deck".
 */

import { test, expect, APIRequestContext } from '@playwright/test';
import { PickerPage } from './pages/picker.page';
import { openApp, resetData } from './helpers';

const SECOND_DECK = 'https://archidekt.com/decks/mono-green-commander';
const SECOND_DECK_LABEL = 'Mono Green Commander';
const SEED_DECK = 'https://archidekt.com/decks/test-deck';
const SEED_DECK_LABEL = 'Test Deck';

/** Adds a second deck (deck list + suggestion list) so it becomes a candidate. */
async function addSecondDeck(request: APIRequestContext): Promise<void> {
  const deck = await request.post('/mtg/deck', {
    data: { archLink: SECOND_DECK, deck: ['Mountain'] },
  });
  expect(deck.ok()).toBeTruthy();
  const cards = await request.post('/mtg/suggestions', {
    data: { archLink: SECOND_DECK, cards: ['Black Lotus', 'Ancestral Recall'] },
  });
  expect(cards.ok()).toBeTruthy();
}

test.describe('Picker', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
    await addSecondDeck(request);
  });

  test('opens with both candidate decks and the active one marked', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerMenu).toBeVisible();
    await expect(picker.pickerItems).toHaveCount(2);
    // No stored key → the first candidate (alphabetical) is active.
    await expect(picker.pickerItems.filter({ hasText: SECOND_DECK_LABEL })).toHaveClass(/active/);
    await expect(picker.pickerItems.filter({ hasText: SEED_DECK_LABEL })).toBeVisible();
  });

  test('Escape closes the menu', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerMenu).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
  });

  test('clicking outside closes the menu', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await expect(picker.pickerMenu).toBeVisible();

    await page.mouse.click(600, 500); // somewhere on the stage
    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
  });

  test('keyboard navigation selects a deck (arrows + Enter)', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    // Focus starts on the active item (Mono Green Commander); one ArrowRight
    // moves to the Test Deck, Enter selects it.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');

    await expect(page.locator('.picker-menu.open')).toHaveCount(0);
    await expect(page.locator('.picker-btn-name')).toHaveText(SEED_DECK_LABEL);
    // The seed deck's session loaded (8 cards, no exclusions in the seed).
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');
  });

  test('clicking an item switches the deck and persists the key', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await picker.selectDeck(SEED_DECK_LABEL);

    await expect(page.locator('.picker-btn-name')).toHaveText(SEED_DECK_LABEL);
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');

    // The active key is persisted under swipe-mtg-deck…
    const stored = await page.evaluate(() => localStorage.getItem('swipe-mtg-deck'));
    expect(stored).toBe(SEED_DECK);
  });

  test('the switched deck survives a reload', async ({ page }) => {
    await openApp(page);

    const picker = new PickerPage(page);
    await picker.open();
    await picker.selectDeck(SEED_DECK_LABEL);
    await expect(page.locator('.picker-btn-name')).toHaveText(SEED_DECK_LABEL);

    await page.reload();
    // Boot shows the mode-select again; pick MTG (the persisted mode).
    await openApp(page);

    // The stored key wins over the alphabetical fallback.
    await expect(page.locator('.picker-btn-name')).toHaveText(SEED_DECK_LABEL);
    await expect(page.locator('.progress-label')).toHaveText('0 / 8 cards');
  });

  test('hides while there is only one candidate (nothing to switch)', async ({ page, request }) => {
    // Back to the bare seed: exactly one deck — the picker must not render
    // (REQUIREMENTS §3.10: a single filled pool has nothing to switch).
    await resetData(request);
    await openApp(page);
    await expect(page.locator('.picker-btn')).toHaveCount(0);

    // A second candidate makes it appear again.
    await addSecondDeck(request);
    await openApp(page);
    await expect(page.locator('.picker-btn')).toBeVisible();
  });

  test('geschenke hides the picker for a single person', async ({ page, request }) => {
    // The seed carries exactly one person.
    await resetData(request);
    await openApp(page, 'geschenke');
    await expect(page.locator('.picker-btn')).toHaveCount(0);

    await request.post('/geschenke/suggestions', {
      data: { key: 'second-person', cards: ['Book'] },
    });
    await openApp(page, 'geschenke');
    await expect(page.locator('.picker-btn')).toBeVisible();
  });
});