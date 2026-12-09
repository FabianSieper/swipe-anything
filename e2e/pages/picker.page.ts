/**
 * Page Object Model — Picker page (group selection, R7 D87).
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

  /** Switches to the group whose label contains `key`. */
  async selectKey(key: string) {
    await this.pickerItems.filter({ hasText: key }).click();
  }

  /** The «new group» action — opens the paste dialog's create-group frame. */
  async openNewGroup() {
    await this.newGroupEntry.click();
  }
}
