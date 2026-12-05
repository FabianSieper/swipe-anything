/**
 * Page Object Model — Stage page (card stack + actions).
 */

import { Page, Locator } from '@playwright/test';

export class StagePage {
  readonly page: Page;
  readonly cardStack: Locator;
  readonly topCard: Locator;
  readonly likeButton: Locator;
  readonly nopeButton: Locator;
  readonly undoButton: Locator;
  readonly progressLabel: Locator;
  readonly likedBadge: Locator;
  readonly suggestedBadge: Locator;

  constructor(page: Page) {
    this.page = page;
    this.cardStack = page.locator('.stack');
    this.topCard = page.locator('.card.top');
    this.likeButton = page.locator('.act.like');
    this.nopeButton = page.locator('.act.nope');
    this.undoButton = page.locator('.act.undo');
    this.progressLabel = page.locator('.progress-label');
    this.likedBadge = page.locator('.icon-btn[data-panel="liked"] .badge-count');
    this.suggestedBadge = page.locator('.icon-btn[data-panel="suggested"] .badge-count');
  }

  async like() {
    await this.likeButton.click();
  }

  async nope() {
    await this.nopeButton.click();
  }

  async undo() {
    await this.undoButton.click();
  }

  async getCardName(): Promise<string> {
    return (await this.topCard.textContent()) || '';
  }

  /** e.g. "0 / 8 cards" (mtg) / "0 / 4 Ideen" (geschenke). */
  async progressText(): Promise<string> {
    return (await this.progressLabel.textContent()) || '';
  }
}