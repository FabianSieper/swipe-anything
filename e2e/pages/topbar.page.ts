/**
 * Page Object Model — Topbar page.
 */

import { Page, Locator } from '@playwright/test';

export class TopbarPage {
  readonly page: Page;
  readonly logo: Locator;
  readonly modeButtons: Locator;
  readonly mtgButton: Locator;
  readonly geschenkeButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.logo = page.locator('.logo');
    this.modeButtons = page.locator('.mode-btn');
    this.mtgButton = page.locator('.mode-btn', { hasText: 'MTG' });
    this.geschenkeButton = page.locator('.mode-btn', { hasText: 'Geschenke' });
  }

  async switchToMTG() {
    await this.mtgButton.click();
  }

  async switchToGeschenke() {
    await this.geschenkeButton.click();
  }

  async getMode(): Promise<string> {
    const active = this.page.locator('.mode-btn.active');
    return (await active.textContent()) || '';
  }
}
