/**
 * E2E tests — the agent interface (REQUIREMENTS.md §6):
 *
 *  - the served page links the machine-readable manifest;
 *  - the manifest describes every registered category (drift-guarded against
 *    the UI registry in src/app/data/categories.ts);
 *  - the manifest is honest: every advertised endpoint is round-tripped with
 *    the documented body (200), a wrong-shape body is rejected (400), and a
 *    brand-new key auto-registers so the picker sees it (REQUIREMENTS §6.2).
 */

import { test, expect } from '@playwright/test';
import { CATEGORIES } from '../src/app/data/categories';
import { resetData } from './helpers';

/** The documented probe body per category (mirrors the manifest bodies). */
const PROBE_BODY: Record<string, unknown> = {
  'mtg-cards': { archLink: 'https://archidekt.com/decks/agent-probe', cards: ['Lightning Bolt'] },
  'mtg-commanders': { archLink: 'https://archidekt.com/decks/agent-probe-cmd', cards: ['Ur-Dragon'] },
  geschenke: { key: 'agent-probe', cards: [{ name: 'Probe gift' }] },
};

test.describe('Agent interface', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('the served HTML links the agent manifest', async ({ page }) => {
    const html = await (await page.request.get('/')).text();
    expect(html).toContain('name="swipe-agent"');
    expect(html).toContain('content="/__agent"');
  });

  test('the manifest covers every registered category', async ({ request }) => {
    const manifest = await (await request.get('/__agent')).json();

    expect(manifest.name).toBe('swipe-anything');
    expect(manifest.baseUrl).toBe('/');
    const ids = manifest.categories.map((c: { id: string }) => c.id);
    // Drift guard: the manifest must list exactly the UI registry's categories.
    expect(ids.sort()).toEqual(CATEGORIES.map((c) => c.id).sort());

    for (const cat of manifest.categories as Array<Record<string, string>>) {
      expect(cat.keyField, `${cat.id} needs a key field`).toBeTruthy();
      expect(cat.keyHint, `${cat.id} needs a key hint`).toBeTruthy();
      for (const ep of ['suggestions', 'suggested', 'liked'] as const) {
        const entry = cat.endpoints[ep] as { get: string; post: string; body: string };
        expect(entry.post, `${cat.id} ${ep} needs a POST route`).toMatch(/^POST \//);
        expect(entry.get, `${cat.id} ${ep} needs a GET route`).toMatch(/^GET \//);
        expect(entry.body, `${cat.id} ${ep} needs a documented body`).toBeTruthy();
      }
    }

    expect(manifest.itemSchema.fields.name.required).toBe(true);
    expect(Array.isArray(manifest.workflow)).toBe(true);
    expect(manifest.workflow.length).toBeGreaterThan(0);
    expect(manifest.persistence).toBeTruthy();
  });

  test('every advertised endpoint round-trips and new keys auto-register', async ({ request }) => {
    const manifest = await (await request.get('/__agent')).json();

    for (const cat of manifest.categories as Array<Record<string, string>>) {
      const postRoute = cat.endpoints.suggestions.post as string; // 'POST /mtg/suggestions'
      const getRoute = cat.endpoints.suggestions.get as string;
      const postPath = postRoute.split(' ')[1];
      const getPath = getRoute.split(' ')[1];

      // 1) The documented body is accepted.
      const ok = await request.post(postPath, { data: PROBE_BODY[cat.id] });
      expect(ok.ok(), `${cat.id} suggestions POST failed`).toBe(true);
      expect((await ok.json()).ok).toBe(true);

      // 2) The advertised GET returns the pool.
      const got = await request.get(getPath);
      expect(got.ok(), `${cat.id} suggestions GET failed`).toBe(true);
      const file = await got.json();

      // 3) A brand-new key auto-registers (REQUIREMENTS §6.2): the picker's
      //    candidate section (deck for MTG — shared file for both features —
      //    meta for Geschenke) now contains it.
      const body = PROBE_BODY[cat.id] as Record<string, string>;
      if (cat.id === 'geschenke') {
        expect(Object.keys(file.meta || {}), 'geschenke meta auto-registration').toContain(body.key);
      } else {
        const shared = await (await request.get('/mtg/suggestions.json')).json();
        expect(Object.keys(shared.deck || {}), `${cat.id} deck auto-registration`).toContain(body.archLink);
      }

      // 4) A wrong-shape body is rejected.
      const bad = await request.post(postPath, { data: {} });
      expect(bad.status(), `${cat.id} wrong-shape body must 400`).toBe(400);
    }
  });
});