/**
 * Page Object Model — Panel page (liked/suggested lists).
 *
 * The panels live in the DOM at all times and slide in/out; the locators key
 * off the side (.left = suggested) and, for interaction, the open panel.
 */

import { Page, Locator, expect } from '@playwright/test';

export class PanelPage {
  readonly page: Page;
  readonly likedPanel: Locator;
  readonly suggestedPanel: Locator;
  readonly openPanel: Locator;
  readonly copyButton: Locator;
  readonly closeButton: Locator;
  readonly footCloseButton: Locator;
  readonly askChatGptButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.likedPanel = page.locator('.panel:not(.left)');
    this.suggestedPanel = page.locator('.panel.left');
    this.openPanel = page.locator('.panel.open');
    this.copyButton = page.locator('.panel.open .panel-foot .btn:not(.ghost)');
    this.closeButton = page.locator('.panel.open .close');
    /** The light "Close" button in the panel foot (ghost variant). Pinned to
     *  a real <button> so a future foot anchor (the Ask-ChatGPT jump) can never
     *  collide with it. */
    this.footCloseButton = page.locator('.panel.open .panel-foot button.btn.ghost');
    /** The "Ask ChatGPT" jump anchor in the open panel's foot (D98). */
    this.askChatGptButton = page.locator('.panel.open .panel-foot [data-chatgpt]');
  }

  async openLiked() {
    await this.page.locator('.icon-btn[data-panel="liked"]').click();
    await expect(this.likedPanel).toBeVisible();
  }

  async openSuggested() {
    await this.page.locator('.icon-btn[data-panel="suggested"]').click();
    await expect(this.suggestedPanel).toBeVisible();
  }

  async copyList() {
    await this.copyButton.click();
  }

  /** Clicks the row at `index` inside the open panel (copies one item). */
  async clickRow(index: number) {
    await this.openPanel.locator('.match-row').nth(index).click();
  }

  async close() {
    await this.closeButton.click();
  }
}