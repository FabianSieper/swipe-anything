/**
 * brief.ts + brief-lists.ts — agent brief unit tests (R2b; R7 contract 4).
 *
 * No IndexedDB, no signals: the contract-4 document shape (no family/
 * feature fields, no deck/given basis — the agent tracks exclusions
 * itself), the four list formulas (unswiped/swiped/liked/disliked),
 * identity dedup, the F8 identity-less edges and the contract-4 item
 * projection through the import normalizer. The service wiring (context
 * read, clipboard, toasts) lives in data.service.test.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  buildBrief,
  serializeBrief,
  type BriefDocument,
  type BriefInput,
} from '../../src/app/data/brief';
import { computeBriefLists } from '../../src/app/data/brief-lists';
import { AGENT_INSTRUCTIONS } from '../../src/app/data/agent-instructions';
import { PASTE_CONTRACT } from '../../src/app/data/paste-import';
import type { SwipeItem } from '../../src/app/core/model/item';

/**
 * The contract-4 field order — self-identifying fields first, the guide,
 * then the four swipe lists (the brief is read by humans and agents).
 */
const BRIEF_KEYS = [
  'contract',
  'key',
  'groupContext',
  'instructions',
  'unswiped',
  'swiped',
  'liked',
  'disliked',
];

function brief(overrides: Partial<BriefInput> = {}): BriefDocument {
  return buildBrief({
    key: 'oma-erika',
    groupContext: null,
    current: [{ name: 'Wolldecke' }],
    suggested: [],
    liked: [],
    ...overrides,
  });
}

describe('buildBrief — contract-4 document shape', () => {
  it('is a self-identifying contract-4 document with the full guide', () => {
    const doc = brief({ groupContext: 'Commander nights' });
    expect(doc.contract).toBe(PASTE_CONTRACT);
    expect(doc.contract).toBe(4);
    expect(doc.key).toBe('oma-erika');
    expect(doc.groupContext).toBe('Commander nights');
    // The instructions are the SSOT guide itself — nothing truncated.
    expect(doc.instructions).toBe(AGENT_INSTRUCTIONS);
    expect(doc.instructions).toContain('contract 4');
  });

  it('carries exactly the contract-4 keys — no family/feature, no deck/given, no meta', () => {
    const doc = brief();
    expect(Object.keys(doc)).toEqual(BRIEF_KEYS);
    // D60: the family fields and the dedup basis are gone — the agent
    // tracks exclusions itself from the four lists.
    expect('family' in doc).toBe(false);
    expect('feature' in doc).toBe(false);
    expect('deck' in doc).toBe(false);
    expect('given' in doc).toBe(false);
    // D59 privacy: nothing structured rides along beyond the group note.
    expect('meta' in doc).toBe(false);
    expect('budget' in doc).toBe(false);
  });

  it('keeps groupContext exactly as handed in (null when unset)', () => {
    expect(brief().groupContext).toBeNull();
    expect(brief({ groupContext: '  ' }).groupContext).toBe('  ');
  });

  it('carries the computed lists for the same live signals', () => {
    const doc = brief({
      current: [{ name: 'Puzzle' }],
      suggested: [{ name: 'Candle' }, { name: 'Flowers' }],
      liked: [{ name: 'Flowers' }],
    });
    expect(doc.unswiped).toEqual([{ name: 'Puzzle' }]);
    expect(doc.swiped).toEqual([{ name: 'Candle' }, { name: 'Flowers' }]);
    expect(doc.liked).toEqual([{ name: 'Flowers' }]);
    expect(doc.disliked).toEqual([{ name: 'Candle' }]);
  });

  it('serializes with a 2-space indent and round-trips', () => {
    const doc = brief();
    const text = serializeBrief(doc);
    expect(text).toContain('\n  "contract": 4');
    expect(JSON.parse(text)).toEqual(doc);
  });
});

