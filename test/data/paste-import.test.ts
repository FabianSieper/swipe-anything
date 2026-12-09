/**
 * paste-import.ts — contract-4 pure core unit tests (R7 Phase B).
 *
 * No IndexedDB, no signals: tolerant extraction, the fatal-path order of
 * design §2.3, the generic D86 item rules (name REQUIRED, exhaustive
 * whitelist), payload-internal dedup, caps, groupContext semantics and the
 * append-only merge. ONE generic payload shape replaces the old
 * family/feature split — family/feature are now forbidden fields (N11), and
 * the parser no longer takes an adapter registry (genericAdapter is fixed).
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGE_URL_BYTES,
  MAX_IMPORT_TAGS,
  MAX_PASTE_BYTES,
  MAX_PASTE_ITEMS,
  PASTE_CONTRACT,
  extractJsonBlock,
  importDedupKey,
  isAcceptableImageUrl,
  mergeImportedItems,
  normalizeImportItem,
  parsePastePayload,
} from '../../src/app/data/paste-import';
import type { SwipeItem } from '../../src/app/core/model/item';

/**
 * A minimal valid contract-4 payload. Overrides merge over the defaults;
 * `undefined` override values are dropped by JSON.stringify, which is how
 * the tests express a MISSING field.
 */
function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    contract: PASTE_CONTRACT,
    key: 'oma-erika',
    items: [{ name: 'Puzzle' }],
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
    const result = parsePastePayload('{'.repeat(200_000));
    expect(result).toEqual({ ok: false, error: 'invalid-json' });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('parsePastePayload — fatal paths (design §2.3 order)', () => {
  it('rejects oversized raw text BEFORE parsing (too-large)', () => {
    // Multi-byte chars make the byte cap bite below the char count.
    const huge = payload().padEnd(MAX_PASTE_BYTES + 10, 'ä');
    expect(parsePastePayload(huge)).toEqual({ ok: false, error: 'too-large' });
  });

  it('applies the byte cap before any JSON work (too-large wins over invalid-json)', () => {
    // A huge non-JSON paste must never reach the parser — the cap comes first.
    expect(parsePastePayload('x'.repeat(MAX_PASTE_BYTES + 1))).toEqual({
      ok: false,
      error: 'too-large',
    });
  });

  it('rejects text without a parseable block (invalid-json)', () => {
    expect(parsePastePayload('ganz ohne json')).toEqual({ ok: false, error: 'invalid-json' });
  });

  it('rejects non-object payloads (invalid-payload)', () => {
    expect(parsePastePayload('[]')).toEqual({ ok: false, error: 'invalid-payload' });
    expect(parsePastePayload('null')).toEqual({ ok: false, error: 'invalid-payload' });
    expect(parsePastePayload('"text"')).toEqual({ ok: false, error: 'invalid-payload' });
    expect(parsePastePayload('42')).toEqual({ ok: false, error: 'invalid-payload' });
  });

  it('rejects wrong or missing contract versions (invalid-payload)', () => {
    // Contract 4 is the ONLY accepted version — anything else means the
    // agent follows a stale guide.
    for (const contract of [1, 2, 3, 5, '4', null, undefined]) {
      expect(parsePastePayload(payload({ contract }))).toEqual({
        ok: false,
        error: 'invalid-payload',
      });
    }
  });

  it('rejects a contract-3 payload with family/feature before the forbidden scan', () => {
    // The contract check runs FIRST: a stale payload is stale, not
    // necessarily forbidden — the codes must not swap.
    const legacy = JSON.stringify({ contract: 3, family: 'mtg', feature: 'cards', key: 'k', items: [] });
    expect(parsePastePayload(legacy)).toEqual({ ok: false, error: 'invalid-payload' });
  });

  it('rejects the five forbidden fields with ONE code (N11)', () => {
    // family/feature are contract-3 relics; deck/given human-protected
    // (D60); meta privacy-protected (D75) — one code path for all five.
    for (const field of ['family', 'feature', 'deck', 'given', 'meta']) {
      expect(parsePastePayload(payload({ [field]: [] }))).toEqual({
        ok: false,
        error: 'forbidden-fields',
      });
      // Even a null/empty value counts as PRESENT — the field must not ride.
      expect(parsePastePayload(payload({ [field]: null }))).toEqual({
        ok: false,
        error: 'forbidden-fields',
      });
    }
  });

  it('checks forbidden fields before key hygiene (fatal-path order)', () => {
    expect(parsePastePayload(payload({ family: 'mtg', key: '' }))).toEqual({
      ok: false,
      error: 'forbidden-fields',
    });
  });

  it('rejects empty, non-string and prototype-chain keys (invalid-payload, W3/D51)', () => {
    for (const key of ['', '   ', undefined, 42, '__proto__', 'constructor', 'toString', 'prototype']) {
      expect(parsePastePayload(payload({ key }))).toEqual({
        ok: false,
        error: 'invalid-payload',
      });
    }
  });

  it('rejects forbidden key names even with trailing slashes', () => {
    // Slash-stripping runs BEFORE the key check — 'constructor///' must not
    // sneak a prototype-chain name past the deny list.
    expect(parsePastePayload(payload({ key: 'constructor///' }))).toEqual({
      ok: false,
      error: 'invalid-payload',
    });
  });

  it('strips surrounding whitespace and trailing slashes from the key', () => {
    const result = parsePastePayload(payload({ key: '  https://archidekt.com/decks/9///  ' }));
    expect(result.ok && result.plan.key).toBe('https://archidekt.com/decks/9');
  });

  it('rejects non-array items (invalid-payload)', () => {
    for (const items of [undefined, {}, 'Sol Ring', 42]) {
      expect(parsePastePayload(payload({ items }))).toEqual({
        ok: false,
        error: 'invalid-payload',
      });
    }
  });

  it('only returns parser-level codes — busy/storage-failed are service-level', () => {
    // 'busy' and 'storage-failed' are raised by the data service around the
    // parser; the pure parser can only produce these four codes.
    const parserCodes = new Set(['too-large', 'invalid-json', 'invalid-payload', 'forbidden-fields']);
    for (const text of ['ganz ohne json', '[]', payload({ contract: 3 }), payload({ key: '' }), payload({ family: 1 })]) {
      const result = parsePastePayload(text);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(parserCodes.has(result.error)).toBe(true);
    }
  });

  it('tolerates a leading BOM', () => {
    // Word/Excel copy artefact — stripped before the cap check and parse.
    expect(parsePastePayload('\uFEFF' + payload()).ok).toBe(true);
  });
});

