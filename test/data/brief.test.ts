/**
 * brief.ts + brief-lists.ts — Agenten-Brief unit tests (R2b-1, design §3).
 *
 * No IndexedDB, no signals: the document shape (schema §3.1), the list
 * formulas (§3.5 — unswiped/swiped/liked/disliked), the dedup basis, the
 * F8 identity-less edge and the contract-3 item projection. The service
 * wiring (context read, clipboard, toasts) lives in data.service.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { buildBrief, serializeBrief, type BriefDocument, type BriefInput } from '../../src/app/data/brief';
import { computeBriefLists } from '../../src/app/data/brief-lists';
import { AGENT_INSTRUCTIONS } from '../../src/app/data/agent-instructions';
import { PASTE_CONTRACT } from '../../src/app/data/paste-import';
import type { SwipeItem } from '../../src/app/core/model/item';

/** The design's field order (§3.1) — the brief is read by humans and agents. */
const MTG_KEYS = [
  'contract',
  'family',
  'feature',
  'key',
  'groupContext',
  'instructions',
  'unswiped',
  'swiped',
  'liked',
  'disliked',
  'deck',
];
const GESCHENKE_KEYS = MTG_KEYS.map((k) => (k === 'deck' ? 'given' : k));

function mtgBrief(overrides: Partial<BriefInput> = {}): BriefDocument {
  return buildBrief({
    family: 'mtg',
    feature: 'cards',
    key: 'https://archidekt.com/decks/1',
    groupContext: null,
    current: ['Lightning Bolt'],
    suggested: [],
    liked: [],
    basis: ['Sol Ring'],
    ...overrides,
  });
}

describe('buildBrief — document shape (§3.1)', () => {
  it('is a self-identifying contract-3 document with the full guide', () => {
    const brief = mtgBrief({ groupContext: 'Commander nights' });
    expect(brief.contract).toBe(PASTE_CONTRACT);
    expect(brief.contract).toBe(3);
    expect(brief.family).toBe('mtg');
    expect(brief.feature).toBe('cards');
    expect(brief.key).toBe('https://archidekt.com/decks/1');
    expect(brief.groupContext).toBe('Commander nights');
    // The instructions are the SSOT guide itself — nothing truncated.
    expect(brief.instructions).toBe(AGENT_INSTRUCTIONS);
    expect(brief.instructions).toContain('contract 3');
  });

  it('follows the schema field order and carries deck (never given, never meta)', () => {
    const brief = mtgBrief();
    expect(Object.keys(brief)).toEqual(MTG_KEYS);
    expect(brief.deck).toEqual(['Sol Ring']);
    expect('given' in brief).toBe(false);
    // D59 privacy: no structured meta anywhere in the document.
    expect('meta' in brief).toBe(false);
    expect('budget' in brief).toBe(false);
  });

  it('geschenke: feature null, given basis, no deck', () => {
    const brief = buildBrief({
      family: 'geschenke',
      feature: null,
      key: 'oma-erika',
      groupContext: 'Geburtstag, mag Warmes',
      current: [{ name: 'Wolldecke' }],
      suggested: [],
      liked: [],
      basis: [{ name: 'Book' }],
    });
    expect(Object.keys(brief)).toEqual(GESCHENKE_KEYS);
    expect(brief.feature).toBeNull();
    expect(brief.given).toEqual([{ name: 'Book' }]);
    expect('deck' in brief).toBe(false);
    expect(brief.groupContext).toBe('Geburtstag, mag Warmes');
  });

  it('keeps groupContext exactly as handed in (null when unset)', () => {
    expect(mtgBrief().groupContext).toBeNull();
    expect(mtgBrief({ groupContext: '  ' }).groupContext).toBe('  ');
  });

  it('serializes with a 2-space indent and round-trips', () => {
    const brief = mtgBrief();
    const text = serializeBrief(brief);
    expect(text).toContain('\n  "contract": 3');
    expect(JSON.parse(text)).toEqual(brief);
  });
});

