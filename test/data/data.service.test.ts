import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { DataService } from '../../src/app/data/data.service';
import { UiService } from '../../src/app/ui/ui.service';
import { setStoredGeschenkePerson, setStoredMtgDeck } from '../../src/app/data/storage';
import { STRINGS } from '../../src/app/i18n/strings';
import {
  closeDatabase,
  DB_NAME,
  getAppState,
  getSection,
  putAppState,
  putSection,
  SECTION,
} from '../../src/app/data/db';

/**
 * DataService unit tests — browser-only data layer (R1b).
 *
 * Pools live in IndexedDB (fake-indexeddb via vitest setupFiles), so tests
 * seed sections directly (putSection) and assert persisted state by reading
 * sections back. Fetch is faked ONLY for the seed marker: a matching
 * `seedVersion` makes ensureSeeded short-circuit, so the data paths never
 * touch the network. The seed-import describe exercises the import itself.
 *
 * Timer trap (design §10 F1-B): fake-indexeddb schedules via `setImmediate`.
 * The DEFAULT `vi.useFakeTimers()` fakes setImmediate too and every IDB
 * operation would hang — so fake timers only fake setTimeout/clearTimeout/Date.
 * Fire-and-forget persists are drained with real setImmediate turns
 * (drainIdb), never with microtask flushes. The three describes without
 * timer paths (seed import, first-visit, stored-key fallback) deliberately
 * run with REAL timers — the restriction only matters where fake timers are
 * installed at all.
 */

/**
 * writeSections spy — default: the REAL implementation (pass-through). The
 * persist-failure tests flip it to reject once, then re-arm. Needed because
 * ESM exports are read-only and cannot be spied on directly. `real` holds
 * the actual implementation once the mock factory has run — vi.hoisted keeps
 * the holder above the imports, because the factory executes during the
 * import phase (a plain top-level `let` would hit its TDZ).
 */
const dbSpy = vi.hoisted(() => ({
  writeSections: vi.fn(),
  real: null as null | ((writes: unknown[]) => Promise<void>),
}));

vi.mock('../../src/app/data/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/app/data/db')>();
  dbSpy.real = actual.writeSections as unknown as (writes: unknown[]) => Promise<void>;
  dbSpy.writeSections.mockImplementation(actual.writeSections);
  return { ...actual, writeSections: dbSpy.writeSections };
});

/** Re-arm the pass-through before every test (a previous one may have left
 *  a one-shot rejection queued) and reset the call log after. The global
 *  unstub also catches a copy test failing mid-body (its navigator stub
 *  would otherwise leak into the following tests). */
beforeEach(() => {
  dbSpy.writeSections.mockImplementation(dbSpy.real!);
});
afterEach(() => {
  dbSpy.writeSections.mockReset();
  vi.unstubAllGlobals();
});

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

/** One recorded fetch. */
interface RecordedRequest {
  url: string;
}

/** The seed marker every pre-seeded database carries (mockFetch default). */
const MARKER = 'test-marker';

const DECK = 'https://archidekt.com/decks/1';
const DECK2 = 'https://archidekt.com/decks/2';
const DECK3 = 'https://archidekt.com/decks/3';

/**
 * Fetch mock for the seed assets: `/seed/seed-version.json` always answers
 * with `seedVersion`; `routes` optionally serves seed files (URL → JSON).
 * Everything else 404s. Records every request URL.
 */
function mockFetch(routes: Record<string, unknown> = {}, seedVersion = MARKER): RecordedRequest[] {
  const requests: RecordedRequest[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    requests.push({ url });
    if (url === '/seed/seed-version.json') {
      return { ok: true, status: 200, json: async () => ({ seedVersion }) };
    }
    const body = routes[url];
    if (body !== undefined) {
      return { ok: true, status: 200, json: async () => body };
    }
    return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
  }) as unknown as typeof fetch;
  return requests;
}

/** Drops the cached connection and the database, so tests start clean. */
async function resetDatabase(): Promise<void> {
  await closeDatabase();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
    request.onerror = () => resolve();
  });
}

/**
 * Drains fire-and-forget IndexedDB work (persist) with REAL setImmediate
 * turns — works under the restricted fake timers too (setImmediate stays
 * real), and unlike a microtask flush it actually lets IDB events land.
 */