describe('parsePastePayload — plan shape', () => {
  it('builds a generic plan from a minimal payload', () => {
    const result = parsePastePayload(payload());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.key).toBe('oma-erika');
    expect(result.plan.items).toEqual([{ name: 'Puzzle' }]);
    expect(result.plan.skipped).toBe(0);
    expect(result.plan.groupContext).toBeNull();
    // Registration templates the group-context container for the new key.
    expect(result.plan.registration).toEqual([{ section: 'groupContext', data: { 'oma-erika': '' } }]);
  });

  it('never registers a key for an empty items list (M1)', () => {
    const result = parsePastePayload(payload({ items: [] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items).toEqual([]);
    expect(result.plan.registration).toEqual([]);
  });

  it('does not register a key for an empty import even with a groupContext (M1)', () => {
    // An empty import would be invisible in the picker — no key, no matter
    // what the paste carries besides the items.
    const result = parsePastePayload(payload({ items: [], groupContext: 'Für Erika' }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.groupContext).toBe('Für Erika');
    expect(result.plan.registration).toEqual([]);
  });

  it('normalizes groupContext: trimmed when set, null when absent/empty/wrong type', () => {
    // null = "the paste did not set one" — the service then PRESERVES the
    // existing description (D75).
    const set = parsePastePayload(payload({ groupContext: '  Für Erika  ' }));
    expect(set.ok && set.plan.groupContext).toBe('Für Erika');
    for (const groupContext of [undefined, '', '   ', 42, {}, [1]]) {
      const result = parsePastePayload(payload({ groupContext }));
      expect(result.ok && result.plan.groupContext).toBeNull();
    }
  });

  it('exposes the documented caps (D76a/D86)', () => {
    expect(PASTE_CONTRACT).toBe(4);
    expect(MAX_PASTE_BYTES).toBe(1_000_000);
    expect(MAX_PASTE_ITEMS).toBe(500);
    expect(MAX_IMAGE_URL_BYTES).toBe(2048);
    expect(MAX_IMPORT_TAGS).toBe(5);
  });
});

describe('parsePastePayload — D86 item rules', () => {
  const parseItems = (items: unknown[]) => parsePastePayload(payload({ items }));

  it('requires an object with a non-empty string name', () => {
    for (const item of [{}, { description: 'nur text' }, { tags: ['x'] }, { name: '' }, { name: '   ' }, { name: 42 }, 42, null, 'string', ['x']]) {
      const result = parseItems([item]);
      expect(result.ok && result.plan.skipped).toBe(1);
      expect(result.ok && result.plan.items).toEqual([]);
    }
  });

  it('keeps the full whitelist and strips unknown fields', () => {
    const result = parseItems([
      {
        id: 'kerze',
        name: 'Kerze',
        description: 'Duftend',
        image: 'https://example.de/k.png',
        tags: ['wohnen', 'duft'],
        price: '12 €',
        // Even the forbidden family name on an ITEM is just an unknown field.
        icon: '🕯️',
        family: 'geschenke',
        junk: { deep: true },
      },
    ]);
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

  it('drops an unacceptable image URL but keeps the item', () => {
    for (const image of ['javascript:alert(1)', 'data:image/png;base64,AAA', 'file:///x', 'blob:x', 'ftp://x.de/x', '']) {
      const result = parseItems([{ name: 'x', image }]);
      expect(result.ok && result.plan.items).toEqual([{ name: 'x' }]);
    }
  });

  it('drops image URLs over the byte cap', () => {
    const huge = 'https://example.de/' + 'a'.repeat(MAX_IMAGE_URL_BYTES);
    const result = parseItems([{ name: 'x', image: huge }]);
    expect(result.ok && result.plan.items).toEqual([{ name: 'x' }]);
  });

  it('caps tags at MAX_IMPORT_TAGS and trims/filters empties', () => {
    const result = parseItems([{ name: 'x', tags: [' 1 ', '', '2', '3', '4', '5', '6', '7'] }]);
    expect(result.ok && result.plan.items[0]?.tags).toEqual(['1', '2', '3', '4', '5']);
  });

  it('dedups within the payload by id (first-wins), name as fallback', () => {
    const result = parseItems([
      { id: 'lego', name: 'LEGO Classic' },
      { id: 'lego', name: 'LEGO Anders' }, // same id → dropped
      { name: 'Puzzle' },
      { name: ' puzzle ' }, // normalized name dupe → dropped
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items).toEqual([{ name: 'LEGO Classic', id: 'lego' }, { name: 'Puzzle' }]);
    expect(result.plan.skipped).toBe(2);
  });

  it('truncates overflow beyond MAX_PASTE_ITEMS (counted as skipped)', () => {
    const items = Array.from({ length: MAX_PASTE_ITEMS + 20 }, (_, i) => ({ id: 'i' + i, name: 'Item ' + i }));
    const result = parseItems(items);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items).toHaveLength(MAX_PASTE_ITEMS);
    expect(result.plan.skipped).toBe(20);
  });
});

describe('normalizeImportItem (D86 whitelist)', () => {
  it('rejects non-objects and arrays', () => {
    for (const raw of [null, undefined, 42, 'name', ['name'], true]) {
      expect(normalizeImportItem(raw)).toBeNull();
    }
  });

  it('requires a trimmed non-empty string name', () => {
    for (const name of [undefined, '', '   ', 42, {}, null]) {
      expect(normalizeImportItem({ name })).toBeNull();
    }
    expect(normalizeImportItem({ name: ' Puzzle ' })).toEqual({ name: 'Puzzle' });
  });

  it('keeps the exhaustive whitelist, trims strings, drops everything else', () => {
    const item = normalizeImportItem({
      name: 'Kerze',
      id: ' kerze ',
      description: ' Duftend ',
      image: ' https://example.de/k.png ',
      tags: [' wohnen '],
      price: ' 12 € ',
      icon: '🕯️',
      family: 'geschenke',
      junk: { deep: true },
    });
    expect(item).toEqual({
      name: 'Kerze',
      id: 'kerze',
      description: 'Duftend',
      image: 'https://example.de/k.png',
      tags: ['wohnen'],
      price: '12 €',
    });
  });

  it('drops empty optional fields instead of storing them', () => {
    expect(
      normalizeImportItem({ name: 'x', id: '', description: '', price: '', tags: [], image: '' }),
    ).toEqual({ name: 'x' });
  });

  it('drops wrong-typed optional fields but keeps the item', () => {
    expect(normalizeImportItem({ name: 'x', id: 42, description: {}, price: [], image: 7 })).toEqual({
      name: 'x',
    });
  });

  it('ignores non-array tags', () => {
    expect(normalizeImportItem({ name: 'x', tags: 'nope' })).toEqual({ name: 'x' });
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

describe('importDedupKey (D86 identity)', () => {
  it('uses the id with trim-and-lowercase when present', () => {
    expect(importDedupKey({ id: ' Lego-1 ', name: 'LEGO' })).toBe('lego-1');
  });

  it('falls back to the name, normalized', () => {
    expect(importDedupKey({ name: ' Puzzle ' })).toBe('puzzle');
  });

  it('keeps distinct ids distinct even with the same display name', () => {
    expect(importDedupKey({ id: 'a', name: 'Kerze' })).not.toBe(importDedupKey({ id: 'b', name: 'Kerze' }));
  });
});

describe('mergeImportedItems (D46 append-only)', () => {
  it('appends new items and keeps the existing order', () => {
    const existing = [{ name: 'A' }, { name: 'B' }] satisfies SwipeItem[];
    const incoming = [{ name: 'C' }, { name: 'A' }]; // A collides
    const { merged, skipped } = mergeImportedItems(existing, incoming, importDedupKey);
    expect(merged).toEqual([{ name: 'A' }, { name: 'B' }, { name: 'C' }]);
    expect(skipped).toBe(1);
  });

  it('does not mutate the existing list', () => {
    const existing = [{ name: 'A' }];
    mergeImportedItems(existing, [{ name: 'B' }], importDedupKey);
    expect(existing).toEqual([{ name: 'A' }]);
  });

  it('dedups by id with name fallback (importDedupKey)', () => {
    const existing = [{ name: 'Puzzle', id: 'p1' }];
    const incoming = [{ name: 'Puzzle!', id: 'p1' }, { name: 'Neu' }];
    const { merged, skipped } = mergeImportedItems(existing, incoming, importDedupKey);
    expect(merged).toHaveLength(2);
    expect(skipped).toBe(1);
  });

  it('dedups within the incoming list too (first-wins)', () => {
    const { merged, skipped } = mergeImportedItems([], [{ name: 'A' }, { name: ' a ' }], importDedupKey);
    expect(merged).toEqual([{ name: 'A' }]);
    expect(skipped).toBe(1);
  });

  it('counts items whose dedup key is empty as skipped', () => {
    // A degenerate key function (an item without identity) — the merge must
    // neither drop existing items nor append keyless ones.
    const { merged, skipped } = mergeImportedItems([{ name: 'A' }], [{ name: 'B' }], () => '');
    expect(merged).toEqual([{ name: 'A' }]);
    expect(skipped).toBe(1);
  });

  it('handles empty inputs', () => {
    expect(mergeImportedItems([], [], importDedupKey)).toEqual({ merged: [], skipped: 0 });
    expect(mergeImportedItems([{ name: 'A' }], [], importDedupKey)).toEqual({
      merged: [{ name: 'A' }],
      skipped: 0,
    });
  });
});
