/**
 * E2E tests — the generic item fields on the card face (R7, D86;
 * REQUIREMENTS §3 item 10 / §4 item 2): an item is an OBJECT — `name`
 * (required) plus the optional `id`, `description`, `image`, `tags` and
 * `price`. The card face renders what is present (description as text,
 * image as a framed cover, tags as chips, price in its own line) and
 * degrades gracefully when a field is absent.
 *
 * The field whitelist is EXHAUSTIVE: unknown fields never reach the
 * model — they render nowhere and the swipe persist strips them (D74's
 * successor, D86). The paste path drops nameless items (nothing to
 * display, no identity to dedup by); the price rides into the zoom too
 * (plan step 12, N13 — where the old Scryfall price used to sit).
 *
 * These tests shape the BROWSER database directly (injectPool) — the
 * server is purely static (R5). The image field uses a data URL: same
 * rendering path as an http URL, zero network (hermetic, §8).
 */

import { test, expect } from '@playwright/test';
import { openApp, injectPool, readSection, waitForStartScreen } from './helpers';

/** A 1×1 PNG as a data URL — a DECODABLE image (a card whose image fails
 *  to load degrades to the medallion, §4 item 2, so a stub must not be
 *  used where the rendered image is the assertion). */
const DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Boots the app with ONE injected group and waits until it is on screen. */
async function openWithGroup(
  page: import('@playwright/test').Page,
  key: string,
  items: unknown[],
): Promise<void> {
  await page.goto('/');
  await waitForStartScreen(page);
  await injectPool(page, { key, items });
  await page.reload();
  // Data exists → the start screen dismisses itself (N2); a single group
  // loads without the picker.
  await expect(page.locator('.mode-select')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('.progress-label')).toHaveText(/\/ [1-9]/, { timeout: 15_000 });
}

test.describe('Item fields (app-side)', () => {
  test('the card face renders the whitelist fields and degrades when absent', async ({ page }) => {
    await openWithGroup(page, 'fields-probe', [
      {
        name: 'Kerze',
        description: 'Duftkerze aus Soax',
        price: '12,50 €',
        tags: ['wohnen', 'duft'],
        image: DATA_URL,
      },
      { name: 'Tasse' }, // bare item: every optional field absent
    ]);

    // Item 1: every whitelisted field renders.
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await expect(page.locator('.card.top .card-desc')).toHaveText('Duftkerze aus Soax');
    await expect(page.locator('.card.top .gift-meta')).toHaveText('12,50 €');
    await expect(page.locator('.card.top .tag-chips li')).toHaveText(['wohnen', 'duft']);
    await expect(page.locator('.card.top img.gift-img')).toHaveAttribute('src', DATA_URL);
    // An image replaces the fallback medallion.
    await expect(page.locator('.card.top .gift-medallion')).toHaveCount(0);

    // Item 2: absent fields degrade — no broken placeholders. The
    // description paragraph stays in the DOM but hidden ([hidden]).
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).toHaveText('Tasse');
    await expect(page.locator('.card.top .card-desc')).toBeHidden();
    await expect(page.locator('.card.top .gift-meta')).toHaveCount(0);
    await expect(page.locator('.card.top .tag-chips')).toHaveCount(0);
    await expect(page.locator('.card.top img.gift-img')).toHaveCount(0);
    await expect(page.locator('.card.top .gift-medallion')).toHaveText('🃏');
  });

  test('unknown fields never reach the screen or the persisted bookkeeping', async ({ page }) => {
    await openWithGroup(page, 'unknown-probe', [
      // The old `icon` field is gone from the whitelist (D86); the other
      // two are invented — none may render anywhere.
      { name: 'Glas', icon: '🍷', secret: 'geheim', colour: 'blau' },
    ]);

    // Nothing renders: the fallback face stands in (the icon field is NOT
    // the medallion anymore), and no unknown value leaks into the text.
    await expect(page.locator('.card.top .card-name')).toHaveText('Glas');
    await expect(page.locator('.card.top .gift-medallion')).toHaveText('🃏');
    await expect(page.locator('.card.top img.gift-img')).toHaveCount(0);
    const cardText = (await page.locator('.card.top .card-art').textContent()) ?? '';
    expect(cardText).not.toContain('geheim');
    expect(cardText).not.toContain('blau');
    expect(cardText).not.toContain('🍷');

    // The swipe persist strips them: the suggested entry is the canonical
    // whitelist shape ONLY (normalizeItem, D86).
    await page.keyboard.press('ArrowRight'); // like
    await expect
      .poll(
        async () => {
          const suggested = await readSection(page, 'suggested');
          return ((suggested?.['unknown-probe'] as unknown[]) ?? []).length;
        },
        { timeout: 10_000 },
      )
      .toBe(1);

    const suggested = await readSection(page, 'suggested');
    expect((suggested?.['unknown-probe'] as Array<Record<string, unknown>>)[0]).toEqual({
      name: 'Glas',
    });
  });

  test('an item without a name is skipped on paste', async ({ page }) => {
    await openApp(page);

    // A contract-4 payload with one nameless item, one description-only
    // item and one valid item: the two unusable entries are dropped and
    // counted as skipped (the payload itself lands).
    await page.locator('[data-paste]').click();
    await page.locator('.paste-input').fill(
      JSON.stringify({
        contract: 4,
        key: 'nameless-probe',
        items: [{ name: '   ' }, { description: 'ohne Namen' }, { name: 'Valide' }],
      }),
    );
    await page.locator('.paste-insert').click();
    // The valid item imports → success auto-closes the dialog (D106);
    // the 'Added: 1, skipped: 2' line stays invisible — the stack is the
    // proof that the nameless entries never entered the pool. The import
    // revealed the new group live (D61).
    await expect(page.locator('.paste-modal')).not.toHaveClass(/open/);
    await expect(page.locator('.card.top .card-name')).toHaveText('Valide');
    await expect(page.locator('.progress-label')).toHaveText('0 / 1 items');

    const current = await readSection(page, 'current');
    expect(current?.['nameless-probe']).toEqual([{ name: 'Valide' }]);
  });

  test('the price shows in the zoom too (and stays hidden without one)', async ({ page }) => {
    await openWithGroup(page, 'price-probe', [
      { name: 'Kerze', description: 'Duftkerze', price: '12,50 €' },
      { name: 'Tasse' },
    ]);

    await page.keyboard.press('Space');
    await expect(page.locator('.zoom')).toHaveClass(/open/);
    await expect(page.locator('.zoom-name')).toHaveText('Kerze');
    await expect(page.locator('.zoom-desc')).toHaveText('Duftkerze');
    await expect(page.locator('.zoom-price')).toHaveText('12,50 €');

    // A zoomed swipe advances AND re-zooms on the next card: its price
    // line stays away when the item carries none.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.zoom-name')).toHaveText('Tasse');
    await expect(page.locator('.zoom-desc')).toBeHidden();
    await expect(page.locator('.zoom-price')).toHaveCount(0);
    await expect(page.locator('.progress-label')).toHaveText('1 / 2 items');
  });
});
