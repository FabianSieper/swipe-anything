/**
 * Page Object Model — Zoom page (spacebar zoom).
 */

import { Page, Locator } from '@playwright/test';

export class ZoomPage {
  readonly page: Page;
  readonly zoom: Locator;
  readonly zoomImage: Locator;
  readonly zoomName: Locator;

  constructor(page: Page) {
    this.page = page;
    this.zoom = page.locator('.zoom');
    this.zoomImage = page.locator('.zoom img');
    this.zoomName = page.locator('.zoom-name');
  }

  async open() {
    await this.page.keyboard.press('Space');
  }

  async close() {
    await this.page.keyboard.press('Space');
  }

  async isVisible(): Promise<boolean> {
    return await this.zoom.isVisible();
  }

  async getCardName(): Promise<string> {
    return (await this.zoomName.textContent()) || '';
  }
}
