/**
 * Page Object Model — Picker page (deck/person selection).
 */

import { Page, Locator } from '@playwright/test';

export class PickerPage {
  readonly page: Page;
  readonly pickerButton: Locator;
  readonly pickerMenu: Locator;
  readonly pickerItems: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pickerButton = page.locator('.picker-btn');
    this.pickerMenu = page.locator('.picker-menu');
    this.pickerItems = page.locator('.picker-menu-item');
  }

  async open() {
    await this.pickerButton.click();
  }

  async selectDeck(deckName: string) {
    await this.pickerItems.filter({ hasText: deckName }).click();
  }

  async selectPerson(personName: string) {
    await this.pickerItems.filter({ hasText: personName }).click();
  }

  async getActiveKey(): Promise<string> {
    return (await this.pickerButton.textContent()) || '';
  }

  async getActiveLabels(): Promise<string[]> {
    return await this.pickerItems.allTextContents();
  }
}
