import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { DataService } from '../../src/app/data/data.service';
import { UiService } from '../../src/app/ui/ui.service';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';
import { setStoredMtgDeck, setStoredGeschenkePerson } from '../../src/app/data/storage';

/**
 * Builds a DataService inside an injection context (it injects UiService).
 * UiService has no dependencies, so a plain instance is enough — no JIT
 * compilation needed for the test injector.
 */
function createService(): DataService {
  const injector = Injector.create({
    providers: [{ provide: UiService, useValue: new UiService() }],
  });
  return runInInjectionContext(injector, () => new DataService());
}

/** One recorded fetch (GET or POST). */
interface RecordedRequest {
  method: string;
  url: string;
  body: unknown;
}

/**
 * Minimal fetch mock: routes a request URL to a JSON fixture and records
 * every request (method + url + parsed body).
 */
function mockFetch(routes: Record<string, any>): RecordedRequest[] {
  const requests: RecordedRequest[] = [];
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input);
    const method = (init && init.method) || 'GET';
    requests.push({
      method,
      url,
      body: init && init.body != null ? JSON.parse(String(init.body)) : null,
    });
    for (const key of Object.keys(routes)) {
      if (url === key || url.startsWith(key)) {
        const body = routes[key];
        return { ok: true, status: 200, json: async () => body };
      }
    }
    return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
  }) as unknown as typeof fetch;
  return requests;
}

/**
 * Flushes pending promise continuations. Fake timers do not touch the real
 * microtask queue, so promise chains (e.g. the serialized persist queue)
 * need explicit draining.
 */
async function flushPromises(): Promise<void> {
  for (let i = 0; i < 25; i += 1) await Promise.resolve();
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
  // The POST endpoints (no .json) — the real serve.mjs routes them; the
  // persist chain aborts on a non-ok response, so they must resolve.
  '/mtg/suggestions': { ok: true },
  '/mtg/suggested': { ok: true },
  '/mtg/liked': { ok: true },
};

/**
 * Commander files mirror production: their `deck` sections stay empty — the
 * deck list always comes from the shared suggestions.json (the 4th fetch).
 */
