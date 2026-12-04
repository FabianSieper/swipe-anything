import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DataService } from '../../src/app/data/data.service';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';

/**
 * Minimal fetch mock: routes a request URL to a JSON fixture. Only the GET
 * JSON endpoints used by load() are routed; adapter saves are spied on
 * separately so no POSTs reach the mock.
 */
function mockFetch(routes: Record<string, any>): void {
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    for (const key of Object.keys(routes)) {
      if (url === key || url.startsWith(key)) {
        const body = routes[key];
        return { ok: true, status: 200, json: async () => body };
      }
    }
    return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
  }) as any;
}

const DECK = 'https://archidekt.com/decks/1';

const MTG_ROUTES = {
  '/mtg/suggestions.json': {
    version: 1,
    current: { [DECK]: ['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise'] },
    deck: { [DECK]: ['Sol Ring', 'Mountain'] },
    meta: { [DECK]: { name: 'Test Deck', commander: 'Atraxa', colors: ['G', 'W'] } },
  },
  '/mtg/suggested.json': { version: 1, suggested: { [DECK]: ['Counterspell'] } },
  '/mtg/liked.json': { version: 1, liked: { [DECK]: [] } },
};

const GESCHENKE_ROUTES = {
  '/geschenke/suggestions.json': {
    version: 1,
    current: { oma: [{ name: 'Puzzle', description: '1000 pieces' }] },
    given: { oma: [{ name: 'Book' }] },
    meta: { oma: { name: 'Oma Erika', occasion: 'Geburtstag', budget: 50 } },
  },
  '/geschenke/suggested.json': { version: 1, suggested: { oma: [{ name: 'Candle' }] } },
  '/geschenke/liked.json': { version: 1, liked: { oma: [{ name: 'Flowers' }] } },
};

describe('DataService — MTG', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch(MTG_ROUTES);
    vi.spyOn(mtgAdapter, 'saveCurrentCards').mockResolvedValue({ ok: true });
    vi.spyOn(mtgAdapter, 'saveSuggested').mockResolvedValue({ ok: true });
    vi.spyOn(mtgAdapter, 'saveLiked').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads decks, maps and derives the session (excluding deck + suggested)', async () => {
    const service = new DataService();
    await service.load();

    expect(service.getMode()).toBe('mtg');
    expect(service.state().archLink).toBe(DECK);
    expect(service.state().decks).toEqual([DECK]);
    expect(service.currentCards()).toEqual(['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise']);
    expect(service.suggested()).toEqual(['Counterspell']);
    expect(service.liked()).toEqual([]);
    // Sol Ring (deck) + Counterspell (suggested) are excluded from the pool.
    expect(service.total()).toBe(2);
    expect(service.currentCardName()).toBe('Lightning Bolt');
    expect(service.error()).toBeNull();
  });

  it('decide("like") advances the session and updates liked/suggested/currentCards', async () => {
    const service = new DataService();
    await service.load();

    service.decide('like');

    expect(service.currentCardName()).toBe('Birds of Paradise');
    expect(service.liked()).toEqual(['Lightning Bolt']);
    expect(service.suggested()).toEqual(['Counterspell', 'Lightning Bolt']);
    expect(service.currentCards()).toEqual(['Sol Ring', 'Counterspell', 'Birds of Paradise']);
    expect(service.state().undoStack).toEqual([{ name: 'Lightning Bolt', index: 2 }]);
    expect(mtgAdapter.saveLiked).toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(service.animating()).toBe(false);
  });

  it('undo() restores the card to its original position', async () => {
    const service = new DataService();
    await service.load();

    service.decide('like');
    vi.advanceTimersByTime(400);
    service.undo();

    expect(service.currentCardName()).toBe('Lightning Bolt');
    expect(service.currentCards()).toEqual(['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise']);
    expect(service.suggested()).toEqual(['Counterspell']);
    expect(service.liked()).toEqual([]);
    expect(service.state().undoStack).toEqual([]);
  });

  it('exposes picker items with label/meta/initials', async () => {
    const service = new DataService();
    await service.load();

    const items = service.pickerItems();
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('Test Deck');
    expect(items[0].initials).toBe('TD');
    expect(items[0].active).toBe(true);
    expect(service.pickerChip()?.label).toBe('Test Deck');
  });

  it('surfaces a load error through the error signal', async () => {
    mockFetch({}); // everything 404s
    const service = new DataService();
    await service.load();

    expect(service.error()).not.toBeNull();
    expect(service.error()!.title).toBe('App unreachable');
    expect(service.loading()).toBe(false);
  });
});

describe('DataService — Geschenke', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch(GESCHENKE_ROUTES);
    vi.spyOn(geschenkeAdapter, 'saveCurrentCards').mockResolvedValue({ ok: true });
    vi.spyOn(geschenkeAdapter, 'saveSuggested').mockResolvedValue({ ok: true });
    vi.spyOn(geschenkeAdapter, 'saveLiked').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads people and merges suggested (not-liked + liked, deduped)', async () => {
    const service = new DataService();
    await service.setMode('geschenke');

    expect(service.getMode()).toBe('geschenke');
    expect(service.state().personKey).toBe('oma');
    expect(service.state().people).toEqual(['oma']);
    expect(service.currentCards()).toEqual([{ name: 'Puzzle', description: '1000 pieces' }]);
    expect(service.state().givenCards).toEqual([{ name: 'Book' }]);
    expect(service.liked()).toEqual([{ name: 'Flowers' }]);
    // merged: Candle (not-liked) + Flowers (liked)
    expect(service.suggested()).toEqual([{ name: 'Candle' }, { name: 'Flowers' }]);
    // Puzzle survives the pool (Book/Candle/Flowers excluded)
    expect(service.total()).toBe(1);
    expect(service.currentCardName()).toBe('Puzzle');
  });

  it('uses German strings', async () => {
    const service = new DataService();
    await service.setMode('geschenke');
    expect(service.strings().badgeLike).toBe('Gefällt');
    expect(service.strings().emptySummary).not.toBeNull();
  });
});
