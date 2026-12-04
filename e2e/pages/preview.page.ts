/**
 * Page Object Model — Preview page (card preview on hover).
 */

import { Page, Locator } from '@playwright/test';

export class PreviewPage {
  readonly page: Page;
  readonly preview: Locator;
  readonly previewImage: Locator;

  constructor(page: Page) {
    this.page = page;
    this.preview = page.locator('.preview');
    this.previewImage = page.locator('.preview img');
  }

  async show() {
    await this.page.locator('.match-row').first().hover();
  }

  async hide() {
    await this.page.locator('.preview').hover();
  }

  async isVisible(): Promise<boolean> {
    return await this.preview.isVisible();
  }
}