const COMMANDER_ROUTES = {
  ...MTG_ROUTES,
  '/mtg/commander-suggestions.json': {
    version: 1,
    current: { [DECK]: ['Atraxa', 'Urza'] },
    deck: {},
    meta: {},
  },
  '/mtg/commander-suggested.json': { version: 1, suggested: { [DECK]: [] } },
  '/mtg/commander-liked.json': { version: 1, liked: { [DECK]: [] } },
  // Bare POST endpoints (must come AFTER the .json GET keys so the GETs keep
  // matching the file routes, not the POST stubs).
  '/mtg/commander-suggestions': { ok: true },
  '/mtg/commander-suggested': { ok: true },
  '/mtg/commander-liked': { ok: true },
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
    const service = createService();
    await service.load();

    expect(service.category()).toBe('mtg-cards');
    expect(service.family()).toBe('mtg');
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

  it('fetches the shared deck list only once in the cards feature', async () => {
    const requests = mockFetch(MTG_ROUTES);
    const service = createService();
    await service.load();

    const shared = requests.filter((r) => r.url === '/mtg/suggestions.json');
    expect(shared).toHaveLength(1);
  });

  it('decide("like") advances the session and updates liked/suggested/currentCards', async () => {
    const service = createService();
    await service.load();

    service.decide('like');

    expect(service.currentCardName()).toBe('Birds of Paradise');
    expect(service.liked()).toEqual(['Lightning Bolt']);
    expect(service.suggested()).toEqual(['Counterspell', 'Lightning Bolt']);
    expect(service.currentCards()).toEqual(['Sol Ring', 'Counterspell', 'Birds of Paradise']);
    expect(service.state().undoStack).toEqual([{ name: 'Lightning Bolt', index: 2 }]);
    // Persist is serialized (the flush runs on the promise queue), so the
    // save calls land only after the microtasks drain.
    await flushPromises();
    expect(mtgAdapter.saveLiked).toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(service.animating()).toBe(false);
  });

  it('decide removes the exact swiped entry — duplicate names keep their copies', async () => {
    mockFetch({
      ...MTG_ROUTES,
      '/mtg/suggestions.json': {
        version: 1,
        current: { [DECK]: ['Lightning Bolt', 'Birds of Paradise', 'Lightning Bolt'] },
        deck: { [DECK]: [] },
        meta: {},
      },
    });
    const service = createService();
    await service.load();

    service.decide('like'); // swipes the FIRST Lightning Bolt (index 0)

    // Name-based removal would have wiped BOTH copies (review-5 T-1).
    expect(service.currentCards()).toEqual(['Birds of Paradise', 'Lightning Bolt']);
    expect(service.state().undoStack).toEqual([{ name: 'Lightning Bolt', index: 0 }]);

    vi.advanceTimersByTime(400); // fly-off done — undo is gated while animating
    service.undo();
    expect(service.currentCards()).toEqual([
      'Lightning Bolt',
      'Birds of Paradise',
      'Lightning Bolt',
    ]);
  });

  it('persists every decision via POST with the mode bodies', async () => {
    // Drop the beforeEach adapter spies — the real postJSON path must run
    // against the fetch mock so the wire bodies are pinned.
    vi.restoreAllMocks();
    const requests = mockFetch(MTG_ROUTES);
    const service = createService();
    await service.load();
    requests.length = 0; // ignore the load GETs

    service.decide('like');
    await flushPromises(); // drain the serialized persist chain

    const posts = requests.filter((r) => r.method === 'POST');
    expect(posts).toEqual(
      expect.arrayContaining([
        {
          method: 'POST',
          url: '/mtg/suggestions',
          body: { archLink: DECK, cards: ['Sol Ring', 'Counterspell', 'Birds of Paradise'] },
        },
        {
          method: 'POST',
          url: '/mtg/suggested',
          body: { archLink: DECK, suggested: ['Counterspell', 'Lightning Bolt'] },
        },
        {
          method: 'POST',
          url: '/mtg/liked',
          body: { archLink: DECK, liked: ['Lightning Bolt'] },
        },
      ])
    );
  });

  it('surfaces a save failure as a toast', async () => {
    vi.spyOn(mtgAdapter, 'saveLiked').mockRejectedValue(new Error('boom'));
    const service = createService();
    await service.load();

    service.decide('like');
    await vi.advanceTimersByTimeAsync(0); // flush the persist microtasks
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].message).toContain('boom');
  });

  it('undo() restores the card to its original position', async () => {
    const service = createService();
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
    const service = createService();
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
    const service = createService();
    await service.load();

    expect(service.error()).not.toBeNull();
    expect(service.error()!.title).toBe('App unreachable');
    expect(service.loading()).toBe(false);
  });

  it('copies a card in the mtg format (1x <name>)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.load();

    await service.copyItem('Sol Ring');
    expect(writeText).toHaveBeenCalledWith('1x Sol Ring');
    vi.unstubAllGlobals();
  });
});

