/**
 * Page Object Model — Panel page (liked/suggested lists).
 */

import { Page, Locator } from '@playwright/test';

export class PanelPage {
  readonly page: Page;
  readonly likedPanel: Locator;
  readonly suggestedPanel: Locator;
  readonly copyButton: Locator;
  readonly closeButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.likedPanel = page.locator('.panel', { hasText: 'Liked cards' });
    this.suggestedPanel = page.locator('.panel.left', { hasText: 'Already suggested' });
    this.copyButton = page.locator('.btn', { hasText: 'Copy list' });
    this.closeButton = page.locator('.close');
  }

  async openLiked() {
    await this.page.locator('.icon-btn', { hasText: '💘' }).click();
  }

  async openSuggested() {
    await this.page.locator('.icon-btn', { hasText: '🚫' }).click();
  }

  async copyList() {
    await this.copyButton.click();
  }

  async close() {
    await this.closeButton.click();
  }
}
