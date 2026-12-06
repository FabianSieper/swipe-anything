/**
 * paste-import.ts — contract-3 pure core unit tests (R2a-1).
 *
 * No IndexedDB, no signals: tolerant extraction, fatal-path validation
 * order, D74 item rules, payload-internal dedup, caps and the append-only
 * merge. The real adapters serve as the family rules.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGE_URL_BYTES,
  MAX_IMPORT_TAGS,
  MAX_PASTE_BYTES,
  MAX_PASTE_ITEMS,
  PASTE_CONTRACT,
  extractJsonBlock,
  isAcceptableImageUrl,
  mergeImportedItems,
  parsePastePayload,
} from '../../src/app/data/paste-import';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';
import type { ModeAdapter } from '../../src/app/data/adapter';
import type { SwipeItem } from '../../src/app/core/model/item';

/** The registry the service would hand the parser. */
function resolveAdapter(family: string): ModeAdapter | null {
  if (family === 'mtg') return mtgAdapter;
  if (family === 'geschenke') return geschenkeAdapter;
  return null;
}

/** A minimal valid MTG payload (feature required). */
function mtgPayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    contract: PASTE_CONTRACT,
    family: 'mtg',
    feature: 'cards',
    key: 'https://archidekt.com/decks/1',
    items: ['Sol Ring'],
    ...overrides,
  });
}

/** A minimal valid geschenke payload (no feature knob). */
function giftPayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    contract: PASTE_CONTRACT,
    family: 'geschenke',
    key: 'oma-erika',
    items: [{ id: 'puzzle', name: 'Puzzle' }],
    ...overrides,
  });
}