async function drainIdb(): Promise<void> {
  for (let i = 0; i < 16; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

/**
 * Fake timers WITHOUT setImmediate/queueMicrotask — fake-indexeddb needs
 * them real or every IDB operation hangs (design §10 F1-B).
 */
const FAKE_TIMERS: { toFake: Array<'setTimeout' | 'clearTimeout' | 'Date'> } = {
  toFake: ['setTimeout', 'clearTimeout', 'Date'],
};

/* ── MTG fixture (cards feature + shared deck/meta) ─────────────── */

const MTG_CURRENT: Record<string, string[]> = {
  [DECK]: ['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise'],
  [DECK2]: ['Second Deck Card'],
};
const MTG_DECK: Record<string, string[]> = {
  [DECK]: ['Sol Ring', 'Mountain'],
  [DECK2]: ['Second Deck'],
};
const MTG_META: Record<string, unknown> = {
  [DECK]: { name: 'Test Deck', commander: 'Atraxa', colors: ['G', 'W'] },
  [DECK2]: { name: 'Second Deck' },
};
const MTG_SUGGESTED: Record<string, string[]> = { [DECK]: ['Counterspell'], [DECK2]: [] };
const MTG_LIKED: Record<string, string[]> = { [DECK]: [], [DECK2]: [] };

/** Writes the standard MTG fixture into IDB (per-section overrides allowed). */
async function seedMtg(
  overrides: {
    current?: Record<string, unknown>;
    suggested?: Record<string, unknown>;
    liked?: Record<string, unknown>;
    deck?: Record<string, unknown>;
    meta?: Record<string, unknown>;
  } = {},
): Promise<void> {
  await putAppState({ seedVersion: MARKER });
  await putSection({ family: 'mtg', feature: 'cards', section: SECTION.current, data: overrides.current ?? MTG_CURRENT });
  await putSection({ family: 'mtg', feature: 'cards', section: SECTION.suggested, data: overrides.suggested ?? MTG_SUGGESTED });
  await putSection({ family: 'mtg', feature: 'cards', section: SECTION.liked, data: overrides.liked ?? MTG_LIKED });
  await putSection({ family: 'mtg', feature: '', section: SECTION.deck, data: overrides.deck ?? MTG_DECK });
  await putSection({ family: 'mtg', feature: '', section: SECTION.meta, data: overrides.meta ?? MTG_META });
}

/* ── Geschenke fixture ──────────────────────────────────────────── */

const GESCHENKE_CURRENT: Record<string, unknown> = {
  oma: [{ name: 'Puzzle', description: '1000 pieces' }],
};
const GESCHENKE_GIVEN: Record<string, unknown> = { oma: [{ name: 'Book' }] };
const GESCHENKE_META: Record<string, unknown> = {
  oma: { name: 'Oma Erika', occasion: 'Geburtstag', budget: 50 },
};
const GESCHENKE_SUGGESTED: Record<string, unknown> = { oma: [{ name: 'Candle' }] };
const GESCHENKE_LIKED: Record<string, unknown> = { oma: [{ name: 'Flowers' }] };

async function seedGeschenke(): Promise<void> {
  await putAppState({ seedVersion: MARKER });
  await putSection({ family: 'geschenke', feature: '', section: SECTION.current, data: GESCHENKE_CURRENT });
  await putSection({ family: 'geschenke', feature: '', section: SECTION.given, data: GESCHENKE_GIVEN });
  await putSection({ family: 'geschenke', feature: '', section: SECTION.meta, data: GESCHENKE_META });
  await putSection({ family: 'geschenke', feature: '', section: SECTION.suggested, data: GESCHENKE_SUGGESTED });
  await putSection({ family: 'geschenke', feature: '', section: SECTION.liked, data: GESCHENKE_LIKED });
}

/**
 * Minimal but complete stand-in for the shipped seed files (all 9 that the
 * adapters' seedImports reference) — used by the seed-import describe.
 */
const SEED_ROUTES: Record<string, unknown> = {
  '/seed/mtg/suggestions.json': {
    version: 1,
    current: { [DECK]: ['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise'] },
    deck: { [DECK]: ['Sol Ring', 'Mountain'] },
    meta: { [DECK]: { name: 'Test Deck', commander: 'Atraxa', colors: ['G', 'W'] } },
  },
  '/seed/mtg/commander-suggestions.json': {
    version: 1,
    current: { [DECK]: ['Atraxa', 'Urza'] },
    deck: {},
    meta: {},
  },
  '/seed/mtg/suggested.json': { version: 1, suggested: { [DECK]: ['Counterspell'] } },
  '/seed/mtg/liked.json': { version: 1, liked: { [DECK]: [] } },
  '/seed/mtg/commander-suggested.json': { version: 1, suggested: { [DECK]: [] } },
  '/seed/mtg/commander-liked.json': { version: 1, liked: { [DECK]: [] } },
  '/seed/geschenke/suggestions.json': {
    version: 1,
    current: { oma: [{ name: 'Puzzle' }] },
    given: { oma: [{ name: 'Book' }] },
    meta: { oma: { name: 'Oma Erika', occasion: 'Geburtstag', budget: 50 } },
  },
  '/seed/geschenke/suggested.json': { version: 1, suggested: { oma: [{ name: 'Candle' }] } },
  '/seed/geschenke/liked.json': { version: 1, liked: { oma: [{ name: 'Flowers' }] } },
};

describe('DataService — MTG', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    mockFetch();
    await resetDatabase();
    await seedMtg();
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
    expect(service.state().decks).toEqual([DECK, DECK2]);
    expect(service.currentCards()).toEqual(['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise']);
    expect(service.suggested()).toEqual(['Counterspell']);
    expect(service.liked()).toEqual([]);
    // Sol Ring (deck) + Counterspell (suggested) are excluded from the pool.
    expect(service.total()).toBe(2);
    expect(service.currentCardName()).toBe('Lightning Bolt');
    expect(service.error()).toBeNull();
  });

  it('reads only the active feature sections (feature-key isolation)', async () => {
    // The commanders pool must never leak into a cards load (and the other
    // way around) — the feature is part of every section id.
    await putSection({
      family: 'mtg',
      feature: 'commanders',
      section: SECTION.current,
      data: { [DECK]: ['Commander Only'] },
    });
    await putSection({ family: 'mtg', feature: 'cards', section: SECTION.current, data: { [DECK]: ['Card One'] } });
    await putSection({ family: 'mtg', feature: '', section: SECTION.deck, data: { [DECK]: ['Deck Card'] } });

    const service = createService();
    await service.load();

    expect(service.currentCards()).toEqual(['Card One']);
    expect(service.total()).toBe(1);
  });

  it('decide("like") advances the session and persists the liked section', async () => {
    const service = createService();
    await service.load();

    service.decide('like');

    expect(service.currentCardName()).toBe('Birds of Paradise');
    expect(service.liked()).toEqual(['Lightning Bolt']);
    expect(service.suggested()).toEqual(['Counterspell', 'Lightning Bolt']);
    expect(service.currentCards()).toEqual(['Sol Ring', 'Counterspell', 'Birds of Paradise']);
    expect(service.state().undoStack).toEqual([{ name: 'Lightning Bolt', index: 2 }]);

    // The fire-and-forget persist lands in IDB — the untouched DECK2 list
    // survives because buildWrites merges over the existing maps.
    await drainIdb();
    expect(await getSection('mtg', 'cards', SECTION.liked)).toEqual({
      [DECK]: ['Lightning Bolt'],
      [DECK2]: [],
    });

    vi.advanceTimersByTime(400);
    expect(service.animating()).toBe(false);
  });

  it('decide removes the exact swiped entry — duplicate names keep their copies', async () => {
    await seedMtg({
      current: { [DECK]: ['Lightning Bolt', 'Birds of Paradise', 'Lightning Bolt'] },
      deck: { [DECK]: [] },
      meta: { [DECK]: {} },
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
    await drainIdb(); // undo's persist settles

    // Both persists (swipe, then undo) committed in creation order — the
    // IDB carries the POST-undo state. This is the replacement for the old
    // serialization-chain test: IDB transactions on one store run in
    // creation order, so a fast swipe→undo cannot stale-overwrite (no
    // chain needed). Reversed order would leave the pruned/liked state.
    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual({
      [DECK]: ['Lightning Bolt', 'Birds of Paradise', 'Lightning Bolt'],
    });
    expect(await getSection('mtg', 'cards', SECTION.liked)).toEqual({ [DECK]: [], [DECK2]: [] });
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
    await drainIdb();
  });

  it('exposes picker items with label/meta/initials', async () => {
    const service = createService();
    await service.load();

    const items = service.pickerItems();
    expect(items).toHaveLength(2);
    expect(items[0].label).toBe('Test Deck');
    expect(items[0].initials).toBe('TD');
    expect(items[0].active).toBe(true);
    expect(service.pickerChip()?.label).toBe('Test Deck');
  });

  it('surfaces a load error through the error signal', async () => {
    // Database with a matching marker but no sections: the deck list is
    // empty — the load error names the agent, not a script.
    await resetDatabase();
    await putAppState({ seedVersion: MARKER });

    const service = createService();
    await service.load();

    expect(service.error()).not.toBeNull();
    expect(service.error()!.title).toBe('App unreachable');
    expect(service.error()!.message).toContain('agent');
    expect(service.loading()).toBe(false);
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
    await drainIdb();
  });

  it('copies a card in the mtg format (1x <name>)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.load();

    await service.copyItem('Sol Ring');
    expect(writeText).toHaveBeenCalledWith('1x Sol Ring');
  });
});

