/**
 * E2E tests — the rich item fields on the app side (REQUIREMENTS §4
 * item 2): how the card face renders an item's optional fields (icon
 * medallion, image, tag chips) and how a swipe persists them into the
 * browser database (the id rides through as the dedup identity; the
 * persisted field whitelist is exhaustive — D74).
 *
 * These tests shape the BROWSER database directly (injectPool) — the
 * server is purely static (R5) and holds no data. The image field
 * carries a direct URL (D74 — no upload flow); a data URL exercises
 * the same rendering path.
 */

import { test, expect } from '@playwright/test';
import { openApp, injectPool, readSection, waitForStartScreen } from './helpers';

test.describe('Item fields (app-side)', () => {
  test('the card face renders icon, image and tags', async ({ page }) => {
    // The image field carries a direct URL (D74) — there is no upload
    // flow (the assets store is dormant). The card face renders whatever
    // the item's image field carries, so a data URL exercises the same
    // rendering path. The URL
    // must be a DECODABLE image: since R2a-2 (design §2.6) a card whose
    // image fails to load degrades to the medallion (never the broken-image
    // icon), so a truncated stub would be swapped out before we can see it.
    const dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    // Boot first (the database must exist), then inject the person. An
    // empty meta entry makes the key a picker candidate whose label falls
    // back to the key. The fresh start shows the how-to card (D73) — once
    // settled, the database exists and the injection can run.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'rich-probe',
      items: [
        { name: 'Kerze', icon: '🕯️' },
        { name: 'Tasse', image: dataUrl, tags: ['wohnen', 'duft'] },
      ],
      extraSections: { meta: {} },
    });
    await openApp(page, 'geschenke');
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-item', { hasText: 'rich-probe' }).click();
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');

    // Item 1: the icon replaces the fallback medallion, no image.
    await expect(page.locator('.card.top .gift-medallion')).toHaveText('🕯️');
    await expect(page.locator('.card.top img.gift-img')).toHaveCount(0);

    // Swipe to item 2: image + tag chips.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).toHaveText('Tasse');
    await expect(page.locator('.card.top img.gift-img')).toHaveAttribute('src', dataUrl);
    await expect(page.locator('.card.top .tag-chips li')).toHaveText(['wohnen', 'duft']);
  });

  test('a swipe keeps the rich fields end to end', async ({ page }) => {
    // Hermetic image (REQUIREMENTS §8): a data URL exercises the same
    // rendering/persistence path without any external request.
    const dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    // Boot first (the database must exist), then inject the person.
    await page.goto('/');
    await waitForStartScreen(page);
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'rich-probe',
      items: [
        { name: 'Kerze', id: 'kerze-probe', tags: ['wohnen'], image: dataUrl, icon: '🕯️' },
      ],
      extraSections: { meta: {} },
    });
    await openApp(page, 'geschenke');

    // Switch to the injected person through the picker.
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-item', { hasText: 'rich-probe' }).click();

    // The person switch reloads the session; wait until the new card is on
    // the stack, or the like keydown lands while the stage is still busy.
    await expect(page.locator('.card-name')).toHaveText('Kerze');

    // Like the card; the app persists the liked list into the browser
    // database.
    await page.keyboard.press('ArrowRight');

    // The persist is async — poll the liked section until it carries the
    // item (the IDB counterpart of the old liked.json poll).
    await expect
      .poll(
        async () => {
          const liked = await readSection(page, 'geschenke', '', 'liked');
          return ((liked?.['rich-probe'] as unknown[]) ?? []).length;
        },
        { timeout: 10_000 }
      )
      .toBe(1);

    const liked = await readSection(page, 'geschenke', '', 'liked');
    const gift = (liked?.['rich-probe'] as Array<Record<string, unknown>>)[0];
    expect(gift.name).toBe('Kerze');
    expect(gift.tags).toEqual(['wohnen']);
    expect(gift.image).toBe(dataUrl);
    // D74: the id rides through swipes (dedup identity); icon left the
    // field set — the whitelist is exhaustive.
    expect(gift.id).toBe('kerze-probe');
    expect(gift.icon).toBeUndefined();
  });
});