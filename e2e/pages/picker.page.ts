/**
 * Page Object Model — Picker page (deck/person selection).
 */

import { Page, Locator } from '@playwright/test';

export class PickerPage {
  readonly page: Page;
  readonly pickerButton: Locator;
  readonly pickerMenu: Locator;
  readonly pickerItems: Locator;
  readonly newGroupEntry: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pickerButton = page.locator('.picker-btn');
    this.pickerMenu = page.locator('.picker-menu');
    this.pickerItems = page.locator('.picker-menu-item');
    this.newGroupEntry = page.locator('.picker-menu-new');
  }

  async open() {
    await this.pickerButton.click();
  }

  async selectDeck(deckName: string) {
    await this.pickerItems.filter({ hasText: deckName }).click();
  }

  /** The «new group» action — opens the paste dialog's create-group frame. */
  async openNewGroup() {
    await this.newGroupEntry.click();
  }
}