describe('DataService — commanders feature', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    mockFetch();
    await resetDatabase();
    await seedMtg();
    await putSection({ family: 'mtg', feature: 'commanders', section: SECTION.current, data: { [DECK]: ['Atraxa', 'Urza'] } });
    await putSection({ family: 'mtg', feature: 'commanders', section: SECTION.suggested, data: { [DECK]: [] } });
    await putSection({ family: 'mtg', feature: 'commanders', section: SECTION.liked, data: { [DECK]: [] } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads the commanders pools and the SHARED deck/meta (feature "")', async () => {
    const service = createService();
    await service.setCategory('mtg-commanders');

    expect(service.feature()).toBe('commanders');
    expect(service.currentCardName()).toBe('Atraxa');
    // The deck list comes from the shared (feature-less) deck section.
    expect(service.state().decks).toEqual([DECK, DECK2]);
    expect(service.state().deckCards).toEqual(['Sol Ring', 'Mountain']);
  });

  it('persists into the COMMANDER sections after a feature switch', async () => {
    const service = createService();
    await service.setCategory('mtg-commanders');

    service.decide('like');
    await drainIdb();

    expect(await getSection('mtg', 'commanders', SECTION.suggested)).toEqual({ [DECK]: ['Atraxa'] });
    expect(await getSection('mtg', 'commanders', SECTION.liked)).toEqual({ [DECK]: ['Atraxa'] });
    expect(await getSection('mtg', 'commanders', SECTION.current)).toEqual({ [DECK]: ['Urza'] });
    // The cards feature's sections are untouched.
    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual(MTG_CURRENT);
    expect(await getSection('mtg', 'cards', SECTION.suggested)).toEqual(MTG_SUGGESTED);
  });
});

describe('DataService — Geschenke', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    mockFetch();
    await resetDatabase();
    await seedGeschenke();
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
  });
});