describe('DataService — commanders feature', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch(COMMANDER_ROUTES);
    vi.spyOn(mtgAdapter, 'saveCurrentCards').mockResolvedValue({ ok: true });
    vi.spyOn(mtgAdapter, 'saveSuggested').mockResolvedValue({ ok: true });
    vi.spyOn(mtgAdapter, 'saveLiked').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads commander endpoints and also fetches the shared deck list', async () => {
    const requests = mockFetch(COMMANDER_ROUTES);
    const service = createService();
    await service.setCategory('mtg-commanders');

    expect(service.feature()).toBe('commanders');
    // Pool = commander suggestions minus the shared deck (Sol Ring/Mountain
    // are not commanders, so nothing is excluded here).
    expect(service.currentCardName()).toBe('Atraxa');

    const urls = requests.map((r) => r.url);
    expect(urls).toContain('/mtg/commander-suggestions.json');
    expect(urls).toContain('/mtg/commander-suggested.json');
    expect(urls).toContain('/mtg/commander-liked.json');
    // The 4th fetch: the shared deck file still provides the deck list/meta.
    expect(urls).toContain('/mtg/suggestions.json');
  });

  it('posts to the commander endpoints after a feature switch', async () => {
    vi.restoreAllMocks(); // real adapter saves → real postJSON → fetch mock
    const requests = mockFetch(COMMANDER_ROUTES);
    const service = createService();
    await service.setCategory('mtg-commanders');
    requests.length = 0;

    service.decide('like');
    await flushPromises(); // drain the serialized persist chain

    const urls = requests.filter((r) => r.method === 'POST').map((r) => r.url);
    // Progress files (suggested/liked) save BEFORE the pruned current: a
    // failed progress save must never prune current — otherwise the swiped
    // card would exist in no file at all (data.service.ts persist()).
    expect(urls).toEqual([
      '/mtg/commander-suggested',
      '/mtg/commander-liked',
      '/mtg/commander-suggestions',
    ]);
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
    const service = createService();
    await service.setCategory('geschenke');

    expect(service.family()).toBe('geschenke');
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
    const service = createService();
    await service.setCategory('geschenke');
    expect(service.strings().badgeLike).toBe('Gefällt');
    expect(service.strings().emptySummary).not.toBeNull();
  });

  it('copies a gift in the geschenke format (- <name>)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.setCategory('geschenke');

    await service.copyItem({ name: 'Puzzle', description: '1000 pieces' });
    expect(writeText).toHaveBeenCalledWith('- Puzzle');
    vi.unstubAllGlobals();
  });
});
/** All suggestions files present but every pool empty — a true first visit. */
const EMPTY_POOLS_ROUTES = {
  '/mtg/suggestions.json': { version: 1, current: {}, deck: {}, meta: {} },
  '/mtg/commander-suggestions.json': { version: 1, current: {}, deck: {}, meta: {} },
  '/geschenke/suggestions.json': { version: 1, current: {}, given: {}, meta: {} },
};

