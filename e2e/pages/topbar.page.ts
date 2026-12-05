/**
 * Page Object Model — Topbar page.
 *
 * The topbar's category switch is a glass pill button that opens a menu
 * listing every swipe category (`.category-option[data-category]`).
 */

import { Page, Locator } from '@playwright/test';

export class TopbarPage {
  readonly page: Page;
  readonly logo: Locator;
  readonly categoryButton: Locator;
  readonly categoryMenu: Locator;

  constructor(page: Page) {
    this.page = page;
    this.logo = page.locator('.logo');
    this.categoryButton = page.locator('.category-btn');
    this.categoryMenu = page.locator('.category-menu');
  }

  /** Opens the category menu and returns its option list. */
  async openMenu(): Promise<Locator> {
    if (!(await this.categoryMenu.evaluate((el) => el.classList.contains('open')))) {
      await this.categoryButton.click();
    }
    return this.page.locator('.category-menu.open .category-option');
  }

  /** Switches to the given swipe category via the topbar menu. */
  async switchTo(category: string) {
    await this.openMenu();
    await this.page.locator(`.category-menu.open .category-option[data-category="${category}"]`).click();
    await this.page.locator('.category-menu.open').waitFor({ state: 'hidden' });
  }

  /** Text of the category pill button (emoji + name of the active category). */
  async getCategoryText(): Promise<string> {
    return (await this.categoryButton.textContent()) || '';
  }
}