describe('DataService — seed import', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('imports the seed into a fresh database and stores the marker', async () => {
    // The commander-liked file carries a LIST where a key→value map belongs
    // (hand-edited seed data can do that): the import must skip the field
    // instead of copying array indices as phantom pool keys ('0', '1', …).
    const routes = {
      ...SEED_ROUTES,
      '/seed/mtg/commander-liked.json': { version: 1, liked: ['a', 'b'] },
    };
    const requests = mockFetch(routes, 'seed-v2');
    const service = createService();
    await service.load();

    // The seed booted the app: the seeded deck is active.
    expect(service.currentCardName()).toBe('Lightning Bolt');
    expect(service.state().decks).toEqual([DECK]);
    expect(await getAppState()).toMatchObject({ seedVersion: 'seed-v2' });
    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual({
      [DECK]: ['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise'],
    });
    expect(await getSection('geschenke', '', SECTION.meta)).toEqual({
      oma: { name: 'Oma Erika', occasion: 'Geburtstag', budget: 50 },
    });
    // The array-shaped field was skipped — no phantom index keys.
    expect(await getSection('mtg', 'commanders', SECTION.liked)).toEqual({});
    // The marker was fetched exactly once.
    expect(requests.filter((r) => r.url === '/seed/seed-version.json')).toHaveLength(1);
  });

  it('merge-safe re-import (D33): existing keys win, the seed only adds', async () => {
    // Old marker + user-modified data in IDB.
    await putAppState({ seedVersion: 'seed-v1' });
    await putSection({
      family: 'mtg',
      feature: 'cards',
      section: SECTION.current,
      data: { [DECK]: ['User Swiped Pool'], [DECK2]: ['User Added'] },
    });
    await putSection({ family: 'geschenke', feature: '', section: SECTION.current, data: { oma: [] } });
    // The new build's seed: DECK changed, DECK3 is new.
    const routes = {
      ...SEED_ROUTES,
      '/seed/mtg/suggestions.json': {
        version: 1,
        current: {
          [DECK]: ['Seed Deck Changed'],
          [DECK3]: ['Seed Added'],
        },
        deck: { [DECK]: ['Sol Ring'], [DECK3]: ['Seed Deck'] },
        meta: { [DECK]: { name: 'Test Deck' }, [DECK3]: { name: 'Seed Deck' } },
      },
    };
    mockFetch(routes, 'seed-v2');

    const service = createService();
    await service.load();

    // Existing keys keep their values — user/agent data always wins.
    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual({
      [DECK]: ['User Swiped Pool'],
      [DECK2]: ['User Added'],
      [DECK3]: ['Seed Added'],
    });
    expect(await getSection('geschenke', '', SECTION.current)).toEqual({ oma: [] });
    expect((await getAppState()).seedVersion).toBe('seed-v2');
  });

  it('a matching marker skips the import entirely', async () => {
    const requests = mockFetch(SEED_ROUTES, MARKER);
    await putAppState({ seedVersion: MARKER });
    await putSection({ family: 'mtg', feature: '', section: SECTION.deck, data: { [DECK]: ['x'] } });

    const service = createService();
    await service.load();

    // Only the marker was fetched — no seed file, no import.
    expect(requests.map((r) => r.url)).toEqual(['/seed/seed-version.json']);
    // …and the stored data is untouched (no replace-write behind the skip).
    expect(await getSection('mtg', '', SECTION.deck)).toEqual({ [DECK]: ['x'] });
  });
});