describe('computeBriefLists — formulas (§3.5)', () => {
  it('computes the four lists from the live signals (swipe-2 shape)', () => {
    // The K1 shape: three current cards, two swiped (one liked, one not).
    const lists = computeBriefLists({
      family: 'mtg',
      current: ['Lightning Bolt', 'Birds of Paradise', 'Counterspell'],
      suggested: ['Birds of Paradise', 'Counterspell'],
      liked: ['Counterspell'],
      basis: ['Sol Ring'],
    });
    expect(lists.unswiped).toEqual(['Lightning Bolt']);
    expect(lists.swiped).toEqual(['Birds of Paradise', 'Counterspell']);
    expect(lists.liked).toEqual(['Counterspell']);
    expect(lists.disliked).toEqual(['Birds of Paradise']);
    expect(lists.basis).toEqual(['Sol Ring']);
  });

  it('excludes the basis (deck/given) from unswiped but carries it in full', () => {
    const lists = computeBriefLists({
      family: 'mtg',
      current: ['Sol Ring', 'Mountain', 'Lightning Bolt'],
      suggested: [],
      liked: [],
      basis: ['Sol Ring', 'Mountain'],
    });
    expect(lists.unswiped).toEqual(['Lightning Bolt']);
    // The basis is the dedup reference — an unfiltered copy.
    expect(lists.basis).toEqual(['Sol Ring', 'Mountain']);
  });

  it('geschenke: the merged live suggested view dedups into swiped', () => {
    // Live geschenke `suggested` = not-liked + liked (the merged view), so
    // the union formula must collapse the overlap to one entry.
    const lists = computeBriefLists({
      family: 'geschenke',
      current: [{ name: 'Puzzle' }],
      suggested: [{ name: 'Candle' }, { name: 'Flowers' }],
      liked: [{ name: 'Flowers' }],
      basis: [{ name: 'Book' }],
    });
    expect(lists.unswiped).toEqual([{ name: 'Puzzle' }]);
    expect(lists.swiped).toEqual([{ name: 'Candle' }, { name: 'Flowers' }]);
    expect(lists.disliked).toEqual([{ name: 'Candle' }]);
    expect(lists.basis).toEqual([{ name: 'Book' }]);
  });

  it('dedups by item identity — same-name gifts with distinct ids stay distinct', () => {
    const lists = computeBriefLists({
      family: 'geschenke',
      current: [],
      suggested: [
        { name: 'Deko', id: 'deko-1' },
        { name: 'Deko', id: 'deko-2' },
      ],
      liked: [{ name: 'Deko', id: 'deko-1' }],
      basis: [],
    });
    expect(lists.swiped).toHaveLength(2);
    expect(lists.disliked).toEqual([{ name: 'Deko', id: 'deko-2' }]);
  });

  it('F8 edge: identity-less items drop from unswiped/swiped/disliked, liked stays raw', () => {
    // Identity-less gifts are hand-edited data — the type wants a name, the
    // formulas must not crash on the missing identity (F8).
    const nameless = (description: string) => ({ description }) as unknown as SwipeItem;
    const lists = computeBriefLists({
      family: 'geschenke',
      current: [nameless('ohne Identität'), 'Gut'],
      suggested: [nameless('auch ohne')],
      liked: [nameless('roh geliked')],
      basis: [{ name: 'Basis' }],
    });
    expect(lists.unswiped).toEqual([{ name: 'Gut' }]);
    expect(lists.swiped).toEqual([]);
    expect(lists.liked).toEqual([{ description: 'roh geliked' }]);
    expect(lists.disliked).toEqual([]);
    expect(lists.basis).toEqual([{ name: 'Basis' }]);
  });

  it('projects gift items onto the D74 whitelist — no icon, no unknown fields', () => {
    const lists = computeBriefLists({
      family: 'geschenke',
      current: [
        {
          name: ' Wolldecke ',
          icon: '🧶',
          description: ' warm ',
          tags: [' warm ', '', 'handgemacht'],
          price: '40 €',
          budget: 50,
          unknown: 'x',
        },
      ],
      suggested: [],
      liked: [],
      basis: [],
    });
    expect(lists.unswiped).toEqual([
      { name: 'Wolldecke', description: 'warm', tags: ['warm', 'handgemacht'], price: '40 €' },
    ]);
  });

  it('normalizes gifts through the import rules — tags cap, image scheme, name fallback', () => {
    // The projection runs through the import normalizer (D79a): the brief
    // honors exactly the rules agent.md teaches.
    const lists = computeBriefLists({
      family: 'geschenke',
      current: [
        // Six tags → capped at five (MAX_IMPORT_TAGS).
        { name: 'Decke', tags: ['a', 'b', 'c', 'd', 'e', 'f'] },
        // javascript: image → field drops, the item stays.
        { name: 'Kerze', image: 'javascript:alert(1)' },
        // id-only gift → the name falls back to the id. (The literal has
        // no name — the app type wants one; the import accepts it.)
        { id: 'buch-2' } as unknown as SwipeItem,
      ],
      suggested: [],
      liked: [],
      basis: [],
    });
    expect(lists.unswiped).toEqual([
      { name: 'Decke', tags: ['a', 'b', 'c', 'd', 'e'] },
      { name: 'Kerze' },
      { name: 'buch-2', id: 'buch-2' },
    ]);
  });

  it('trims gift strings and keeps a whitespace-only MTG string raw in liked', () => {
    const gifts = computeBriefLists({
      family: 'geschenke',
      current: [' Puzzle '],
      suggested: [],
      liked: [],
      basis: [],
    });
    expect(gifts.unswiped).toEqual([{ name: 'Puzzle' }]);

    // F8 on the string side: '  ' has no identity — it drops from
    // unswiped/swiped/disliked and survives (empty) in the raw liked list.
    const cards = computeBriefLists({
      family: 'mtg',
      current: ['  ', 'Bolt'],
      suggested: ['  '],
      liked: ['  '],
      basis: [],
    });
    expect(cards.unswiped).toEqual(['Bolt']);
    expect(cards.swiped).toEqual([]);
    expect(cards.liked).toEqual(['']);
    expect(cards.disliked).toEqual([]);
  });

  it('MTG items leave as plain strings — a hand-edited object degrades to its name', () => {
    const lists = computeBriefLists({
      family: 'mtg',
      current: ['Sol Ring', { name: 'Counterspell', icon: 'x' } as unknown as SwipeItem],
      suggested: [],
      liked: [],
      basis: [],
    });
    expect(lists.unswiped).toEqual(['Sol Ring', 'Counterspell']);
  });
});
