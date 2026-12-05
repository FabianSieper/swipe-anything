/**
 * E2E tests — server hardening from critical review 1 (serve.mjs).
 *
 * Every test here pins a real defect the reviewer reproduced against the
 * live server: hung requests on falsy bodies, __proto__ key writes that
 * vanish, method-agnostic data routes, MTG object-stringification, corrupt
 * file destruction, unbounded JSON bodies, progress resets that did not
 * restore the pool, and empty image uploads.
 */

import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resetData } from './helpers';

/** Short enough to keep a red run (hung requests) from stalling the suite. */
const PROBE_TIMEOUT = 4000;

test.describe('Agent hardening', () => {
  test.beforeEach(async ({ request }) => {
    await resetData(request);
  });

  test('falsy JSON bodies get a 400 instead of hanging', async ({ request }) => {
    // `null`/`0`/`false`/`""` are valid JSON but falsy — `if (!parsed)
    // return;` answered nothing and the request hung until client timeout.
    for (const body of ['null', '0', 'false', '""']) {
      for (const url of ['/geschenke/suggestions', '/mtg/suggestions', '/mtg/deck']) {
        const res = await request.post(url, {
          data: body,
          headers: { 'content-type': 'application/json' },
          timeout: PROBE_TIMEOUT,
        });
        expect(res.status(), `body ${body} → ${url}`).toBe(400);
      }
    }
  });

  test('the reserved key __proto__ is rejected on write paths', async ({ request }) => {
    // `container["__proto__"] = [...]` hits the prototype setter: nothing
    // persists, yet the response claimed ok:true (silent data loss).
    const geschenke = await request.post('/geschenke/suggestions', {
      data: { key: '__proto__', cards: ['Socken'] },
    });
    expect(geschenke.status()).toBe(400);
    const mtg = await request.post('/mtg/suggestions', {
      data: { archLink: '__proto__', cards: ['Sol Ring'] },
    });
    expect(mtg.status()).toBe(400);

    // A normal key still works afterwards.
    const ok = await request.post('/geschenke/suggestions', {
      data: { key: 'hardening-probe', cards: ['Kerze'] },
    });
    expect(ok.ok()).toBe(true);
  });

  test('data routes reject methods other than GET/POST', async ({ request }) => {
    // The data handlers branched on method !== "GET" — PUT/DELETE fell into
    // the POST branch and mutated data.
    const before = await (await request.get('/geschenke/suggested')).json();
    const put = await request.put('/mtg/suggestions', {
      data: { archLink: 'https://archidekt.com/decks/hardening', cards: ['A'] },
    });
    expect(put.status()).toBe(405);
    const del = await request.delete('/geschenke/suggested');
    expect(del.status()).toBe(405);

    // Nothing mutated — the seed state (incl. auto-registered entries) is intact.
    const after = await (await request.get('/geschenke/suggested')).json();
    expect(after).toEqual(before);
  });

  test('MTG pools reject rich-object cards', async ({ request }) => {
    // MTG items are plain strings (§6.3); an object stringified to
    // "[object Object]" and every such card then dedup-collided.
    const res = await request.post('/mtg/suggestions', {
      data: { archLink: 'https://archidekt.com/decks/hardening', cards: [{ name: 'Sol Ring' }] },
    });
    expect(res.status()).toBe(400);

    // Plain strings still work.
    const ok = await request.post('/mtg/suggestions', {
      data: { archLink: 'https://archidekt.com/decks/hardening', cards: ['Sol Ring'] },
    });
    expect(ok.ok()).toBe(true);
  });

  test('corrupt data files are preserved, BOM files parse', async ({ request }) => {
    // A garbage file used to be served as the fallback and destroyed by the
    // next write; a BOM-prefixed valid file looked corrupt.
    const file = join(process.cwd(), 'data', 'geschenke', 'suggestions.json');
    writeFileSync(file, '{{{ not json');
    const res = await request.get('/geschenke/suggestions');
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ version: 1, current: {}, given: {}, meta: {} });
    // The corrupt bytes survive in a .corrupt file instead of being lost.
    const aside = file + '.corrupt';
    expect(existsSync(aside)).toBe(true);
    expect(readFileSync(aside, 'utf8')).toBe('{{{ not json');

    // A BOM-prefixed valid file is not corrupt.
    writeFileSync(
      file,
      '\uFEFF' + JSON.stringify({ version: 1, current: { 'bom-probe': ['Kerze'] }, given: {}, meta: {} })
    );
    const bom = await request.get('/geschenke/suggestions');
    expect((await bom.json()).current['bom-probe']).toEqual(['Kerze']);

    await resetData(request);
  });

  test('oversized JSON bodies get a 413', async ({ request }) => {
    // No size limit: a 20 MB body was fully buffered and parsed (memory-DoS).
    const big = 'a'.repeat(5 * 1024 * 1024 + 1024); // just over the 5 MB cap
    const res = await request.post('/geschenke/suggestions', {
      data: JSON.stringify({ key: 'hardening-probe', cards: [big] }),
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status()).toBe(413);
  });

  test('progress reset puts swiped items back into the pool', async ({ request }) => {
    // decide() prunes swiped items from current and persists them, so
    // clearing suggested/liked alone did NOT make items swipable again —
    // the reset must move them back (REQUIREMENTS §6.7).
    await request.post('/geschenke/suggestions', { data: { key: 'reset-probe', cards: ['A', 'B', 'C'] } });
    // Faithful post-swipe client persist: the pool holds only the unswiped.
    await request.post('/geschenke/suggestions', { data: { key: 'reset-probe', cards: ['A'] } });
    await request.post('/geschenke/suggested', { data: { key: 'reset-probe', suggested: ['B'] } });
    await request.post('/geschenke/liked', { data: { key: 'reset-probe', liked: ['C'] } });

    const res = await request.delete('/__agent/progress?category=geschenke&key=reset-probe');
    expect(res.ok()).toBe(true);
    expect((await res.json()).restored).toBe(2);

    const current = await (await request.get('/geschenke/suggestions')).json();
    // Geschenke items are rich objects — compare by name.
    const names = (items: Array<string | { name: string }>): string[] =>
      items.map((i) => (typeof i === 'string' ? i : i.name)).sort();
    expect(names(current.current['reset-probe'])).toEqual(['A', 'B', 'C']);
    // …and swipable again: the unswiped export holds all three.
    const unswiped = await (
      await request.get('/__agent/export?category=geschenke&key=reset-probe&list=unswiped')
    ).json();
    expect(unswiped.length).toBe(3);

    // The MTG pair restores the same way.
    const archLink = 'https://archidekt.com/decks/reset-probe';
    await request.post('/mtg/suggestions', { data: { archLink, cards: ['A', 'B'] } });
    await request.post('/mtg/suggestions', { data: { archLink, cards: ['A'] } });
    await request.post('/mtg/suggested', { data: { archLink, suggested: ['B'] } });
    const mtgReset = await request.delete(
      '/__agent/progress?category=mtg-cards&key=' + encodeURIComponent(archLink)
    );
    expect(mtgReset.ok()).toBe(true);
    const mtgCurrent = await (await request.get('/mtg/suggestions')).json();
    expect([...mtgCurrent.current[archLink]].sort()).toEqual(['A', 'B']);
  });

  test('empty image uploads are rejected', async ({ request }) => {
    // Zero-byte bodies were accepted and stored as assets.
    const res = await request.post('/__agent/image', {
      data: '',
      headers: { 'content-type': 'image/png' },
    });
    expect(res.status()).toBe(400);
  });

  test('an oversized image upload is rejected with 413', async ({ request }) => {
    // §6.3: 4 MB cap on POST /__agent/image (the JSON 413 is tested above;
    // this pins the image path, review-5 T-5).
    const res = await request.post('/__agent/image', {
      headers: { 'content-type': 'image/png' },
      data: Buffer.alloc(4 * 1024 * 1024 + 64, 7),
    });
    expect(res.status()).toBe(413);
  });
});