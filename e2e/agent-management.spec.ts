/**
 * E2E tests — the agent management endpoints (REQUIREMENTS.md §6.7):
 * DELETE /__agent/key | /__agent/category | /__agent/progress | /__agent/all
 * — clear, delete and reset, all agent-driven, no destructive UI. The
 * manifest documents them; every operation is idempotent and picked up by
 * the app on the next page load.
 */

import { test, expect } from '@playwright/test';
import { resetData } from './helpers';

/** MTG keys are Archidekt URLs — they need query encoding. */
const PROBE_DECK = 'https://archidekt.com/decks/mgmt-probe';
const PROBE_DECK_Q = encodeURIComponent(PROBE_DECK);

test.describe('Agent management', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('deletes one key everywhere (geschenke)', async ({ request }) => {
    // Two persons; the doomed one also carries swipe state.
    await request.post('/geschenke/suggestions', { data: { key: 'keep', cards: ['Book'] } });
    await request.post('/geschenke/suggestions', {
      data: { key: 'drop', cards: [{ name: 'Candle', price: '10' }] },
    });
    await request.post('/geschenke/suggested', { data: { key: 'drop', suggested: ['Toy'] } });
    await request.post('/geschenke/liked', { data: { key: 'drop', liked: [{ name: 'Flowers' }] } });

    const res = await request.delete('/__agent/key?category=geschenke&key=drop');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.removed).toEqual({ current: 1, suggested: 1, liked: 1 });

    const sugg = await (await request.get('/geschenke/suggestions.json')).json();
    expect(Object.keys(sugg.current)).toContain('keep');
    expect(Object.keys(sugg.current)).not.toContain('drop');
    // The auto-registered meta entry is gone too.
    expect(Object.keys(sugg.meta)).not.toContain('drop');
    expect(Object.keys(sugg.meta)).toContain('keep');

    const suggested = await (await request.get('/geschenke/suggested.json')).json();
    expect(suggested.suggested['drop']).toBeUndefined();
    const liked = await (await request.get('/geschenke/liked.json')).json();
    expect(liked.liked['drop']).toBeUndefined();
  });

  test('deletes one MTG key across both features and the shared deck list', async ({ request }) => {
    await request.post('/mtg/suggestions', { data: { archLink: PROBE_DECK, cards: ['Lightning Bolt'] } });
    await request.post('/mtg/commander-suggestions', { data: { archLink: PROBE_DECK, cards: ['Ur-Dragon'] } });
    await request.post('/mtg/suggested', { data: { archLink: PROBE_DECK, suggested: ['Sol Ring'] } });
    await request.post('/mtg/liked', { data: { archLink: PROBE_DECK, liked: ['Counterspell'] } });

    const res = await request.delete(`/__agent/key?category=mtg-cards&key=${PROBE_DECK_Q}`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    // Both features' pools counted (the family is shared).
    expect(body.removed).toEqual({ current: 2, suggested: 1, liked: 1 });

    const shared = await (await request.get('/mtg/suggestions.json')).json();
    expect(shared.current[PROBE_DECK]).toBeUndefined();
    // The auto-registered deck entry is gone as well.
    expect(shared.deck[PROBE_DECK]).toBeUndefined();
    const cmd = await (await request.get('/mtg/commander-suggestions.json')).json();
    expect(cmd.current[PROBE_DECK]).toBeUndefined();
    for (const file of ['mtg/suggested.json', 'mtg/liked.json', 'mtg/commander-suggested.json', 'mtg/commander-liked.json']) {
      const data = await (await request.get('/' + file)).json();
      const section = file.includes('suggested') ? 'suggested' : 'liked';
      expect(data[section][PROBE_DECK], file).toBeUndefined();
    }
  });

  test('deleting an unknown key is idempotent', async ({ request }) => {
    const res = await request.delete('/__agent/key?category=geschenke&key=ghost');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.removed).toEqual({ current: 0, suggested: 0, liked: 0 });
  });

  test('bad requests are rejected', async ({ request }) => {
    // No params at all.
    expect((await request.delete('/__agent/key')).status()).toBe(400);
    // category present, key missing / empty.
    expect((await request.delete('/__agent/key?category=geschenke')).status()).toBe(400);
    expect((await request.delete('/__agent/key?category=geschenke&key=')).status()).toBe(400);
    // Unknown category.
    expect((await request.delete('/__agent/key?category=nope&key=x')).status()).toBe(400);
    expect((await request.delete('/__agent/category?category=nope')).status()).toBe(400);
    expect((await request.delete('/__agent/progress?category=nope')).status()).toBe(400);
  });

  test('wipes a whole category (geschenke) and both MTG views', async ({ request }) => {
    await request.post('/geschenke/suggestions', { data: { key: 'wipe-a', cards: ['Book'] } });
    await request.post('/geschenke/suggestions', { data: { key: 'wipe-b', cards: ['Pen'] } });

    const res = await request.delete('/__agent/category?category=geschenke');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.keysRemoved).toBeGreaterThanOrEqual(2);

    const sugg = await (await request.get('/geschenke/suggestions.json')).json();
    expect(Object.keys(sugg.current)).toHaveLength(0);
    expect(Object.keys(sugg.meta)).toHaveLength(0);
    expect(Object.keys(sugg.given)).toHaveLength(0);

    // The two MTG categories share one data layer: a wipe covers both views.
    await request.post('/mtg/commander-suggestions', {
      data: { archLink: 'https://archidekt.com/decks/wipe-cmd', cards: ['Ur-Dragon'] },
    });
    await request.delete('/__agent/category?category=mtg-cards');
    const cmd = await (await request.get('/mtg/commander-suggestions.json')).json();
    expect(Object.keys(cmd.current)).toHaveLength(0);
    const shared = await (await request.get('/mtg/suggestions.json')).json();
    expect(Object.keys(shared.deck)).toHaveLength(0);
  });

  test('resets swipe progress for one key without touching the pool', async ({ request }) => {
    await request.post('/mtg/suggestions', { data: { archLink: PROBE_DECK, cards: ['A', 'B'] } });
    await request.post('/mtg/suggested', { data: { archLink: PROBE_DECK, suggested: ['A'] } });
    await request.post('/mtg/liked', { data: { archLink: PROBE_DECK, liked: ['B'] } });

    const res = await request.delete(`/__agent/progress?category=mtg-cards&key=${PROBE_DECK_Q}`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.cleared).toEqual({ suggested: 1, liked: 1 });

    const suggested = await (await request.get('/mtg/suggested.json')).json();
    const liked = await (await request.get('/mtg/liked.json')).json();
    expect(suggested.suggested[PROBE_DECK]).toBeUndefined();
    expect(liked.liked[PROBE_DECK]).toBeUndefined();
    // The pool (current) is untouched — everything can be swiped again.
    const sugg = await (await request.get('/mtg/suggestions.json')).json();
    expect(sugg.current[PROBE_DECK]).toEqual(['A', 'B']);
  });

  test('resets progress for the whole category without a key', async ({ request }) => {
    await request.post('/geschenke/suggestions', { data: { key: 'p1', cards: ['Book'] } });
    await request.post('/geschenke/suggestions', { data: { key: 'p2', cards: ['Pen'] } });
    await request.post('/geschenke/suggested', { data: { key: 'p1', suggested: ['Book'] } });
    await request.post('/geschenke/suggested', { data: { key: 'p2', suggested: ['Pen'] } });

    const res = await request.delete('/__agent/progress?category=geschenke');
    expect(res.ok()).toBeTruthy();
    const suggested = await (await request.get('/geschenke/suggested.json')).json();
    expect(Object.keys(suggested.suggested)).toHaveLength(0);
    // The pools survive a progress reset.
    const sugg = await (await request.get('/geschenke/suggestions.json')).json();
    expect(Object.keys(sugg.current)).toContain('p1');
    expect(Object.keys(sugg.current)).toContain('p2');
  });

  test('wipe-all returns the app to the first-visit how-to', async ({ page, request }) => {
    const res = await request.delete('/__agent/all');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.keysRemoved).toBeGreaterThanOrEqual(1); // the seed keys

    // Every pool is empty → the start screen shows the how-to card (§2.5).
    await page.goto('/');
    await expect(page.locator('.howto-card')).toBeVisible();
    await expect(page.locator('.mode-option')).toHaveCount(0);
  });

  test('the manifest documents the management endpoints', async ({ request }) => {
    const manifest = await (await request.get('/__agent')).json();
    const mgmt = manifest.management;
    expect(mgmt, 'management section').toBeTruthy();
    for (const ep of ['deleteKey', 'deleteCategory', 'resetProgress', 'deleteAll'] as const) {
      const entry = mgmt.endpoints[ep];
      expect(entry?.delete, `${ep} needs a DELETE route`).toMatch(/^DELETE \/__agent\//);
      expect(entry.note, `${ep} needs a note`).toBeTruthy();
    }
  });
});