describe('computeBriefLists — formulas', () => {
  it('computes the four lists from the live signals', () => {
    // The common shape: three current items, two swiped (one liked).
    const lists = computeBriefLists({
      current: [{ name: 'Lightning Bolt' }, { name: 'Birds of Paradise' }, { name: 'Counterspell' }],
      suggested: [{ name: 'Birds of Paradise' }, { name: 'Counterspell' }],
      liked: [{ name: 'Counterspell' }],
    });
    expect(lists.unswiped).toEqual([{ name: 'Lightning Bolt' }]);
    expect(lists.swiped).toEqual([{ name: 'Birds of Paradise' }, { name: 'Counterspell' }]);
    expect(lists.liked).toEqual([{ name: 'Counterspell' }]);
    expect(lists.disliked).toEqual([{ name: 'Birds of Paradise' }]);
  });

  it('suggested is the FULL block-list — the union collapses the liked overlap', () => {
    // Liked items stay inside `suggested` (D86 bookkeeping), so the
    // suggested∪liked union must dedup them back to one entry each.
    const lists = computeBriefLists({
      current: [{ name: 'Puzzle' }],
      suggested: [{ name: 'Candle' }, { name: 'Flowers' }],
      liked: [{ name: 'Flowers' }],
    });
    expect(lists.unswiped).toEqual([{ name: 'Puzzle' }]);
    expect(lists.swiped).toEqual([{ name: 'Candle' }, { name: 'Flowers' }]);
    expect(lists.disliked).toEqual([{ name: 'Candle' }]);
    expect(lists.liked).toEqual([{ name: 'Flowers' }]);
  });

  it('dedups by identity — same-name items with distinct ids stay distinct', () => {
    const lists = computeBriefLists({
      current: [],
      suggested: [
        { name: 'Deko', id: 'deko-1' },
        { name: 'Deko', id: 'deko-2' },
      ],
      liked: [{ name: 'Deko', id: 'deko-1' }],
    });
    expect(lists.swiped).toHaveLength(2);
    expect(lists.disliked).toEqual([{ name: 'Deko', id: 'deko-2' }]);
  });

  it('first wins: an identity already in suggested is not added twice from liked', () => {
    const lists = computeBriefLists({
      current: [],
      suggested: [{ name: 'A' }, { name: 'B' }],
      liked: [{ name: 'B' }, { name: 'C' }],
    });
    expect(lists.swiped).toEqual([{ name: 'A' }, { name: 'B' }, { name: 'C' }]);
    expect(lists.disliked).toEqual([{ name: 'A' }]);
  });

  it('identity is trim-and-lowercase — a casing variant of a liked item stays out of disliked', () => {
    const lists = computeBriefLists({
      current: [],
      suggested: [{ name: 'Kerze' }],
      liked: [{ name: 'KERZE' }],
    });
    expect(lists.swiped).toEqual([{ name: 'Kerze' }]);
    expect(lists.disliked).toEqual([]);
    // liked stays RAW — the casing the user/app recorded survives.
    expect(lists.liked).toEqual([{ name: 'KERZE' }]);
  });

  it('unswiped subtracts BOTH suggested and liked (hand-edited overlap stays honest)', () => {
    const lists = computeBriefLists({
      current: [{ name: 'A' }, { name: 'B' }],
      suggested: [{ name: 'A' }],
      liked: [{ name: 'B' }], // not in suggested — inconsistent, but excluded anyway
    });
    expect(lists.unswiped).toEqual([]);
  });

  it('empty inputs give empty lists', () => {
    const lists = computeBriefLists({ current: [], suggested: [], liked: [] });
    expect(lists).toEqual({ unswiped: [], swiped: [], liked: [], disliked: [] });
  });
});