describe('extractJsonBlock', () => {
  it('returns a bare JSON object', () => {
    expect(extractJsonBlock('{"a":1}')).toBe('{"a":1}');
  });

  it('extracts from markdown code fences', () => {
    const text = 'Hier ist der Import:\n```json\n{"a":1}\n```\nViel Spaß!';
    expect(extractJsonBlock(text)).toBe('{"a":1}');
  });

  it('extracts from surrounding prose', () => {
    const text = 'Klappmerkl! Copy this: {"a": {"b": [1,2]}} — done.';
    expect(extractJsonBlock(text)).toBe('{"a": {"b": [1,2]}}');
  });

  it('takes the first parseable block when several follow', () => {
    const text = '{"a":1} und danach {"b":2}';
    expect(extractJsonBlock(text)).toBe('{"a":1}');
  });

  it('skips a balanced-but-invalid block and finds the next one', () => {
    const text = '{"a":1,} {"b":2}';
    expect(extractJsonBlock(text)).toBe('{"b":2}');
  });

  it('is escape-aware: braces and quotes inside strings do not confuse it', () => {
    const payload = { s: 'Klammern { } und " Quotes " im String' };
    const text = `Prosa ${JSON.stringify(payload)} Prosa`;
    expect(extractJsonBlock(text)).toBe(JSON.stringify(payload));
  });

  it('returns null when nothing parses', () => {
    expect(extractJsonBlock('keine klammern')).toBeNull();
    expect(extractJsonBlock('{"unbalanced": 1')).toBeNull();
    expect(extractJsonBlock('')).toBeNull();
  });

  it('stays work-bounded on a brace-heavy paste (review W4)', () => {
    // 200k unbalanced braces are O(n²) without a work budget — the budget
    // turns this into an immediate invalid-json instead of freezing the tab.
    const started = Date.now();
    const result = parsePastePayload('{'.repeat(200_000), resolveAdapter);
    expect(result).toEqual({ ok: false, error: 'invalid-json' });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('parsePastePayload — fatal paths (design §2.3 order)', () => {
  it('rejects oversized raw text BEFORE parsing (too-large)', () => {
    // Multi-byte chars make the byte cap bite below the char count.
    const huge = giftPayload().padEnd(MAX_PASTE_BYTES + 10, 'ä');
    expect(parsePastePayload(huge, resolveAdapter)).toEqual({ ok: false, error: 'too-large' });
  });

  it('rejects text without a parseable block (invalid-json)', () => {
    expect(parsePastePayload('ganz ohne json', resolveAdapter)).toEqual({
      ok: false,
      error: 'invalid-json',
    });
  });

  it('rejects non-object payloads (invalid-payload)', () => {
    expect(parsePastePayload('[]', resolveAdapter)).toEqual({ ok: false, error: 'invalid-payload' });
    expect(parsePastePayload('null', resolveAdapter)).toEqual({ ok: false, error: 'invalid-payload' });
    expect(parsePastePayload('"text"', resolveAdapter)).toEqual({ ok: false, error: 'invalid-payload' });
  });

  it('rejects wrong or missing contract versions (invalid-payload)', () => {
    for (const contract of [1, 2, 4, '3', undefined]) {
      const text = JSON.stringify({ contract, family: 'mtg', feature: 'cards', key: 'k', items: [] });
      expect(parsePastePayload(text, resolveAdapter)).toEqual({ ok: false, error: 'invalid-payload' });
    }
  });

  it('rejects unknown or missing families (invalid-payload)', () => {
    expect(parsePastePayload(giftPayload({ family: 'smash' }), resolveAdapter)).toEqual({
      ok: false,
      error: 'invalid-payload',
    });
    expect(parsePastePayload(giftPayload({ family: undefined }), resolveAdapter)).toEqual({
      ok: false,
      error: 'invalid-payload',
    });
  });

  it('rejects empty and prototype-chain keys (invalid-payload, W3/D51)', () => {
    for (const key of ['', '   ', '__proto__', 'constructor', 'toString', 'prototype']) {
      expect(parsePastePayload(giftPayload({ key }), resolveAdapter)).toEqual({
        ok: false,
        error: 'invalid-payload',
      });
    }
  });

  it('strips trailing slashes from the key', () => {
    const result = parsePastePayload(
      mtgPayload({ key: 'https://archidekt.com/decks/9///' }),
      resolveAdapter,
    );
    expect(result.ok && result.plan.key).toBe('https://archidekt.com/decks/9');
  });

  it('rejects non-array items (invalid-payload)', () => {
    for (const items of [undefined, {}, 'Sol Ring', 42]) {
      expect(parsePastePayload(giftPayload({ items }), resolveAdapter)).toEqual({
        ok: false,
        error: 'invalid-payload',
      });
    }
  });

  it('rejects deck/given/meta on the paste path (forbidden-fields, D60/D75)', () => {
    for (const field of ['deck', 'given', 'meta']) {
      expect(parsePastePayload(giftPayload({ [field]: [] }), resolveAdapter)).toEqual({
        ok: false,
        error: 'forbidden-fields',
      });
      // Even a null/empty value counts as PRESENT — the field must not ride.
      expect(parsePastePayload(giftPayload({ [field]: null }), resolveAdapter)).toEqual({
        ok: false,
        error: 'forbidden-fields',
      });
    }
  });

  it('enforces the MTG feature rule (cards/commanders only)', () => {
    for (const feature of [undefined, '', 'x', 'commanders ']) {
      expect(parsePastePayload(mtgPayload({ feature }), resolveAdapter)).toEqual({
        ok: false,
        error: 'feature',
      });
    }
    expect(parsePastePayload(mtgPayload({ feature: 'commanders' }), resolveAdapter).ok).toBe(true);
  });

  it('rejects any feature on geschenke (no knob)', () => {
    expect(parsePastePayload(giftPayload({ feature: 'cards' }), resolveAdapter)).toEqual({
      ok: false,
      error: 'feature',
    });
    expect(parsePastePayload(giftPayload({ feature: '' }), resolveAdapter).ok).toBe(true);
  });

  it('tolerates a leading BOM', () => {
    const result = parsePastePayload('\uFEFF' + giftPayload(), resolveAdapter);
    expect(result.ok).toBe(true);
  });
});

describe('parsePastePayload — plan shape', () => {
  it('builds an MTG plan (strings, feature kept, deck registration)', () => {
    const result = parsePastePayload(mtgPayload({ items: ['Sol Ring', ' Counterspell '] }), resolveAdapter);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.family).toBe('mtg');
    expect(result.plan.feature).toBe('cards');
    expect(result.plan.items).toEqual(['Sol Ring', 'Counterspell']);
    expect(result.plan.skipped).toBe(0);
    expect(result.plan.groupContext).toBeNull();
    expect(result.plan.registration).toEqual([
      { family: 'mtg', feature: '', section: 'deck', data: { 'https://archidekt.com/decks/1': [] } },
    ]);
  });

  it('builds a geschenke plan (no feature, meta+context registration)', () => {
    const result = parsePastePayload(giftPayload(), resolveAdapter);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.feature).toBe('');
    expect(result.plan.items).toEqual([{ name: 'Puzzle', id: 'puzzle' }]);
    expect(result.plan.registration.map((w) => w.section)).toEqual(['meta', 'context']);
  });

  it('never registers a key for an empty items list (M1)', () => {
    const result = parsePastePayload(giftPayload({ items: [] }), resolveAdapter);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items).toEqual([]);
    expect(result.plan.registration).toEqual([]);
  });

  it('normalizes groupContext: trimmed when set, null when absent/empty/wrong type', () => {
    const set = parsePastePayload(giftPayload({ groupContext: '  Für Erika  ' }), resolveAdapter);
    expect(set.ok && set.plan.groupContext).toBe('Für Erika');
    for (const groupContext of [undefined, '', '   ', 42, {}]) {
      const result = parsePastePayload(giftPayload({ groupContext }), resolveAdapter);
      expect(result.ok && result.plan.groupContext).toBeNull();
    }
  });
});

describe('parsePastePayload — D74 gift item rules', () => {
  const parseGift = (item: unknown) =>
    parsePastePayload(giftPayload({ items: [item] }), resolveAdapter);

  it('requires at least id or name', () => {
    for (const item of [{}, { description: 'nur text' }, { tags: ['x'] }, 42, null, 'string']) {
      const result = parseGift(item);
      expect(result.ok && result.plan.skipped).toBe(1);
      expect(result.ok && result.plan.items).toEqual([]);
    }
  });

  it('falls back to the id as display name', () => {
    const result = parseGift({ id: 'lego-42' });
    expect(result.ok && result.plan.items).toEqual([{ name: 'lego-42', id: 'lego-42' }]);
  });

  it('keeps the full field set and strips icon + unknown fields', () => {
    const result = parseGift({
      id: 'kerze',
      name: 'Kerze',
      description: 'Duftend',
      image: 'https://example.de/k.png',
      tags: ['wohnen', 'duft'],
      price: '12 €',
      icon: '🕯️',
      junk: { deep: true },
    });
    expect(result.ok && result.plan.items).toEqual([
      {
        name: 'Kerze',
        id: 'kerze',
        description: 'Duftend',
        image: 'https://example.de/k.png',
        tags: ['wohnen', 'duft'],
        price: '12 €',
      },
    ]);
  });

  it('caps tags at MAX_IMPORT_TAGS', () => {
    const result = parseGift({ name: 'x', tags: ['1', '2', '3', '4', '5', '6', '7'] });
    expect(result.ok && (result.plan.items[0] as Record<string, unknown>)['tags']).toEqual([
      '1', '2', '3', '4', '5',
    ]);
    expect(MAX_IMPORT_TAGS).toBe(5);
  });

  it('drops an unacceptable image URL but keeps the item', () => {
    for (const image of ['javascript:alert(1)', 'data:image/png;base64,AAA', 'file:///x', 'blob:x', 'ftp://x.de/x', '']) {
      const result = parseGift({ name: 'x', image });
      expect(result.ok && result.plan.items).toEqual([{ name: 'x' }]);
    }
  });

  it('drops image URLs over the byte cap', () => {
    const huge = 'https://example.de/' + 'a'.repeat(MAX_IMAGE_URL_BYTES);
    const result = parseGift({ name: 'x', image: huge });
    expect(result.ok && result.plan.items).toEqual([{ name: 'x' }]);
  });

  it('dedups within the payload by id (first-wins), name as fallback', () => {
    const result = parsePastePayload(
      giftPayload({
        items: [
          { id: 'lego', name: 'LEGO Classic' },
          { id: 'lego', name: 'LEGO Anders' }, // same id → dropped
          { name: 'Puzzle' },
          { name: ' puzzle ' }, // normalized name dupe → dropped
        ],
      }),
      resolveAdapter,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items).toEqual([{ name: 'LEGO Classic', id: 'lego' }, { name: 'Puzzle' }]);
    expect(result.plan.skipped).toBe(2);
  });

  it('truncates overflow beyond MAX_PASTE_ITEMS (counted as skipped)', () => {
    const items = Array.from({ length: MAX_PASTE_ITEMS + 20 }, (_, i) => ({ id: 'i' + i, name: 'Item ' + i }));
    const result = parsePastePayload(giftPayload({ items }), resolveAdapter);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items).toHaveLength(MAX_PASTE_ITEMS);
    expect(result.plan.skipped).toBe(20);
  });
});

