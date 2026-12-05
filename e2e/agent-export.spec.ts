/**
 * E2E tests — list export (REQUIREMENTS.md §3 + §6): the agent-facing
 * GET /__agent/export returns the four swipe lists (unswiped / swiped /
 * liked / disliked) as JSON or CSV, and the topbar export menu downloads
 * the very same lists from the UI.
 *
 * List semantics mirror the app's pool rules (§4): swiped cards leave the
 * pool (geschenke keeps suggested/liked disjoint, MTG the full block-list),
 * so
 *   unswiped = current − deck/given − suggested − liked
 *   swiped   = suggested ∪ liked
 *   liked    = liked
 *   disliked = suggested − liked
 */

import { test, expect } from '@playwright/test';
import { resetData, openApp } from './helpers';

const EXPORT_URL = '/__agent/export';

/** Builds an export request URL from the parts. */
function exportQuery(parts: Record<string, string>): string {
  const qs = new URLSearchParams(parts).toString();
  return `${EXPORT_URL}?${qs}`;
}

test.describe('Agent export', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('geschenke export lists mirror the swipe state', async ({ request }) => {
    await request.post('/geschenke/suggestions', {
      data: { key: 'export-probe', cards: ['Kerze', 'Tasse', 'Buch'] },
    });
    // Faithful client payloads: geschenke files are disjoint — suggested
    // holds only the not-liked swipe, liked the liked ones.
    await request.post('/geschenke/suggested', { data: { key: 'export-probe', suggested: ['Tasse'] } });
    await request.post('/geschenke/liked', { data: { key: 'export-probe', liked: ['Buch'] } });

    const names = async (list: string): Promise<string[]> => {
      const res = await request.get(exportQuery({ category: 'geschenke', key: 'export-probe', list }));
      expect(res.ok(), `export ${list} failed`).toBe(true);
      const items = await res.json();
      return items.map((item: { name: string }) => item.name);
    };

    expect(await names('unswiped')).toEqual(['Kerze']);
    expect(await names('swiped')).toEqual(['Tasse', 'Buch']);
    expect(await names('liked')).toEqual(['Buch']);
    expect(await names('disliked')).toEqual(['Tasse']);
  });

  test('mtg export excludes the deck list and merges liked into swiped', async ({ request }) => {
    const archLink = 'https://archidekt.com/decks/export-probe';
    await request.post('/mtg/suggestions', {
      data: { archLink, cards: ['Lightning Bolt', 'Sol Ring', 'Ancestral Vision'] },
    });
    await request.post('/mtg/deck', { data: { archLink, deck: ['Ancestral Vision'] } });
    // The app writes every swiped card into suggested; liked additionally.
    await request.post('/mtg/suggested', { data: { archLink, suggested: ['Sol Ring', 'Lightning Bolt'] } });
    await request.post('/mtg/liked', { data: { archLink, liked: ['Lightning Bolt'] } });

    const names = async (list: string): Promise<string[]> => {
      const res = await request.get(exportQuery({ category: 'mtg-cards', key: archLink, list }));
      expect(res.ok(), `export ${list} failed`).toBe(true);
      const items = await res.json();
      return items.map((item: string | { name: string }) => (typeof item === 'string' ? item : item.name));
    };

    expect(await names('unswiped')).toEqual([]);
    expect(await names('swiped')).toEqual(['Sol Ring', 'Lightning Bolt']);
    expect(await names('liked')).toEqual(['Lightning Bolt']);
    expect(await names('disliked')).toEqual(['Sol Ring']);
  });

  test('csv export carries the rich fields and escapes them', async ({ request }) => {
    await request.post('/geschenke/suggestions', {
      data: {
        key: 'export-probe',
        cards: [
          { name: 'Kerze, duftend', description: 'Duft "winter"', tags: ['wohnen', 'duft'], price: '12 €' },
        ],
      },
    });

    const res = await request.get(exportQuery({ category: 'geschenke', key: 'export-probe', list: 'unswiped', format: 'csv' }));
    expect(res.ok()).toBe(true);
    expect(res.headers()['content-type']).toContain('text/csv');
    const csv = await res.text();
    // RFC 4180: CRLF line endings.
    const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
    expect(lines[0]).toBe('name,description,tags,image,icon,price');
    // Commas and quotes are escaped per RFC 4180.
    expect(lines[1]).toContain('"Kerze, duftend"');
    expect(lines[1]).toContain('"Duft ""winter"""');
    expect(lines[1]).toContain('wohnen; duft');
  });

  test('bad requests are rejected, unknown keys 404', async ({ request }) => {
    const badList = await request.get(exportQuery({ category: 'geschenke', key: 'x', list: 'bogus' }));
    expect(badList.status()).toBe(400);

    const badCategory = await request.get(exportQuery({ category: 'nope', key: 'x', list: 'liked' }));
    expect(badCategory.status()).toBe(400);

    const missingKey = await request.get(exportQuery({ category: 'geschenke', list: 'liked' }));
    expect(missingKey.status()).toBe(400);

    const unknownKey = await request.get(exportQuery({ category: 'geschenke', key: 'ghost', list: 'liked' }));
    expect(unknownKey.status()).toBe(404);
  });

  test('the manifest documents the export endpoint', async ({ request }) => {
    const manifest = await (await request.get('/__agent')).json();
    expect(manifest.export).toBeTruthy();
    expect(manifest.export.get).toMatch(/^GET \/__agent\/export/);
    expect(manifest.export.query.list).toContain('unswiped');
    expect(manifest.export.query.list).toContain('disliked');
  });

  test('the topbar export menu downloads the same list', async ({ page, request }) => {
    await request.post('/geschenke/suggestions', {
      data: { key: 'export-probe', cards: [{ name: 'Kerze' }, { name: 'Tasse' }] },
    });
    await openApp(page, 'geschenke');
    await page.locator('.picker-btn').click();
    await page.locator('.picker-menu-item', { hasText: 'export-probe' }).click();
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');

    // Open the export menu, pick the unswiped list → JSON download.
    await page.locator('[data-export]').click();
    await expect(page.locator('.export-menu.open')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.export-option', { hasText: 'Noch offene Ideen' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('swipe-geschenke-export-probe-unswiped.json');
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream as AsyncIterable<Buffer>) chunks.push(chunk);
    const items = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(items.map((item: { name: string }) => item.name)).toEqual(['Kerze', 'Tasse']);

    // While the menu is closed again the swipe shortcuts work; reopening it
    // lets the global handler stand down (ArrowRight must not swipe).
    await page.locator('[data-export]').click();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.card.top .card-name')).toHaveText('Kerze');
    await page.keyboard.press('Escape');
    await expect(page.locator('.export-menu.open')).toHaveCount(0);
  });
});