describe('computeBriefLists — F8 identity-less edges', () => {
  it('identity-less items drop from unswiped/swiped/disliked; liked stays raw', () => {
    // Identity-less items are hand-edited data — the type wants a name,
    // the formulas must not crash on the missing identity (F8).
    const nameless = (description: string) => ({ description }) as unknown as SwipeItem;
    const lists = computeBriefLists({
      current: [nameless('ohne Identität'), { name: 'Gut' }],
      suggested: [nameless('auch ohne')],
      liked: [nameless('roh geliked')],
    });
    // buildPool drops identity-less candidates; the union skips them.
    expect(lists.unswiped).toEqual([{ name: 'Gut' }]);
    expect(lists.swiped).toEqual([]);
    expect(lists.disliked).toEqual([]);
    // liked survives in the raw fallback projection: name '' plus the
    // whitelisted fields normalized like an import.
    expect(lists.liked).toEqual([{ name: '', description: 'roh geliked' }]);
  });

  it('a whitespace-only name degrades to the same raw empty projection', () => {
    const lists = computeBriefLists({
      current: [{ name: '  ' }, { name: 'Bolt' }],
      suggested: [{ name: '  ' }],
      liked: [{ name: '  ' }],
    });
    expect(lists.unswiped).toEqual([{ name: 'Bolt' }]);
    expect(lists.swiped).toEqual([]);
    expect(lists.disliked).toEqual([]);
    expect(lists.liked).toEqual([{ name: '' }]);
  });

  it('the raw fallback keeps only whitelisted, normalized fields', () => {
    // The fallback projects exactly like the import: trimmed strings,
    // tag cap, http(s)-only image — and nothing else (no id, no extras).
    const nameless = {
      id: 'ignored-without-name',
      description: ' lang ',
      image: ' https://example.com/b.png ',
      tags: [' a ', '', 'b', 'c', 'd', 'e', 'f'],
      price: ' 5 ',
      icon: 'x',
      budget: 10,
    } as unknown as SwipeItem;
    const lists = computeBriefLists({ current: [], suggested: [], liked: [nameless] });
    expect(lists.liked).toEqual([
      {
        name: '',
        description: 'lang',
        image: 'https://example.com/b.png',
        // Six non-empty tags → capped at MAX_IMPORT_TAGS (5).
        tags: ['a', 'b', 'c', 'd', 'e'],
        price: '5',
      },
    ]);
  });
});

describe('computeBriefLists — contract-4 projection through the import normalizer', () => {
  it('projects items onto the D86 whitelist — trims, caps tags, drops unknown fields', () => {
    const lists = computeBriefLists({
      current: [
        {
          name: ' Wolldecke ',
          icon: '🧶',
          description: ' warm ',
          tags: [' warm ', '', 'handgemacht'],
          price: '40 €',
          budget: 50,
          unknown: 'x',
        } as unknown as SwipeItem,
      ],
      suggested: [],
      liked: [],
    });
    expect(lists.unswiped).toEqual([
      { name: 'Wolldecke', description: 'warm', tags: ['warm', 'handgemacht'], price: '40 €' },
    ]);
  });

  it('normalizes through the import rules — tag cap, image scheme, id kept', () => {
    // The projection runs THROUGH the import normalizer (D86): the brief
    // honors exactly the rules agent.md teaches.
    const lists = computeBriefLists({
      current: [
        // Six tags → capped at MAX_IMPORT_TAGS.
        { name: 'Decke', tags: ['a', 'b', 'c', 'd', 'e', 'f'] },
        // javascript: image → the field drops, the item stays.
        { name: 'Kerze', image: 'javascript:alert(1)' },
        // The id survives the whitelist — it is the dedup key.
        { id: 'buch-2', name: 'Buch' },
      ],
      suggested: [],
      liked: [],
    });
    expect(lists.unswiped).toEqual([
      { name: 'Decke', tags: ['a', 'b', 'c', 'd', 'e'] },
      { name: 'Kerze' },
      { name: 'Buch', id: 'buch-2' },
    ]);
  });

  it('a hand-edited object in current leaves in contract-4 shape — unknown fields stripped', () => {
    const lists = computeBriefLists({
      current: [{ name: 'Counterspell', icon: 'x', power: '1U' } as unknown as SwipeItem],
      suggested: [],
      liked: [],
    });
    expect(lists.unswiped).toEqual([{ name: 'Counterspell' }]);
  });
});