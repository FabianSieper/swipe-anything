/**
 * Page Object Model — Preview page (card preview on hover).
 */

import { Page } from '@playwright/test';

export class PreviewPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Hovers the first panel row to raise the hover preview. */
  async show(): Promise<void> {
    await this.page.locator('.match-row').first().hover();
  }
}