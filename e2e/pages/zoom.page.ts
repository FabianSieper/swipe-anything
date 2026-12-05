/**
 * Page Object Model — Zoom page (spacebar zoom).
 */

import { Page, Locator } from '@playwright/test';

export class ZoomPage {
  readonly page: Page;
  readonly zoom: Locator;
  readonly zoomName: Locator;

  constructor(page: Page) {
    this.page = page;
    this.zoom = page.locator('.zoom');
    this.zoomName = page.locator('.zoom-name');
  }
}