describe('DataService — first-visit check', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('flags firstVisit=true when every registered pool is empty', async () => {
    mockFetch(EMPTY_POOLS_ROUTES);
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);
  });

  it('flags firstVisit=false when any pool carries items', async () => {
    mockFetch({
      ...EMPTY_POOLS_ROUTES,
      '/geschenke/suggestions.json': {
        version: 1,
        current: { oma: [{ name: 'Puzzle' }] },
        given: {},
        meta: {},
      },
    });
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('fails open to the normal start screen when the check cannot run', async () => {
    // Every fetch fails (server unreachable mid-boot): the check must not
    // leave the screen in the silent logo-only state — it settles to false
    // so the tiles render and a tile click surfaces the real load error.
    mockFetch({});
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('checks exactly once per page load', async () => {
    const requests = mockFetch(EMPTY_POOLS_ROUTES);
    const service = createService();
    await service.checkFirstVisit();
    await service.checkFirstVisit();
    const suggestionFetches = requests.filter((r) => r.url.endsWith('suggestions.json'));
    expect(suggestionFetches).toHaveLength(3);
  });
});

/**
 * Critical review 2 — persistence ordering. The server applies POSTs in
 * arrival order (last write wins), so persist generations must be serialized
 * (a fast swipe→undo cannot stale-overwrite) and the pruned `current` must
 * only save after the progress files (a failed progress save can then only
 * put the card back into the pool, never lose it from every file).
 */
describe('DataService — persist ordering', () => {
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

  it('serializes persist generations — a fast undo cannot be stale-overwritten', async () => {
    const service = createService();
    await service.load();

    // Hold the first generation's saveLiked open until released.
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let likedCalls = 0;
    vi.spyOn(mtgAdapter, 'saveLiked').mockImplementation(() => {
      likedCalls += 1;
      return likedCalls === 1 ? firstGate : Promise.resolve({ ok: true });
    });

    service.decide('like'); // persist generation 1 queued
    await flushPromises(); // flush1 dispatches: saveLiked called, now pending
    vi.advanceTimersByTime(400); // fly-off done, undo allowed again
    service.undo(); // persist generation 2 queued behind generation 1
    await flushPromises(); // flush2 is blocked by the still-pending chain

    // Generation 2 must not dispatch while generation 1 is still in flight:
    // uns serialized dispatches could land out of order at the server, and
    // the older state would win (the swipe silently reverts on reload).
    expect(likedCalls).toBe(1);

    releaseFirst();
    await flushPromises(); // flush1 completes → flush2 dispatches
    expect(likedCalls).toBe(2);
  });

  it('never prunes `current` when a progress file fails to save', async () => {
    // If suggested.json cannot be saved, the pruned current POST must not
    // follow: the swiped card would exist in no file (gone from pool AND
    // panels after a reload). Aborting keeps it in current.json instead.
    vi.spyOn(mtgAdapter, 'saveSuggested').mockRejectedValue(new Error('disk full'));
    const currentSave = vi.spyOn(mtgAdapter, 'saveCurrentCards').mockResolvedValue({ ok: true });

    const service = createService();
    await service.load();
    service.decide('like');
    await flushPromises();

    expect(currentSave).not.toHaveBeenCalled();
    expect(service.toasts()[0].message).toContain('disk full');
  });

  it('auto re-zoom leaves a zoom the user opened during the fly-off alone', async () => {
    const service = createService();
    await service.load();
    service.updateState((s) => ({ ...s, wasZoomed: true }));

    service.decide('like');
    // The user presses Space mid fly-off: the zoom opens by hand.
    service.updateState((s) => ({ ...s, zoomed: true }));
    vi.advanceTimersByTime(400);

    // The re-zoom timer must not toggle that manual zoom shut again.
    expect(service.state().zoomed).toBe(true);
  });
});

/**
 * Critical review 2 — stored-key fallback. A stored key with no data (an
 * emptied deck, a meta-only person, the sibling MTG feature's key sharing
 * the storage slot) must not win over a data-carrying fallback — that
 * stranded the user on an empty "All done" while a filled pool sat in the
 * picker.
 */
describe('DataService — stored key fallback', () => {
  let storage: Record<string, string>;

  beforeEach(() => {
    vi.useFakeTimers();
    storage = {};
    // storage.ts reads window.localStorage — emulate it (vitest runs node).
    globalThis.window = {
      localStorage: {
        getItem: (key: string) => storage[key] ?? null,
        setItem: (key: string, value: string) => {
          storage[key] = value;
        },
        removeItem: (key: string) => {
          delete storage[key];
        },
      },
    } as unknown as Window & typeof globalThis;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (globalThis as { window?: unknown }).window;
  });

  it('MTG: a stored but empty deck yields to a data-carrying one', async () => {
    const EMPTY_DECK = 'https://archidekt.com/decks/empty';
    const FULL_DECK = 'https://archidekt.com/decks/full';
    mockFetch({
      '/mtg/suggestions.json': {
        version: 1,
        current: { [EMPTY_DECK]: [], [FULL_DECK]: ['Sol Ring', 'Lightning Bolt'] },
        deck: { [EMPTY_DECK]: [], [FULL_DECK]: ['Sol Ring'] },
        meta: { [EMPTY_DECK]: { name: 'Emptied Deck' }, [FULL_DECK]: { name: 'Full Deck' } },
      },
      '/mtg/suggested.json': { version: 1, suggested: { [EMPTY_DECK]: [], [FULL_DECK]: [] } },
      '/mtg/liked.json': { version: 1, liked: {} },
    });
    setStoredMtgDeck(EMPTY_DECK); // e.g. an agent emptied the last-used deck

    const service = createService();
    await service.load();

    expect(service.state().archLink).toBe(FULL_DECK);
    expect(service.currentCardName()).toBe('Lightning Bolt');
  });

  it('Geschenke: a stored meta-only person yields to one with data', async () => {
    mockFetch({
      '/geschenke/suggestions.json': {
        version: 1,
        current: { metaperson: [], oma: [{ name: 'Puzzle' }] },
        given: {},
        meta: { metaperson: { name: 'Meta Only' }, oma: { name: 'Oma Erika' } },
      },
      '/geschenke/suggested.json': { version: 1, suggested: {} },
      '/geschenke/liked.json': { version: 1, liked: {} },
    });
    setStoredGeschenkePerson('metaperson');

    const service = createService();
    await service.setCategory('geschenke');

    expect(service.state().personKey).toBe('oma');
    expect(service.currentCardName()).toBe('Puzzle');
  });
});