describe('DataService — first-visit check', () => {
  beforeEach(async () => {
    mockFetch();
    await resetDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('flags firstVisit=true when every registered pool is empty', async () => {
    await putAppState({ seedVersion: MARKER }); // seeded, but no pools
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);
  });

  it('flags firstVisit=false when any pool carries items', async () => {
    await putAppState({ seedVersion: MARKER });
    await putSection({
      family: 'geschenke',
      feature: '',
      section: SECTION.current,
      data: { oma: [{ name: 'Puzzle' }] },
    });
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('flags firstVisit=false when only an MTG feature pool carries items', async () => {
    // Pins the MTG feature keys (cards/commanders) in the registry-driven
    // section lookup — a `feature ?? ''` slip would strand this pool.
    await putAppState({ seedVersion: MARKER });
    await putSection({
      family: 'mtg',
      feature: 'cards',
      section: SECTION.current,
      data: { [DECK]: ['x'] },
    });
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('fails open to the normal start screen when the check cannot run', async () => {
    // The marker fetch fails (server unreachable mid-boot): the check must
    // not leave the screen in the silent logo-only state — it settles to
    // false so the tiles render and a tile click surfaces the real error.
    mockFetch({}); // everything 404s, marker included
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('checks exactly once per page load', async () => {
    const requests = mockFetch();
    await putAppState({ seedVersion: MARKER });
    const service = createService();
    await service.checkFirstVisit();
    await service.checkFirstVisit();
    expect(requests.filter((r) => r.url === '/seed/seed-version.json')).toHaveLength(1);

    // The memoized flag does not recompute: data added after the check does
    // not flip it within the same page load.
    await putSection({ family: 'mtg', feature: 'cards', section: SECTION.current, data: { [DECK]: ['x'] } });
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);
  });
});

/**
 * Persistence (R1b): one swipe decision is ONE IndexedDB transaction over
 * current+suggested+liked (atomic by construction — the old POST-ordering
 * machinery is gone). Failures surface as toasts; a full browser disk gets
 * the dedicated quota hint.
 */
describe('DataService — persistence (atomic writes, failure toasts)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    mockFetch();
    await resetDatabase();
    await seedMtg();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('decide persists current+suggested+liked as one write set', async () => {
    const service = createService();
    await service.load();

    service.decide('like');
    await drainIdb();

    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual({
      [DECK]: ['Sol Ring', 'Counterspell', 'Birds of Paradise'],
      [DECK2]: ['Second Deck Card'], // the untouched key survives the merge
    });
    expect(await getSection('mtg', 'cards', SECTION.suggested)).toEqual({
      [DECK]: ['Counterspell', 'Lightning Bolt'],
      [DECK2]: [],
    });
    expect(await getSection('mtg', 'cards', SECTION.liked)).toEqual({
      [DECK]: ['Lightning Bolt'],
      [DECK2]: [],
    });
  });

  it('a quota failure surfaces the dedicated quota hint', async () => {
    const quotaError = new Error('The quota has been exceeded.');
    quotaError.name = 'QuotaExceededError';
    dbSpy.writeSections.mockRejectedValueOnce(quotaError);

    const service = createService();
    await service.load();
    service.decide('like');
    await drainIdb();

    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].message).toBe(STRINGS.mtg.saveFailedQuota);
    // The rejected write changed nothing — the three sections commit
    // together or not at all (the rollback mechanism itself is proven in
    // db.test.ts; this pins the service-level consequence).
    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual(MTG_CURRENT);
    expect(await getSection('mtg', 'cards', SECTION.suggested)).toEqual(MTG_SUGGESTED);
    expect(await getSection('mtg', 'cards', SECTION.liked)).toEqual(MTG_LIKED);
  });

  it('a generic failure surfaces the save-failed toast', async () => {
    dbSpy.writeSections.mockRejectedValueOnce(new Error('boom'));

    const service = createService();
    await service.load();
    service.decide('like');
    await drainIdb();

    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].message).toContain('boom');
  });
});

/**
 * Stored-key fallback: a stored key with no data (an emptied deck, a
 * meta-only person, the sibling MTG feature's key sharing the storage slot)
 * must not win over a data-carrying fallback — that stranded the user on an
 * empty "All done" while a filled pool sat in the picker.
 */
describe('DataService — stored key fallback', () => {
  let storage: Record<string, string>;

  beforeEach(async () => {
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
    mockFetch();
    await resetDatabase();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    vi.restoreAllMocks();
  });

  it('MTG: a stored but empty deck yields to a data-carrying one', async () => {
    const EMPTY_DECK = 'https://archidekt.com/decks/empty';
    const FULL_DECK = 'https://archidekt.com/decks/full';
    await putAppState({ seedVersion: MARKER });
    await putSection({
      family: 'mtg',
      feature: 'cards',
      section: SECTION.current,
      data: { [EMPTY_DECK]: [], [FULL_DECK]: ['Sol Ring', 'Lightning Bolt'] },
    });
    await putSection({
      family: 'mtg',
      feature: '',
      section: SECTION.deck,
      data: { [EMPTY_DECK]: [], [FULL_DECK]: ['Sol Ring'] },
    });
    await putSection({
      family: 'mtg',
      feature: '',
      section: SECTION.meta,
      data: { [EMPTY_DECK]: { name: 'Emptied Deck' }, [FULL_DECK]: { name: 'Full Deck' } },
    });
    setStoredMtgDeck(EMPTY_DECK); // e.g. an agent emptied the last-used deck

    const service = createService();
    await service.load();

    expect(service.state().archLink).toBe(FULL_DECK);
    expect(service.currentCardName()).toBe('Lightning Bolt');
  });

  it('Geschenke: a stored meta-only person yields to one with data', async () => {
    await putAppState({ seedVersion: MARKER });
    await putSection({
      family: 'geschenke',
      feature: '',
      section: SECTION.current,
      data: { metaperson: [], oma: [{ name: 'Puzzle' }] },
    });
    await putSection({
      family: 'geschenke',
      feature: '',
      section: SECTION.meta,
      data: { metaperson: { name: 'Meta Only' }, oma: { name: 'Oma Erika' } },
    });
    setStoredGeschenkePerson('metaperson');

    const service = createService();
    await service.setCategory('geschenke');

    expect(service.state().personKey).toBe('oma');
    expect(service.currentCardName()).toBe('Puzzle');
  });
});

/* ── Paste import (contract 3, R2a-1) ──────────────────────────── */

describe('DataService — paste import (contract 3)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    mockFetch();
    await resetDatabase();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A valid contract-3 payload string. */
  function payload(fields: Record<string, unknown>): string {
    return JSON.stringify({ contract: 3, ...fields });
  }

  it('imports into a NEW key: registers meta+context, switches the view', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();

    const result = await service.importPaste(
      payload({
        family: 'geschenke',
        key: 'max',
        items: [{ id: 'lego', name: 'LEGO' }],
        groupContext: 'Geschenke für Max',
      }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, skipped: 0, key: 'max', contextSwitched: true });
    expect(service.category()).toBe('geschenke');
    expect(service.currentKey()).toBe('max');
    expect(service.currentCards()).toEqual([{ name: 'LEGO', id: 'lego' }]);
    // The commit landed: current + registration containers + context.
    expect(await getSection('geschenke', '', SECTION.current)).toEqual({
      max: [{ name: 'LEGO', id: 'lego' }],
    });
    expect(await getSection('geschenke', '', SECTION.meta)).toEqual({ max: {} });
    expect(await getSection('geschenke', '', SECTION.context)).toEqual({ max: 'Geschenke für Max' });
  });

  it('preserves the existing groupContext when the paste omits it, updates it when set (D75)', async () => {
    await seedGeschenke();
    await putSection({
      family: 'geschenke',
      feature: '',
      section: SECTION.context,
      data: { oma: 'Bestehend' },
    });
    const service = createService();
    await service.setCategory('geschenke');

    // Paste WITHOUT groupContext → the existing description stays.
    const without = await service.importPaste(
      payload({ family: 'geschenke', key: 'oma', items: [{ id: 'lego', name: 'LEGO' }] }),
    );
    expect(without).toMatchObject({ ok: true, imported: 1, contextSwitched: false });
    expect(await getSection('geschenke', '', SECTION.context)).toEqual({ oma: 'Bestehend' });

    // Paste WITH groupContext → the description updates.
    const withContext = await service.importPaste(
      payload({
        family: 'geschenke',
        key: 'oma',
        items: [{ id: 'buch', name: 'Buch' }],
        groupContext: 'Neu',
      }),
    );
    expect(withContext).toMatchObject({ ok: true, imported: 1 });
    expect(await getSection('geschenke', '', SECTION.context)).toEqual({ oma: 'Neu' });
  });

  it('dedups by id against the existing key — same name, different id survives (D74)', async () => {
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    const result = await service.importPaste(
      payload({
        family: 'geschenke',
        key: 'oma',
        // First item: no id → name 'Puzzle' collides with the existing one.
        // Second: id 'puzzle-2' → a DIFFERENT identity, appended.
        items: [{ name: 'Puzzle' }, { id: 'puzzle-2', name: 'Puzzle' }],
      }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, skipped: 1 });
    expect(await getSection('geschenke', '', SECTION.current)).toEqual({
      oma: [
        { name: 'Puzzle', description: '1000 pieces' },
        { name: 'Puzzle', id: 'puzzle-2' },
      ],
    });
  });

  it('a swipe right after the import does not clobber the imported items (K2.3)', async () => {
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'oma', items: [{ id: 'lego', name: 'LEGO' }] }),
    );
    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: false });

    // Swipe immediately — the persist must build on the MERGED state, not
    // on the pre-import one (the clobber window K2.3 closes).
    expect(service.decide('like')).toBe(true);
    await drainIdb();

    expect(await getSection('geschenke', '', SECTION.current)).toEqual({
      oma: [{ name: 'LEGO', id: 'lego' }],
    });
    expect(await getSection('geschenke', '', SECTION.liked)).toEqual({
      oma: [{ name: 'Flowers' }, { name: 'Puzzle', description: '1000 pieces' }],
    });
    vi.advanceTimersByTime(400);
  });

  it('refuses while a fly-off is animating (busy, K2.5)', async () => {
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    expect(service.decide('like')).toBe(true); // starts the fly-off
    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'oma', items: [{ id: 'x', name: 'X' }] }),
    );
    expect(result).toEqual({ ok: false, error: 'busy' });
    vi.advanceTimersByTime(400);
  });

  it('reports parse errors without touching IDB', async () => {
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    expect(await service.importPaste('kaputt ohne json')).toEqual({ ok: false, error: 'invalid-json' });
    expect(await service.importPaste(payload({ contract: 2, family: 'geschenke', key: 'oma', items: [] }))).toEqual({
      ok: false,
      error: 'invalid-payload',
    });
    expect(
      await service.importPaste(payload({ family: 'mtg', key: DECK, items: ['x'] })),
    ).toEqual({ ok: false, error: 'feature' });
    expect(
      await service.importPaste(
        payload({ family: 'geschenke', feature: 'cards', key: 'oma', items: [] }),
      ),
    ).toEqual({ ok: false, error: 'feature' });
    expect(
      await service.importPaste(payload({ family: 'geschenke', key: 'oma', items: [], deck: [] })),
    ).toEqual({ ok: false, error: 'forbidden-fields' });

    // Nothing was written by any of the failed attempts.
    expect(await getSection('geschenke', '', SECTION.current)).toEqual(GESCHENKE_CURRENT);
    expect(await getSection('geschenke', '', SECTION.meta)).toEqual(GESCHENKE_META);
  });

  it('never creates a key for an empty items list (M1)', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();
    const categoryBefore = service.category();

    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'ghost', items: [] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 0, skipped: 0, contextSwitched: false });
    expect(await getSection('geschenke', '', SECTION.current)).toBeUndefined();
    expect(await getSection('geschenke', '', SECTION.meta)).toBeUndefined();
    expect(service.category()).toBe(categoryBefore); // no switch, no ghost key
  });

  it('imports MTG cards into the active deck (append + name dedup)', async () => {
    await seedMtg();
    const service = createService();
    await service.setCategory('mtg-cards');
    await service.switchKey(DECK); // deterministic: DECK active

    const result = await service.importPaste(
      payload({
        family: 'mtg',
        feature: 'cards',
        key: DECK,
        // Lightning Bolt is already in current → skipped; New Card appends.
        items: ['Lightning Bolt', 'New Card'],
      }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, skipped: 1, contextSwitched: false });
    // The record keeps every other key's list — only DECK's list changed.
    expect(await getSection('mtg', 'cards', SECTION.current)).toEqual({
      [DECK]: ['Sol Ring', 'Counterspell', 'Lightning Bolt', 'Birds of Paradise', 'New Card'],
      [DECK2]: ['Second Deck Card'],
    });
  });

  it('registers a new MTG deck key in the shared deck section', async () => {
    await seedMtg();
    const service = createService();
    await service.setCategory('mtg-cards');

    const result = await service.importPaste(
      payload({ family: 'mtg', feature: 'cards', key: DECK3, items: ['First Card'] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, key: DECK3, contextSwitched: true });
    expect(service.currentKey()).toBe(DECK3);
    expect(await getSection('mtg', '', SECTION.deck)).toEqual({ ...MTG_DECK, [DECK3]: [] });
  });
});

