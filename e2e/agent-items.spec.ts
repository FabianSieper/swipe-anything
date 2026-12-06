/**
 * E2E tests — the rich item schema (REQUIREMENTS.md §6): items carry
 * optional fields (description, tags, image, icon, price) and a real swipe
 * must not strip them (the full promise: agent fills → user swipes → data
 * persists).
 *
 * Browser-only (R1b) split: the server-contract tests below (POST bodies,
 * image upload, manifest, server-side normalization) stay as they are — the
 * server lives until R5. The two app-facing tests shape the BROWSER
 * database instead (injectPool) and read the persisted result back from
 * IndexedDB; the card image rides along as a data URL until the real asset
 * flow lands (R2/R5).
 */

import { test, expect } from '@playwright/test';
import { resetData, openApp, injectPool, readSection } from './helpers';

/** Minimal real PNG (8-byte signature is enough for a serve round-trip). */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

test.describe('Agent rich items', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('geschenke items keep every optional field', async ({ request }) => {
    const post = await request.post('/geschenke/suggestions', {
      data: {
        key: 'rich-probe',
        cards: [
          {
            name: 'Kerze',
            description: 'Duftend',
            tags: ['wohnen'],
            image: 'https://example.com/k.png',
            icon: '🕯️',
            price: '12 €',
          },
        ],
      },
    });
    expect(post.ok()).toBe(true);

    const file = await (await request.get('/geschenke/suggestions.json')).json();
    const gift = file.current['rich-probe'][0];
    expect(gift.description).toBe('Duftend');
    expect(gift.tags).toEqual(['wohnen']);
    expect(gift.image).toBe('https://example.com/k.png');
    expect(gift.icon).toBe('🕯️');
    expect(gift.price).toBe('12 €');
  });

  test('person meta can be set over HTTP', async ({ request }) => {
    const post = await request.post('/geschenke/suggestions', {
      data: {
        key: 'meta-probe',
        cards: [],
        meta: { name: 'Meta Person', occasion: 'Geburtstag', budget: '60' },
      },
    });
    expect(post.ok()).toBe(true);

    const file = await (await request.get('/geschenke/suggestions.json')).json();
    expect(file.meta['meta-probe'].name).toBe('Meta Person');
    expect(file.meta['meta-probe'].occasion).toBe('Geburtstag');
    expect(file.meta['meta-probe'].budget).toBe('60');
  });

  test('images upload and serve back unchanged', async ({ request }) => {
    const up = await request.post('/__agent/image', {
      headers: { 'content-type': 'image/png' },
      data: PNG,
    });
    expect(up.ok()).toBe(true);
    const { url } = await up.json();
    expect(url).toMatch(/^\/__agent\/image\//);

    const back = await request.get(url);
    expect(back.ok()).toBe(true);
    expect(Buffer.from(await back.body()).equals(PNG)).toBe(true);
  });

  test('the manifest lists the optional rich fields', async ({ request }) => {
    const manifest = await (await request.get('/__agent')).json();
    const fields = manifest.itemSchema.fields;
    expect(fields.name.required).toBe(true);
    for (const key of ['description', 'tags', 'image', 'icon', 'price']) {
      expect(fields[key], `${key} must be documented`).toBeTruthy();
      expect(fields[key].optional).toBe(true);
    }
  });

  test('the card face renders icon, image and tags', async ({ page }) => {
    // Interim asset flow (R1b): the image rides along as a data URL — the
    // browser database has no upload endpoint yet (R2/R5 bring the real
    // asset flow). The card face renders whatever the item's image field
    // carries, so a data URL exercises the same rendering path. The URL
    // must be a DECODABLE image: since R2a-2 (design §2.6) a card whose
    // image fails to load degrades to the medallion (never the broken-image
    // icon), so a truncated stub would be swapped out before we can see it.
    const dataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    // Boot first (the database must exist), then inject the person. An
    // empty meta entry makes the key a picker candidate whose label falls
    // back to the key. A cold boot seeds on the way — budget like openApp's.
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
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
    // Boot first (the database must exist), then inject the person.
    await page.goto('/');
    await expect(page.locator('.mode-option').first()).toBeVisible({ timeout: 15_000 });
    await injectPool(page, {
      family: 'geschenke',
      feature: '',
      key: 'rich-probe',
      items: [
        { name: 'Kerze', id: 'kerze-probe', tags: ['wohnen'], image: 'https://example.com/k.png', icon: '🕯️' },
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
    expect(gift.image).toBe('https://example.com/k.png');
    // D74: the id rides through swipes (dedup identity); icon left the
    // field set — the whitelist is exhaustive.
    expect(gift.id).toBe('kerze-probe');
    expect(gift.icon).toBeUndefined();
  });

  test('nameless items are dropped and the count reflects the survivors', async ({ request }) => {
    // §6.2: items without a name are dropped silently; the response count
    // reflects the survivors (review-5 T-5).
    const post = await request.post('/geschenke/suggestions', {
      data: {
        key: 'drop-probe',
        cards: [{ name: 'A' }, { description: 'nameless' }, '', { name: 'B' }],
      },
    });
    expect(post.ok()).toBe(true);
    expect((await post.json()).cards).toBe(2);

    const file = await (await request.get('/geschenke/suggestions.json')).json();
    expect(file.current['drop-probe'].map((g: { name: string }) => g.name)).toEqual(['A', 'B']);
  });

  test('suggested and liked stay disjoint, case-insensitively', async ({ request }) => {
    // serve.mjs filters the sibling file under its lock on every write; the
    // filter itself was never exercised (review-5 T-5).
    await request.post('/geschenke/suggested', { data: { key: 'oma', suggested: ['Tasse'] } });
    const liked = await request.post('/geschenke/liked', {
      data: { key: 'oma', liked: ['TASSE', 'Buch'] },
    });
    expect((await liked.json()).liked).toBe(1); // 'TASSE' dropped: already suggested
    const likedFile = await (await request.get('/geschenke/liked.json')).json();
    expect(likedFile.liked['oma'].map((g: { name: string }) => g.name)).toEqual(['Buch']);

    // Other direction: liked first, suggested later drops the liked name.
    await request.post('/geschenke/liked', { data: { key: 'oma', liked: ['Mugs'] } });
    const suggested = await request.post('/geschenke/suggested', {
      data: { key: 'oma', suggested: ['MUGS', 'Toy'] },
    });
    expect((await suggested.json()).suggested).toBe(1);
    const sugFile = await (await request.get('/geschenke/suggested.json')).json();
    expect(sugFile.suggested['oma'].map((g: { name: string }) => g.name)).toEqual(['Toy']);
  });
});