describe('isAcceptableImageUrl (D58/D76c)', () => {
  it('accepts http(s) URLs up to the byte cap', () => {
    expect(isAcceptableImageUrl('https://example.de/a.jpg')).toBe(true);
    expect(isAcceptableImageUrl('http://example.de/a.jpg')).toBe(true); // mixed content → onerror fallback
    expect(isAcceptableImageUrl('HTTPS://EXAMPLE.DE/A.JPG')).toBe(true);
    expect(isAcceptableImageUrl('https://example.de/' + 'a'.repeat(MAX_IMAGE_URL_BYTES - 20))).toBe(true);
  });

  it('rejects other schemes, empties and non-strings', () => {
    for (const value of [
      'javascript:alert(1)',
      'data:image/png;base64,AAA',
      'file:///etc/passwd',
      'blob:https://example.de/x',
      'ftp://example.de/x',
      'example.de/a.jpg',
      '',
      '   ',
      42,
      null,
      {},
    ]) {
      expect(isAcceptableImageUrl(value)).toBe(false);
    }
  });

  it('rejects URLs over the byte cap', () => {
    expect(isAcceptableImageUrl('https://example.de/' + 'a'.repeat(MAX_IMAGE_URL_BYTES))).toBe(false);
  });
});

describe('mergeImportedItems (D46 append-only)', () => {
  /** The D74 dedup rule as a standalone key function. */
  const key = (item: SwipeItem): string => {
    const obj = (typeof item === 'string' ? { name: item } : item) as { id?: string; name?: string };
    return String(obj.id || obj.name || '').toLowerCase();
  };

  it('appends new items and keeps the existing order', () => {
    const existing = [{ name: 'A' }, { name: 'B' }];
    const incoming = [{ name: 'C' }, { name: 'A' }]; // A collides
    const { merged, skipped } = mergeImportedItems(existing, incoming, key);
    expect(merged).toEqual([{ name: 'A' }, { name: 'B' }, { name: 'C' }]);
    expect(skipped).toBe(1);
  });

  it('does not mutate the existing list', () => {
    const existing = [{ name: 'A' }];
    mergeImportedItems(existing, [{ name: 'B' }], key);
    expect(existing).toEqual([{ name: 'A' }]);
  });

  it('dedups by the injected key function (id with name fallback)', () => {
    const existing = [{ name: 'Puzzle', id: 'p1' }];
    const incoming = [{ name: 'Puzzle!', id: 'p1' }, { name: 'Neu' }];
    const { merged, skipped } = mergeImportedItems(existing, incoming, key);
    expect(merged).toHaveLength(2);
    expect(skipped).toBe(1);
  });

  it('handles empty inputs', () => {
    expect(mergeImportedItems([], [], key)).toEqual({ merged: [], skipped: 0 });
    expect(mergeImportedItems([{ name: 'A' }], [], key)).toEqual({ merged: [{ name: 'A' }], skipped: 0 });
  });
});