/* ── Paste import: review-fix suite (K1, W1–W3, M1, M3) ────────── */

describe('DataService — paste import review fixes', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    mockFetch();
    await resetDatabase();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function payload(fields: Record<string, unknown>): string {
    return JSON.stringify({ contract: 3, ...fields });
  }

  it('rejects prototype-chain families instead of crashing (K1)', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();
    for (const family of ['__proto__', 'constructor', 'toString']) {
      const result = await service.importPaste(
        payload({ family, key: 'oma', items: [{ name: 'X' }] }),
      );
      expect(result).toEqual({ ok: false, error: 'invalid-payload' });
    }
  });

  it('swipes stand down while an import is queued (W1)', async () => {
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');
    expect(service.decide('like')).toBe(true); // baseline: swipe works
    vi.advanceTimersByTime(400);

    const pending = service.importPaste(
      payload({ family: 'geschenke', key: 'oma', items: [{ id: 'lego', name: 'LEGO' }] }),
    );
    // The import is queued/running — a swipe fired now must stand down
    // (its fire-and-forget persist would race the import's commit).
    expect(service.decide('like')).toBe(false);
    service.undo(); // stands down too — no crash, no stack change

    const result = await pending;
    expect(result.ok && result.imported).toBe(1);
  });

  it('never writes a ghost context entry for an empty import on a new key (M1)', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();

    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'ghost', items: [], groupContext: 'Wer?' }),
    );

    expect(result).toMatchObject({ ok: true, imported: 0, contextSwitched: false });
    expect(await getSection('geschenke', '', SECTION.context)).toBeUndefined();
    expect(await getSection('geschenke', '', SECTION.current)).toBeUndefined();
  });

  it('updates the context of a meta-only person on an empty import (M1)', async () => {
    await putAppState({ seedVersion: MARKER });
    await putSection({
      family: 'geschenke',
      feature: '',
      section: SECTION.meta,
      data: { metaperson: { name: 'Meta Only' } },
    });
    const service = createService();

    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'metaperson', items: [], groupContext: 'Nur Meta' }),
    );

    expect(result).toMatchObject({ ok: true, imported: 0 });
    // The key is KNOWN — it lives in `meta` — so an empty import may update
    // its context (the ghost case above stays a no-op because the key is
    // unknown everywhere). The registration template, not plan.registration,
    // drives this: an items:[] paste has no registration to write.
    expect(await getSection('geschenke', '', SECTION.context)).toEqual({ metaperson: 'Nur Meta' });
    // And it still never invents items or a registration container.
    expect(await getSection('geschenke', '', SECTION.current)).toBeUndefined();
    expect(await getSection('geschenke', '', SECTION.meta)).toEqual({ metaperson: { name: 'Meta Only' } });
  });

  it('self-heals a corrupted (non-array) existing record (M3)', async () => {
    await seedGeschenke();
    await putSection({
      family: 'geschenke',
      feature: '',
      section: SECTION.current,
      data: { oma: 'corrupt-not-an-array' },
    });
    const service = createService();
    await service.setCategory('geschenke');

    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'oma', items: [{ id: 'lego', name: 'LEGO' }] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1 });
    expect(await getSection('geschenke', '', SECTION.current)).toEqual({
      oma: [{ name: 'LEGO', id: 'lego' }],
    });
  });

  it('is a clean no-op when every item is a dupe (M3)', async () => {
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    const result = await service.importPaste(
      payload({ family: 'geschenke', key: 'oma', items: [{ name: 'Puzzle' }] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 0, skipped: 1, contextSwitched: false });
    expect(await getSection('geschenke', '', SECTION.current)).toEqual(GESCHENKE_CURRENT);
  });

  it('serializes two concurrent imports — the second dedups against the first (M3)', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();

    const [first, second] = await Promise.all([
      service.importPaste(
        payload({ family: 'geschenke', key: 'max', items: [{ id: 'a', name: 'A' }] }),
      ),
      service.importPaste(
        payload({
          family: 'geschenke',
          key: 'max',
          items: [
            { id: 'a', name: 'A' }, // dupe of the first import
            { id: 'b', name: 'B' },
          ],
        }),
      ),
    ]);

    expect(first.ok && first.imported).toBe(1);
    expect(second.ok && second.imported).toBe(1);
    expect(second.ok && second.skipped).toBe(1);
    expect(await getSection('geschenke', '', SECTION.current)).toEqual({
      max: [
        { name: 'A', id: 'a' },
        { name: 'B', id: 'b' },
      ],
    });
  });

  it('resets the undo stack on a key switch (K2.4) — undo stays a clean no-op (M3)', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();

    await service.importPaste(
      payload({ family: 'geschenke', key: 'max', items: [{ id: 'a', name: 'A' }] }),
    );

    // The reveal switched the category → fresh session, empty undo stack.
    service.undo(); // must not throw — takes the undoNothing path
    expect(service.state().undoStack).toEqual([]);
  });

  it('imports into the commanders feature (category switch + feature topology, M3)', async () => {
    await seedMtg();
    const service = createService();
    await service.setCategory('mtg-cards');

    const result = await service.importPaste(
      payload({ family: 'mtg', feature: 'commanders', key: DECK, items: ['Atraxa'] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, key: DECK, contextSwitched: true });
    expect(service.category()).toBe('mtg-commanders');
    expect(service.state().feature).toBe('commanders');
    expect(service.currentKey()).toBe(DECK);
    expect(await getSection('mtg', 'commanders', SECTION.current)).toEqual({
      [DECK]: ['Atraxa'],
    });
  });

  it('keeps same-name gifts with distinct ids swipeable and bookable apart (W3/D74)', async () => {
    await putAppState({ seedVersion: MARKER });
    const service = createService();

    const result = await service.importPaste(
      payload({
        family: 'geschenke',
        key: 'max',
        items: [
          { id: 'puzzle-a', name: 'Puzzle' },
          { id: 'puzzle-b', name: 'Puzzle' },
        ],
      }),
    );
    expect(result.ok && result.imported).toBe(2);

    // BOTH items are in the pool — swipe and like both.
    expect(service.total()).toBe(2);
    expect(service.decide('like')).toBe(true); // swipes puzzle-a
    vi.advanceTimersByTime(400);
    expect(service.remaining()).toBe(1);
    expect(service.decide('like')).toBe(true); // swipes puzzle-b
    vi.advanceTimersByTime(400);
    await drainIdb();

    expect(service.liked()).toHaveLength(2);
    expect(await getSection('geschenke', '', SECTION.liked)).toEqual({
      max: [
        { name: 'Puzzle', id: 'puzzle-a' },
        { name: 'Puzzle', id: 'puzzle-b' },
      ],
    });
    // suggested keeps only not-liked gifts — both were liked.
    expect(await getSection('geschenke', '', SECTION.suggested)).toEqual({ max: [] });
  });

  it('stands the reveal down and keeps the commit when the category switches mid-import (W2/M2)', async () => {
    await seedMtg();
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    // Gate the import's commit so the test can switch category mid-task.
    // The first (and only) writeSections call is the import's commit — the
    // seed short-circuits on the marker and nothing else persists here.
    let releaseCommit!: () => void;
    const commitGate = new Promise<void>((resolve) => {
      releaseCommit = resolve;
    });
    let signalReached!: () => void;
    const commitReached = new Promise<void>((resolve) => {
      signalReached = resolve;
    });
    let commitPending = false;
    dbSpy.writeSections.mockImplementation(async (writes: unknown[]) => {
      if (!commitPending) {
        commitPending = true;
        signalReached();
        await commitGate;
      }
      return dbSpy.real!(writes);
    });

    const NEW_DECK = 'https://archidekt.com/decks/99';
    const importPromise = service.importPaste(
      payload({ family: 'mtg', feature: 'cards', key: NEW_DECK, items: ['Atraxa'] }),
    );
    await commitReached; // the import is now paused at its commit
    await service.setCategory('mtg-commanders'); // the user switches mid-import
    releaseCommit(); // let the commit through
    const result = await importPromise;

    // The commit stands (IDB is correct), but the reveal stands down — the
    // user navigated away, so fighting them would be wrong (W2). Because the
    // reveal never runs, no switchKey fires and the stored preference cannot
    // be polluted across families (the W2/M2 bug class) — contextSwitched:
    // false already proves the reveal stood down. (The preference value
    // itself is not asserted: the unit env is node, where storage.ts
    // degrades to no-ops because window.localStorage is absent.)
    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: false });
    expect(service.category()).toBe('mtg-commanders'); // the user's choice wins
    const committed = (await getSection('mtg', 'cards', SECTION.current)) as Record<string, string[]>;
    expect(committed[NEW_DECK]).toEqual(['Atraxa']); // the commit landed
  });

  it('stands the reveal down when the user switches category during its own load (M2 drift branch)', async () => {
    await seedMtg();
    await seedGeschenke();
    const service = createService();
    await service.setCategory('geschenke');

    // The test above switches BEFORE the commit (post-commit guard). This
    // one exercises the recheck AFTER setCategory: setCategory sets the
    // category signal before awaiting load(), so a user switch landing
    // while the reveal's load is in flight wins the signal. Park that load,
    // let the user switch, then wake the load — it wakes into a switched
    // world (superseded, nothing to apply) and the recheck must stand down.
    let releaseLoad!: () => void;
    const loadGate = new Promise<void>((resolve) => {
      releaseLoad = resolve;
    });
    let loadParked!: () => void;
    const loadReached = new Promise<void>((resolve) => {
      loadParked = resolve;
    });
    let loadCalls = 0;
    const realLoad = service.load.bind(service);
    vi.spyOn(service, 'load').mockImplementation(async () => {
      loadCalls += 1;
      if (loadCalls === 1) {
        loadParked(); // the reveal's load (the commit already landed)
        await loadGate;
        return; // superseded while parked — nothing to (re)load
      }
      return realLoad(); // the user's switch loads normally
    });
    const switchKeySpy = vi.spyOn(service, 'switchKey');

    const NEW_DECK = 'https://archidekt.com/decks/77';
    const importPromise = service.importPaste(
      payload({ family: 'mtg', feature: 'cards', key: NEW_DECK, items: ['Atraxa'] }),
    );
    await loadReached; // the reveal is parked inside its load()
    const userSwitch = service.setCategory('geschenke'); // wins the signal
    releaseLoad(); // the parked load wakes; the recheck must stand down
    const result = await importPromise;
    await userSwitch;

    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: false });
    expect(service.category()).toBe('geschenke'); // the user's choice stands
    expect(switchKeySpy).not.toHaveBeenCalled(); // the reveal never switched keys
    const committed = (await getSection('mtg', 'cards', SECTION.current)) as Record<string, string[]>;
    expect(committed[NEW_DECK]).toEqual(['Atraxa']); // the commit landed
  });
});
