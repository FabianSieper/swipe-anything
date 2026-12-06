/**
 * E2E tests — the rich item schema (REQUIREMENTS.md §6): items carry
 * optional fields (description, tags, image, icon, price) and a real swipe
 * must not strip them (the full promise: agent fills → user swipes → data
 * persists).
 *
 * These are the server-contract tests (POST bodies, image upload,
 * manifest, server-side normalization) — they share the server's data
 * files and run in the serial api group (E2E split). The app-facing
 * counterparts (card-face rendering, swipe persistence of the fields)
 * live in item-fields.spec.ts and shape the browser database directly.
 */

import { test, expect } from '@playwright/test';
import { resetData } from './helpers';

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