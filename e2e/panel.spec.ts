/**
 * E2E tests — panel interactions (liked/suggested lists, Escape, preview).
 */

import { test, expect } from '@playwright/test';
import { PanelPage } from './pages/panel.page';
import { StagePage } from './pages/stage.page';
import { PreviewPage } from './pages/preview.page';
import { openApp, waitForStartScreen, injectPool } from './helpers';

test.describe('Panel interactions', () => {
  test('user can open liked panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();

    await expect(panel.likedPanel).toBeVisible();
  });

  test('user can open suggested panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openSuggested();

    await expect(panel.suggestedPanel).toBeVisible();
  });

  test('user can close panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();
    await panel.close();

    await expect(panel.likedPanel).toBeHidden();
  });

  test('Escape closes an open panel', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();
    await expect(panel.likedPanel).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(panel.likedPanel).toBeHidden();
  });

  test('the foot close button reads dark-on-light without and with hover', async ({ page }) => {
    await openApp(page);

    const panel = new PanelPage(page);
    await panel.openLiked();

    // Readable = light surface + dark text, in the idle state AND on hover
    // (a ghost button must not invert into invisible white-on-white idle or
    // dark-on-dark hover).
    const luminance = () =>
      panel.footCloseButton.evaluate((el) => {
        const lum = (value: string): number => {
          const m = value.match(/rgba?\((\d+), (\d+), (\d+)/);
          if (!m) return -1;
          return (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255;
        };
        const cs = getComputedStyle(el);
        return { bg: lum(cs.backgroundColor), fg: lum(cs.color) };
      });

    const idle = await luminance();
    expect(idle.bg, 'button surface must stay light').toBeGreaterThan(0.55);
    expect(idle.fg, 'button text must be dark on the light surface').toBeLessThan(0.45);

    await panel.footCloseButton.hover();
    const hovered = await luminance();
    expect(hovered.bg, 'hover must keep the light surface').toBeGreaterThan(0.55);
    expect(hovered.fg, 'hover must keep the text dark').toBeLessThan(0.45);
  });

  test('hovering a liked row shows the item image preview when it carries one', async ({ page }) => {
    // The preview shows the item's OWN image URL (R7 Phase A, D88 — the
    // Scryfall card preview is gone). The fixture image stays hermetic:
    // a route answers the third-party URL locally.
    await page.route('**/preview-fixture.png', async (route) => {
      await route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          'base64',
        ),
      });
    });
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'preview-person',
      items: [{ name: 'Kerze', image: 'https://example.com/preview-fixture.png' }],
      // The meta registration section is what makes the key a picker
      // candidate (F4-B) — without it the pool never loads.
      extraSections: { meta: { name: 'Preview Person' } },
    });
    await page.reload();
    const select = page.locator('.mode-select');
    await expect(select).toBeVisible({ timeout: 15_000 });
    await page.locator('.mode-option[data-category="geschenke"]').click();
    await expect(select).toBeHidden();

    // Like the item so the liked panel has a row to hover.
    const stage = new StagePage(page);
    await stage.like();
    await expect(stage.progressLabel).toHaveText('1 / 1 Ideen');

    const panel = new PanelPage(page);
    await panel.openLiked();

    const preview = new PreviewPage(page);
    await preview.show();
    await expect(page.locator('.preview.show')).toBeVisible();
    await expect(page.locator('.preview.show img')).toHaveAttribute(
      'src',
      'https://example.com/preview-fixture.png',
    );

    // Moving the pointer away hides it again.
    await page.mouse.move(600, 500);
    await expect(page.locator('.preview.show')).toHaveCount(0);
  });
});