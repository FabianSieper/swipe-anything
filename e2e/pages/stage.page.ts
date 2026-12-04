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

  constructor(page: Page) {
    this.page = page;
    this.cardStack = page.locator('.card-stack');
    this.topCard = page.locator('.card.top');
    this.likeButton = page.locator('.act.like');
    this.nopeButton = page.locator('.act.nope');
    this.undoButton = page.locator('.act.undo');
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
}
