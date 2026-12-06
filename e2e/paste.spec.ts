/**
 * E2E tests — the paste modal (contract 3, REQUIREMENTS §6 item 9): the
 * fill entry's dialog semantics, the keyboard stand-down, the live import
 * flow (inline result, view switch, dedup), the error reporting and the
 * gift-image fallback for URLs that fail to load.
 *
 * The locale is pinned to en-US so the inline result/error strings are
 * stable — the modal follows the browser language, like the how-to card.
 */

import { test, expect } from '@playwright/test';
import { resetData, openApp, injectPool } from './helpers';

test.use({ locale: 'en-US' });

/** A contract-3 payload as an agent would produce it (geschenke, new key). */
function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    contract: 3,
    family: 'geschenke',
    key: 'paste-probe',
    items: [{ id: 'kerze', name: 'Kerze' }],
    ...overrides,
  });
}

/** The class of the focused element (focus-trap assertions). */
function activeClass(page: import('@playwright/test').Page): () => Promise<string> {
  return () =>
    page.evaluate(() => (document.activeElement?.className ?? '').toString());
}

test.describe('Paste modal', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('the paste button opens an accessible dialog; Escape closes it', async ({ page }) => {
    await openApp(page, 'geschenke');
    await page.locator('[data-paste]').click();

    const modal = page.locator('.paste-modal');
    const dialog = page.locator('.paste-card[role="dialog"]');
    await expect(modal).toHaveClass(/open/);
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog).toHaveAttribute('aria-labelledby', 'paste-modal-title');

    // Focus lands in the textarea (the dialog owns the keyboard).
    await expect.poll(activeClass(page)).toContain('paste-input');
    // The shell behind is inert — Tab/AT cannot reach background controls.
    await expect(page.locator('.app-content')).toHaveAttribute('inert', '');

    // Focus trap: with an empty textarea the insert button is disabled, so
    // the cycle is textarea → close → textarea (Tab never escapes).
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-close');
    await page.keyboard.press('Tab');
    await expect.poll(activeClass(page)).toContain('paste-input');

    // Escape closes; the shell wakes up and focus returns to the trigger.
    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/open/);
    await expect(page.locator('.app-content')).not.toHaveAttribute('inert', '');
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-paste')))
      .toBe(true);
  });

  test('global shortcuts stand down while the modal is open', async ({ page }) => {
    await openApp(page, 'geschenke');
    const firstName = (await page.locator('.card.top .card-name').textContent()) ?? '';
    expect(firstName).not.toBe('');

    await page.locator('[data-paste]').click();
    await expect(page.locator('.paste-modal.open')).toBeVisible();

    // Arrows do not swipe while the dialog owns the keyboard.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.card.top .card-name')).toHaveText(firstName);

    // Typing reaches the textarea; Space types a space instead of zooming.
    await page.keyboard.type('x y');
    await page.keyboard.press('Space');
    await expect(page.locator('.paste-input')).toHaveValue('x y ');
    await expect(page.locator('.zoom.open')).toHaveCount(0);

    // The shortcuts work again once the dialog is gone.
    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).not.toHaveText(firstName);
  });

  test('paste import lands live, reports the result and switches the view', async ({ page }) => {
    await openApp(page, 'mtg-cards');

    // A geschenke payload with an unknown key: the import registers the
    // key, switches family/category and reveals it — without a reload.
    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        items: [
          { id: 'kerze', name: 'Kerze' },
          { id: 'tasse', name: 'Tasse' },
        ],
      }),
    );
    await page.locator('.paste-insert').click();

    // Inline result + the textarea cleared for the next paste of a batch.
    await expect(page.locator('.paste-result')).toHaveText('Added: 2');
    await expect(page.locator('.paste-input')).toHaveValue('');

    await page.keyboard.press('Escape');
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await expect(page.locator('.progress-label')).toContainText('/ 2');
  });

  test('an import dedupes against the existing pool and reports skipped items', async ({ page }) => {
    // Boot first (the database must exist), then inject the pool.
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'paste-probe',
      items: [{ id: 'kerze', name: 'Kerze' }],
      extraSections: { meta: {} },
    });
    await openApp(page, 'geschenke');
    // Select the injected key (the seed's person may be active).
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-item', { hasText: 'paste-probe' }).click();

    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        items: [
          { id: 'kerze', name: 'Kerze' }, // dupe of the existing item → skipped
          { id: 'tasse', name: 'Tasse' }, // new → added
        ],
      }),
    );
    await page.locator('.paste-insert').click();
    await expect(page.locator('.paste-result')).toHaveText('Added: 1, skipped: 1');

    await page.keyboard.press('Escape');
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).toHaveText('Tasse');
    await expect(page.locator('.progress-label')).toContainText('/ 2');
  });

  test('rejected pastes report the error inline and keep the text', async ({ page }) => {
    await openApp(page, 'geschenke');
    await page.locator('[data-paste]').click();

    const input = page.locator('.paste-input');
    const result = page.locator('.paste-result');

    // No JSON at all.
    await input.fill('this is not a payload');
    await page.locator('.paste-insert').click();
    await expect(result).toHaveText('Could not find readable JSON in this paste.');

    // Forbidden fields — the text stays so the payload can be fixed.
    await input.fill(payload({ deck: {} }));
    await page.locator('.paste-insert').click();
    await expect(result).toHaveText(
      'The payload contains deck/given/meta fields — those are not allowed.',
    );
    await expect(input).not.toHaveValue('');
  });

  test('a gift image that fails to load falls back to the medallion', async ({ page }) => {
    await openApp(page, 'geschenke');
    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      payload({
        key: 'broken-image-probe',
        items: [{ id: 'defekt', name: 'Defekt', image: 'http://127.0.0.1:1/missing.png' }],
      }),
    );
    await page.locator('.paste-insert').click();
    await expect(page.locator('.paste-result')).toHaveText('Added: 1');
    await page.keyboard.press('Escape');

    // The card shows the imported item; its image cannot load (connection
    // refused) → the medallion stands in, never the broken-image icon.
    await expect(page.locator('.card.top .card-name')).toHaveText('Defekt');
    await expect(page.locator('.card.top img.gift-img')).toHaveCount(0);
    await expect(page.locator('.card.top .gift-medallion')).toBeVisible();
  });
});