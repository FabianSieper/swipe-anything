import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { DataService, JUMP_DELAY_MS, SWIPE_MS, TOAST_MS } from '../../src/app/data/data.service';
import { UiService } from '../../src/app/ui/ui.service';
import { getStoredGroup, setStoredGroup } from '../../src/app/data/storage';
import { STRINGS } from '../../src/app/i18n/strings';
import { AGENT_INSTRUCTIONS } from '../../src/app/data/agent-instructions';
import {
  closeDatabase,
  DB_NAME,
  getSection,
  putSection,
  SECTION,
} from '../../src/app/data/db';
import type { SwipeItem } from '../../src/app/core';

/**
 * DataService unit tests — the generic group space (R7, D86–D91).
 *
 * Pools live in IndexedDB (fake-indexeddb via vitest setupFiles), so tests
 * shape the `app|groups|` sections directly (putSection) and assert
 * persisted state by reading sections back. Items are the generic objects
 * ({name, id?, …}); a group is a free-form KEY ('oma-erika',
 * 'movie-nights', …) and the app remembers the active one (`swipe-group`).
 *
 * Timer trap (design §10 F1-B): fake-indexeddb schedules via `setImmediate`.
 * The DEFAULT `vi.useFakeTimers()` fakes setImmediate too and every IDB
 * operation would hang — so fake timers only fake setTimeout/clearTimeout/Date.
 * Fire-and-forget persists are drained with real setImmediate turns
 * (drainIdb), never with microtask flushes. The describes without timer
 * paths (first-visit) deliberately run with REAL timers — the restriction
 * only matters where fake timers are installed at all.
 */

/**
 * db spies — default: the REAL implementations (pass-through). The
 * persist-failure tests flip writeSections to reject once; the first-visit
 * fail-open test flips readSections. Needed because ESM exports are
 * read-only and cannot be spied on directly. `real`/`realGetSection`/
 * `realReadSections` hold the actual implementations once the mock factory
 * has run — vi.hoisted keeps the holder above the imports, because the
 * factory executes during the import phase (a plain top-level `let` would
 * hit its TDZ).
 */
const dbSpy = vi.hoisted(() => ({
  writeSections: vi.fn(),
  getSection: vi.fn(),
  readSections: vi.fn(),
  real: null as null | ((writes: unknown[]) => Promise<void>),
  realGetSection: null as null | ((...args: unknown[]) => Promise<unknown>),
  realReadSections: null as null | ((...args: unknown[]) => Promise<unknown>),
}));

vi.mock('../../src/app/data/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/app/data/db')>();
  dbSpy.real = actual.writeSections as unknown as (writes: unknown[]) => Promise<void>;
  dbSpy.writeSections.mockImplementation(actual.writeSections);
  dbSpy.realGetSection = actual.getSection as unknown as (
    ...args: unknown[]
  ) => Promise<unknown>;
  dbSpy.getSection.mockImplementation(actual.getSection as never);
  dbSpy.realReadSections = actual.readSections as unknown as (
    ...args: unknown[]
  ) => Promise<unknown>;
  dbSpy.readSections.mockImplementation(actual.readSections as never);
  return {
    ...actual,
    writeSections: dbSpy.writeSections,
    getSection: dbSpy.getSection,
    readSections: dbSpy.readSections,
  };
});

/** Re-arm the pass-throughs before every test (a previous one may have left
 *  a one-shot rejection queued) and reset the call log after. The global
 *  unstub also catches a copy test failing mid-body (its navigator stub
 *  would otherwise leak into the following tests). */
beforeEach(() => {
  dbSpy.writeSections.mockImplementation(dbSpy.real!);
  dbSpy.getSection.mockImplementation(dbSpy.realGetSection as never);
  dbSpy.readSections.mockImplementation(dbSpy.realReadSections as never);
});
afterEach(() => {
  dbSpy.writeSections.mockReset();
  dbSpy.getSection.mockReset();
  dbSpy.readSections.mockReset();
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

/* ── Fixtures: ONE generic group space (R7) ─────────────────────── */

const KEY_A = 'oma-erika';
const KEY_B = 'movie-nights';

/** The standard fixture: two groups, one pre-swiped item on KEY_A. */
const PUZZLE: SwipeItem = { name: 'Puzzle', description: '1000 pieces' };
const CANDLE: SwipeItem = { name: 'Candle' };
const BOOK: SwipeItem = { name: 'Book' };
const FLOWERS: SwipeItem = { name: 'Flowers' };
const MOVIE: SwipeItem = { name: 'Movie Night Pick' };

const CURRENT: Record<string, SwipeItem[]> = {
  [KEY_A]: [PUZZLE, CANDLE, BOOK, FLOWERS],
  [KEY_B]: [MOVIE],
};
const SUGGESTED: Record<string, SwipeItem[]> = { [KEY_A]: [CANDLE], [KEY_B]: [] };
const LIKED: Record<string, SwipeItem[]> = { [KEY_A]: [], [KEY_B]: [] };
const GROUP_CONTEXT: Record<string, string> = {
  [KEY_A]: 'Gifts for Oma Erika — 80th birthday',
  [KEY_B]: 'Movie night picks',
};

interface GroupOverrides {
  current?: Record<string, SwipeItem[]>;
  suggested?: Record<string, SwipeItem[]>;
  liked?: Record<string, SwipeItem[]>;
  groupContext?: Record<string, string>;
}

/** Writes the standard fixture into IDB (per-section overrides allowed). */
async function seedGroups(overrides: GroupOverrides = {}): Promise<void> {
  await putSection({ section: SECTION.current, data: overrides.current ?? CURRENT });
  await putSection({ section: SECTION.suggested, data: overrides.suggested ?? SUGGESTED });
  await putSection({ section: SECTION.liked, data: overrides.liked ?? LIKED });
  await putSection({
    section: SECTION.groupContext,
    data: overrides.groupContext ?? GROUP_CONTEXT,
  });
}

/**
 * storage.ts reads window.localStorage — emulate it (vitest runs node,
 * where the real APIs are absent and the storage layer degrades to no-ops).
 * The fake is installed per describe so the remembered-group assertions are
 * deterministic; without it getStoredGroup() simply returns null.
 */
let fakeStorage: Record<string, string>;

function useFakeWindowStorage(): void {
  fakeStorage = {};
  globalThis.window = {
    localStorage: {
      getItem: (key: string) => fakeStorage[key] ?? null,
      setItem: (key: string, value: string) => {
        fakeStorage[key] = value;
      },
      removeItem: (key: string) => {
        delete fakeStorage[key];
      },
    },
  } as unknown as Window & typeof globalThis;
}

function dropFakeWindowStorage(): void {
  delete (globalThis as { window?: unknown }).window;
}

/** A valid contract-4 payload string. */
function payload(fields: Record<string, unknown>): string {
  return JSON.stringify({ contract: 4, ...fields });
}

/** Flies the current swipe off the stage (SWIPE_MS is the fly-off delay). */
function finishFlyOff(): void {
  vi.advanceTimersByTime(SWIPE_MS + 10);
}

/**
 * Parks the NEXT writeSections call (the first one of a test) on a gate —
 * the race tests switch keys/queue tasks while a commit is paused. Every
 * later call passes straight through to the real implementation.
 */
function gateFirstWriteSections(): { reached: Promise<void>; release: () => void } {
  let release!: () => void;
  let signalReached!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const reached = new Promise<void>((resolve) => {
    signalReached = resolve;
  });
  let pending = false;
  dbSpy.writeSections.mockImplementation(async (writes: unknown[]) => {
    if (!pending) {
      pending = true;
      signalReached();
      await gate;
    }
    return dbSpy.real!(writes);
  });
  return { reached, release };
}

/**
 * Parks the next FOUR getSection calls (one load's section reads) AFTER
 * reading the real values — the data is captured at park time, the
 * delivery waits on the gate. `failOnWake` makes the parked reads reject
 * (the stale-error race). The generation guard under test: a load whose
 * generation went stale while parked must bail before touching state.
 */
function parkSectionReads(options: { failOnWake?: boolean } = {}): {
  readsDone: Promise<void>;
  release: () => void;
  stopParks: () => void;
} {
  const realGetSection = dbSpy.realGetSection as (...args: unknown[]) => Promise<unknown>;
  let releaseGate!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });
  let signalReads!: () => void;
  const readsDone = new Promise<void>((resolve) => {
    signalReads = resolve;
  });
  let parkReads = true;
  let captured = 0;
  dbSpy.getSection.mockImplementation(async (...args: unknown[]) => {
    const value = await realGetSection(...args);
    if (parkReads) {
      captured += 1;
      if (captured === 4) signalReads();
      await gate;
      if (options.failOnWake) throw new Error('stale read failed');
    }
    return value;
  });
  return {
    readsDone,
    release: releaseGate,
    stopParks: () => {
      parkReads = false;
    },
  };
}

/* ── Loading, session and key switching ─────────────────────────── */

describe('DataService — loading, session and key switching', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A); // deterministic: the user's last group
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads the groups, maps the notes and derives the session (suggested excluded)', async () => {
    const service = createService();
    await service.load();

    expect(service.currentKey()).toBe(KEY_A); // the stored group still carries data
    expect(service.state().contextMap).toEqual(GROUP_CONTEXT);
    expect(service.currentCards()).toEqual([PUZZLE, CANDLE, BOOK, FLOWERS]);
    expect(service.suggested()).toEqual([CANDLE]);
    expect(service.liked()).toEqual([]);
    // Identity exclusion: CANDLE (suggested) leaves the pool.
    expect(service.total()).toBe(3);
    expect(service.currentCardName()).toBe('Puzzle');
    expect(service.error()).toBeNull();
    // Every key's list stays in the maps — only the active one is live.
    expect(Object.keys(service.state().currentMap).sort()).toEqual([KEY_A, KEY_B].sort());
  });

  it('excludes by item identity — same-name items with distinct ids stay distinct', async () => {
    const twin: SwipeItem = { name: 'Puzzle', id: 'puzzle-2' };
    await seedGroups({
      current: { [KEY_A]: [PUZZLE, twin], [KEY_B]: [MOVIE] },
      suggested: { [KEY_A]: [{ name: 'Puzzle' }], [KEY_B]: [] },
    });
    const service = createService();
    await service.load();

    // The id-less suggested entry blocks only its identity twin.
    expect(service.total()).toBe(1);
    expect(service.currentCard()!.id).toBe('puzzle-2');
  });

  it('surfaces a load error through the error signal (no group loaded)', async () => {
    await resetDatabase(); // empty database — nothing to load

    const service = createService();
    await service.load();

    expect(service.error()).not.toBeNull();
    expect(service.error()!.title).toBe(STRINGS.overlayTitle);
    expect(service.error()!.message).toContain('agent');
    expect(service.loading()).toBe(false);

    service.dismissError();
    expect(service.error()).toBeNull();
  });

  it('switchKey remembers the key, reloads the group and resets the undo stack', async () => {
    const service = createService();
    await service.load();
    expect(service.decide('like')).toBe(true);
    finishFlyOff();
    expect(service.state().undoStack).toHaveLength(1);

    await service.switchKey(KEY_B);

    expect(service.currentKey()).toBe(KEY_B);
    expect(getStoredGroup()).toBe(KEY_B); // remembered FIRST — the reload lands on it
    expect(service.currentCards()).toEqual([MOVIE]);
    expect(service.currentCardName()).toBe('Movie Night Pick');
    expect(service.state().undoStack).toEqual([]); // the switch reloads — fresh session
  });

  it('switchKey to the active key is a no-op (no reload)', async () => {
    const service = createService();
    await service.load();
    const loadSpy = vi.spyOn(service, 'load');

    await service.switchKey(KEY_A);

    expect(loadSpy).not.toHaveBeenCalled();
    expect(service.currentKey()).toBe(KEY_A);
  });

  it('a stale load bails before touching state (generation guard)', async () => {
    // Park load1's section reads (captured phase-1 data), apply a NEWER
    // load against changed data, then wake load1 — it must notice its
    // generation is stale and leave the newer state alone.
    const park = parkSectionReads();
    const service = createService();
    const first = service.load();
    await park.readsDone; // all four reads captured (phase 1), parked

    // Phase 2: KEY_B is the only data-carrying group — the stored KEY_A
    // (still a candidate via the fixture's suggested entry) must NOT win.
    await putSection({
      section: SECTION.current,
      data: { [KEY_B]: [{ name: 'Phase Two Item' }] },
    });
    await putSection({ section: SECTION.suggested, data: {} });
    park.stopParks();
    const second = service.load();
    await second; // the newer load applies phase 2
    expect(service.currentKey()).toBe(KEY_B);

    park.release();
    await first; // load1 wakes into a stale generation

    expect(service.currentKey()).toBe(KEY_B);
    expect(service.currentCards()).toEqual([{ name: 'Phase Two Item' }]);
    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(false);
  });

  it("a stale load's failure never overwrites the newer load", async () => {
    // Same park dance, but load1's reads REJECT after load2 succeeded —
    // the error path honours the generation guard too (no overlay, no
    // loading-flag flapping over the newer load's state).
    const park = parkSectionReads({ failOnWake: true });
    const service = createService();
    const first = service.load();
    await park.readsDone;

    await putSection({
      section: SECTION.current,
      data: { [KEY_B]: [{ name: 'Phase Two Item' }] },
    });
    await putSection({ section: SECTION.suggested, data: {} }); // KEY_B must win the fallback
    park.stopParks();
    const second = service.load();
    await second;

    park.release();
    await first; // load1's reads reject — but its generation is stale

    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.currentCards()).toEqual([{ name: 'Phase Two Item' }]);
  });
});
/* ── Swipe decisions and undo ───────────────────────────────────── */

describe('DataService — swipe decisions and undo', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('decide("like") advances the session and books suggested + liked', async () => {
    const service = createService();
    await service.load();

    expect(service.decide('like')).toBe(true);

    expect(service.currentCardName()).toBe('Book'); // CANDLE (suggested) was never in the pool
    expect(service.liked()).toEqual([PUZZLE]);
    // The block-list rule (D86): every swipe lands in suggested, a like
    // additionally lands in liked.
    expect(service.suggested()).toEqual([CANDLE, PUZZLE]);
    expect(service.currentCards()).toEqual([CANDLE, BOOK, FLOWERS]);
    expect(service.state().undoStack).toEqual([{ name: 'Puzzle', index: 0 }]);

    finishFlyOff();
    expect(service.animating()).toBe(false);

    await drainIdb();
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual({
      [KEY_A]: [PUZZLE],
      [KEY_B]: [],
    });
  });

  it('decide("nope") books suggested only', async () => {
    const service = createService();
    await service.load();

    expect(service.decide('nope')).toBe(true);

    expect(service.suggested()).toEqual([CANDLE, PUZZLE]);
    expect(service.liked()).toEqual([]);
    finishFlyOff();
    await drainIdb();
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual({
      [KEY_A]: [],
      [KEY_B]: [],
    });
  });

  it('decide prunes the exact swiped copy — duplicate names keep their copies', async () => {
    const bolt = { name: 'Lightning Bolt' };
    const birds = { name: 'Birds of Paradise' };
    await seedGroups({
      current: { [KEY_A]: [bolt, birds, bolt], [KEY_B]: [MOVIE] },
      suggested: { [KEY_A]: [], [KEY_B]: [] },
    });
    const service = createService();
    await service.load();

    service.decide('like'); // swipes the FIRST Lightning Bolt (index 0)

    // Name-based removal would have wiped BOTH copies (review-5 T-1).
    expect(service.currentCards()).toEqual([birds, bolt]);
    expect(service.state().undoStack).toEqual([{ name: 'Lightning Bolt', index: 0 }]);

    finishFlyOff(); // fly-off done — undo is gated while animating
    service.undo();
    expect(service.currentCards()).toEqual([bolt, birds, bolt]);
    await drainIdb(); // undo's persist settles

    // Both persists (swipe, then undo) committed in creation order — the
    // IDB carries the POST-undo state. IDB transactions on one store run in
    // creation order, so a fast swipe→undo cannot stale-overwrite (no
    // chain needed). Reversed order would leave the pruned/liked state.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [bolt, birds, bolt],
      [KEY_B]: [MOVIE],
    });
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual({
      [KEY_A]: [],
      [KEY_B]: [],
    });
  });

  it('undo() restores the item to its original position and clears its bookkeeping', async () => {
    await seedGroups({
      current: { [KEY_A]: [CANDLE, BOOK, PUZZLE, FLOWERS], [KEY_B]: [MOVIE] },
      // CANDLE stays the pre-swiped exclusion; the pool is BOOK, PUZZLE, FLOWERS.
    });
    const service = createService();
    await service.load();

    service.decide('like'); // swipes BOOK — it sits at current index 1
    finishFlyOff();
    service.undo();

    expect(service.currentCardName()).toBe('Book');
    expect(service.currentCards()).toEqual([CANDLE, BOOK, PUZZLE, FLOWERS]);
    expect(service.suggested()).toEqual([CANDLE]);
    expect(service.liked()).toEqual([]);
    expect(service.state().undoStack).toEqual([]);
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.undoToast('Book'));
    await drainIdb();
  });

  it('undo removes the bookkeeping by identity — a same-name twin keeps its entry', async () => {
    const twin: SwipeItem = { name: 'Puzzle', id: 'puzzle-2' };
    await seedGroups({
      current: { [KEY_A]: [PUZZLE, twin], [KEY_B]: [MOVIE] },
      suggested: { [KEY_A]: [], [KEY_B]: [] },
    });
    const service = createService();
    await service.load();

    expect(service.decide('like')).toBe(true); // swipes PUZZLE
    finishFlyOff();
    expect(service.decide('like')).toBe(true); // swipes the twin
    finishFlyOff();
    expect(service.suggested()).toHaveLength(2);
    expect(service.liked()).toHaveLength(2);

    service.undo(); // undoes the TWIN only

    // Name-based cleanup would have wiped BOTH entries (the twins share a
    // display name) — identity cleanup keeps the first twin's bookkeeping.
    expect(service.suggested()).toEqual([PUZZLE]);
    expect(service.liked()).toEqual([PUZZLE]);
    await drainIdb();
  });

  it('undo with an empty stack toasts "nothing to undo"', async () => {
    const service = createService();
    await service.load();

    service.undo();

    expect(service.toasts().at(-1)?.message).toBe(STRINGS.undoNothing);
  });

  it('decide stands down while a fly-off is animating', async () => {
    const service = createService();
    await service.load();

    expect(service.decide('like')).toBe(true);
    expect(service.decide('like')).toBe(false); // mid fly-off — stands down
    expect(service.decide('nope')).toBe(false);
    finishFlyOff();
    expect(service.decide('nope')).toBe(true); // free again
    await drainIdb();
  });

  it('an unknown decision returns false without wedging the session', async () => {
    const service = createService();
    await service.load();

    expect(service.decide('shake' as never)).toBe(false);
    expect(service.state().animating).toBe(false);
    expect(service.currentCardName()).toBe('Puzzle'); // nothing advanced
    expect(service.decide('like')).toBe(true);
    await drainIdb();
  });
});

/* ── Zoom ───────────────────────────────────────────────────────── */

describe('DataService — zoom', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('toggleZoom opens and closes, closeZoom shuts it', async () => {
    const service = createService();
    await service.load();

    service.toggleZoom();
    expect(service.zoomed()).toBe(true);
    service.toggleZoom(); // toggles shut
    expect(service.zoomed()).toBe(false);
    service.toggleZoom();
    service.closeZoom();
    expect(service.zoomed()).toBe(false);
  });

  it('toggleZoom does nothing while the pool is empty', async () => {
    await seedGroups({
      current: { [KEY_A]: [PUZZLE], [KEY_B]: [MOVIE] },
      suggested: { [KEY_A]: [PUZZLE], [KEY_B]: [] }, // everything swiped
    });
    const service = createService();
    await service.load();

    expect(service.isEmpty()).toBe(true);
    service.toggleZoom();
    expect(service.zoomed()).toBe(false);
  });

  it('the fly-off re-zooms the next item when the user had zoomed', async () => {
    const service = createService();
    await service.load();
    service.updateState((s) => ({ ...s, wasZoomed: true }));

    service.decide('like');
    finishFlyOff();

    expect(service.zoomed()).toBe(true); // re-zoomed automatically
    await drainIdb();
  });

  it('auto re-zoom leaves a zoom the user opened during the fly-off alone', async () => {
    const service = createService();
    await service.load();
    service.updateState((s) => ({ ...s, wasZoomed: true }));

    service.decide('like');
    // The user presses Space mid fly-off: the zoom opens by hand.
    service.updateState((s) => ({ ...s, zoomed: true }));
    finishFlyOff();

    // The re-zoom timer must not toggle that manual zoom shut again.
    expect(service.state().zoomed).toBe(true);
    await drainIdb();
  });
});

/* ── Toasts and strings ─────────────────────────────────────────── */

describe('DataService — toasts and strings', () => {
  beforeEach(() => {
    vi.useFakeTimers(FAKE_TIMERS);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('showToast replaces the single slot and auto-dismisses', () => {
    const service = createService();

    service.showToast('first');
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].message).toBe('first');
    const firstId = service.toasts()[0].id;

    service.showToast('second'); // replacement — a fresh id replays the animation
    expect(service.toasts()).toHaveLength(1);
    expect(service.toasts()[0].message).toBe('second');
    expect(service.toasts()[0].id).not.toBe(firstId);

    vi.advanceTimersByTime(2500); // past TOAST_MS (2400)
    expect(service.toasts()).toEqual([]);
  });

  it('the strings signal exposes the ONE English table (D89)', () => {
    const service = createService();
    expect(service.strings()).toBe(STRINGS);
    expect(service.strings().emptySummary(1, 2)).toBe('1 liked · 2 rejected');
  });
});
/* ── First-visit check ──────────────────────────────────────────── */

describe('DataService — first-visit check', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('flags firstVisit=true when no pool carries items', async () => {
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);
  });

  it('flags firstVisit=false when any key carries items in current', async () => {
    await putSection({ section: SECTION.current, data: { [KEY_A]: [PUZZLE] } });
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('flags firstVisit=false when the swipe history carries items (D95)', async () => {
    // Current is drained but suggested/liked hold the swiped cards: the
    // app shows its last stand, NOT the how-to card — the card is due
    // only when NO pool carries an item (§2 item 5, D95).
    await putSection({ section: SECTION.suggested, data: { [KEY_A]: [PUZZLE] } });
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('flags firstVisit=false when only the liked pool carries items (D95)', async () => {
    await putSection({ section: SECTION.liked, data: { [KEY_A]: [PUZZLE] } });
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('fails open to the normal start screen when the check cannot run', async () => {
    // A pool-snapshot read fails mid-boot: the check must not leave the
    // screen in the silent logo-only state — it settles to false so the
    // normal app renders and the load surfaces the real error.
    dbSpy.readSections.mockRejectedValueOnce(new Error('read failed'));
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(false);
  });

  it('the boot check runs once per page load', async () => {
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);
    const reads = dbSpy.readSections.mock.calls.length;

    // The guard settles the flag: a second call re-reads nothing. Data
    // written outside the import path does not flip the flag either —
    // only the boot check and successful paste imports refresh it
    // (design §4.3); the next page load recomputes from the pools.
    await putSection({ section: SECTION.current, data: { [KEY_A]: [PUZZLE] } });
    await service.checkFirstVisit();
    expect(dbSpy.readSections.mock.calls.length).toBe(reads);
    expect(service.firstVisit()).toBe(true);
  });
});

/* ── Persistence (one transaction, failure toasts) ──────────────── */

/**
 * Persistence: one swipe decision is ONE IndexedDB transaction over
 * current+suggested+liked (atomic by construction). Failures surface as
 * toasts; a full browser disk gets the dedicated quota hint.
 */
describe('DataService — persistence (one transaction, failure toasts)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('decide persists current+suggested+liked as ONE write set, merging the active key', async () => {
    const service = createService();
    await service.load();

    service.decide('like');

    // ONE writeSections call carrying all three pool sections …
    expect(dbSpy.writeSections).toHaveBeenCalledTimes(1);
    const writes = dbSpy.writeSections.mock.calls[0][0] as Array<{
      section: string;
      data: Record<string, SwipeItem[]>;
    }>;
    expect(writes.map((w) => w.section).sort()).toEqual([
      SECTION.current,
      SECTION.liked,
      SECTION.suggested,
    ]);
    // … each merging the active key's new list over the FULL maps — the
    // untouched KEY_B lists ride along (a section write replaces the record).
    const currentWrite = writes.find((w) => w.section === SECTION.current)!;
    expect(currentWrite.data).toEqual({
      [KEY_A]: [CANDLE, BOOK, FLOWERS],
      [KEY_B]: [MOVIE],
    });

    await drainIdb();
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [CANDLE, BOOK, FLOWERS],
      [KEY_B]: [MOVIE],
    });
    expect(await getSection<SwipeItem[]>(SECTION.suggested)).toEqual({
      [KEY_A]: [CANDLE, PUZZLE],
      [KEY_B]: [],
    });
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual({
      [KEY_A]: [PUZZLE],
      [KEY_B]: [],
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
    expect(service.toasts()[0].message).toBe(STRINGS.saveFailedQuota);
    // The rejected write changed nothing — the three sections commit
    // together or not at all (the rollback mechanism itself is proven in
    // db.test.ts; this pins the service-level consequence).
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual(CURRENT);
    expect(await getSection<SwipeItem[]>(SECTION.suggested)).toEqual(SUGGESTED);
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual(LIKED);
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

/* ── Picker and empty summary ───────────────────────────────────── */

describe('DataService — picker and empty summary', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lists the candidate keys sorted, with label/meta/initials/active', async () => {
    const service = createService();
    await service.load();

    const items = service.pickerItems();
    expect(items).toHaveLength(2);
    // Sorted by key ('movie-nights' < 'oma-erika'); the active one flagged.
    expect(items.map((i) => i.key)).toEqual([KEY_B, KEY_A]);
    const chip = service.pickerChip();
    expect(chip).toMatchObject({ key: KEY_A, label: KEY_A, active: true, initials: 'O' });
    expect(chip!.meta).toBe(GROUP_CONTEXT[KEY_A]);
    expect(service.pickerVisible()).toBe(true);
  });

  it('hides the picker while a single group carries the data', async () => {
    await seedGroups({
      current: { [KEY_A]: [PUZZLE, CANDLE] },
      suggested: { [KEY_A]: [] },
      liked: { [KEY_A]: [] },
      groupContext: { [KEY_A]: 'Only group' },
    });
    const service = createService();
    await service.load();

    expect(service.pickerItems()).toHaveLength(1);
    expect(service.pickerVisible()).toBe(false); // the common agent case
    expect(service.pickerChip()?.key).toBe(KEY_A);
  });

  it('appends an empty active key behind the sorted candidates', async () => {
    await seedGroups({
      current: { [KEY_A]: [], [KEY_B]: [MOVIE] }, // KEY_A carries nothing
      suggested: {},
      liked: {},
      groupContext: { [KEY_B]: 'Movie night picks' },
    });
    const service = createService();
    await service.load();
    expect(service.currentKey()).toBe(KEY_B); // the data-carrying fallback

    await service.switchKey(KEY_A); // the user picks the empty group

    const items = service.pickerItems();
    expect(items.map((i) => i.key)).toEqual([KEY_B, KEY_A]); // sorted + appended
    expect(items[1]).toMatchObject({ key: KEY_A, active: true, meta: '', initials: 'O' });
  });

  it('truncates the meta stub at ~60 chars with an ellipsis', async () => {
    await seedGroups({ groupContext: { [KEY_A]: 'L'.repeat(70), [KEY_B]: 'short note' } });
    const service = createService();
    await service.load();

    const entryA = service.pickerItems().find((i) => i.key === KEY_A)!;
    expect(entryA.meta).toBe('L'.repeat(60) + '…');
    expect(entryA.meta.length).toBe(61);
    const entryB = service.pickerItems().find((i) => i.key === KEY_B)!;
    expect(entryB.meta).toBe('short note'); // ≤ 60 chars: verbatim
  });

  it('derives initials from the first alphanumeric word — a URL key degrades to H', async () => {
    await seedGroups({
      current: { 'https://ideas.example/movies': [MOVIE] },
      suggested: {},
      liked: {},
      groupContext: {},
    });
    const service = createService();
    await service.load();

    expect(service.currentKey()).toBe('https://ideas.example/movies');
    expect(service.pickerItems()[0]).toMatchObject({
      key: 'https://ideas.example/movies',
      label: 'https://ideas.example/movies', // the key itself stays the label
      initials: 'H', // 'https' is the first word — accepted (plan step 11)
    });
  });

  it('the picker chip is null without an active key', () => {
    const service = createService();
    expect(service.pickerChip()).toBeNull();
  });

  it('emptySummary counts liked vs rejected of the active group', async () => {
    const service = createService();
    await service.load();
    expect(service.emptySummary()).toBe(STRINGS.emptySummary(0, 1)); // CANDLE pre-swiped

    service.decide('like'); // PUZZLE liked → suggested [CANDLE, PUZZLE], liked [PUZZLE]
    finishFlyOff();
    expect(service.emptySummary()).toBe(STRINGS.emptySummary(1, 1));
    await drainIdb();
  });
});
/* ── Paste import (contract 4, R7) ──────────────────────────────── */

describe('DataService — paste import (contract 4)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('imports into a NEW key: registers the context container, switches the view', async () => {
    const service = createService();

    const result = await service.importPaste(
      payload({
        key: 'movie-night-ideas',
        items: [{ id: 'lego', name: 'LEGO' }],
        groupContext: 'Gifts for Max',
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      imported: 1,
      skipped: 0,
      key: 'movie-night-ideas',
      contextSwitched: true,
    });
    expect(service.currentKey()).toBe('movie-night-ideas'); // the reveal switched
    expect(service.currentCards()).toEqual([{ name: 'LEGO', id: 'lego' }]);
    // The commit landed: current list + the registered key note.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      'movie-night-ideas': [{ name: 'LEGO', id: 'lego' }],
    });
    expect(await getSection<string>(SECTION.groupContext)).toEqual({
      'movie-night-ideas': 'Gifts for Max',
    });
  });

  it('registers the context placeholder for a new key without a note', async () => {
    const service = createService();

    const result = await service.importPaste(
      payload({ key: 'brainstorm', items: [{ name: 'Idea One' }] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: true });
    // The key registers through the group-context container even without a
    // note — the empty string keeps the slot honest (adapter contract).
    expect(await getSection<string>(SECTION.groupContext)).toEqual({ brainstorm: '' });
  });

  it('preserves the existing groupContext when the paste omits it, updates it when set (D75)', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();

    // Paste WITHOUT groupContext → the existing note stays.
    const without = await service.importPaste(
      payload({ key: KEY_A, items: [{ id: 'lego', name: 'LEGO' }] }),
    );
    expect(without).toMatchObject({ ok: true, imported: 1, contextSwitched: false });
    expect(await getSection<string>(SECTION.groupContext)).toEqual({ ...GROUP_CONTEXT });

    // Paste WITH groupContext → the note updates (trimmed by the parser).
    const withContext = await service.importPaste(
      payload({
        key: KEY_A,
        items: [{ id: 'buch', name: 'Buch' }],
        groupContext: '  Updated note  ',
      }),
    );
    expect(withContext).toMatchObject({ ok: true, imported: 1 });
    expect(await getSection<string>(SECTION.groupContext)).toEqual({
      [KEY_A]: 'Updated note',
      [KEY_B]: GROUP_CONTEXT[KEY_B],
    });
  });

  it('dedups by identity against the existing key — same name, different id survives', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();

    const result = await service.importPaste(
      payload({
        key: KEY_A,
        // First item: no id → name 'Puzzle' collides with the existing one.
        // Second: id 'puzzle-2' → a DIFFERENT identity, appended.
        items: [{ name: 'Puzzle' }, { id: 'puzzle-2', name: 'Puzzle' }],
      }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1, skipped: 1 });
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [PUZZLE, CANDLE, BOOK, FLOWERS, { name: 'Puzzle', id: 'puzzle-2' }],
      [KEY_B]: [MOVIE],
    });
  });

  it('a swipe right after the import does not clobber the imported items (K2.3)', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();

    const result = await service.importPaste(
      payload({ key: KEY_A, items: [{ id: 'lego', name: 'LEGO' }] }),
    );
    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: false });

    // Swipe immediately — the persist must build on the MERGED state, not
    // on the pre-import one (the clobber window K2.3 closes: the task
    // mirrors the merge into the active lists before the queue lock frees).
    expect(service.decide('like')).toBe(true);
    await drainIdb();

    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [CANDLE, BOOK, FLOWERS, { name: 'LEGO', id: 'lego' }],
      [KEY_B]: [MOVIE],
    });
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual({
      [KEY_A]: [PUZZLE],
      [KEY_B]: [],
    });
    finishFlyOff();
  });

  it('refuses while a fly-off is animating or a load is in flight (busy, K2.5)', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();

    expect(service.decide('like')).toBe(true); // starts the fly-off
    expect(
      await service.importPaste(payload({ key: KEY_A, items: [{ id: 'x', name: 'X' }] })),
    ).toEqual({ ok: false, error: 'busy' });
    finishFlyOff();

    // The loading gate takes the same road — a load mid-flight would race
    // the commit just like a fly-off does.
    service.updateState((s) => ({ ...s, loading: true }));
    expect(
      await service.importPaste(payload({ key: KEY_A, items: [{ id: 'y', name: 'Y' }] })),
    ).toEqual({ ok: false, error: 'busy' });
    service.updateState((s) => ({ ...s, loading: false }));
  });

  it('reports parse errors without touching IDB', async () => {
    await seedGroups();
    const service = createService();

    expect(await service.importPaste('kaputt ohne json')).toEqual({
      ok: false,
      error: 'invalid-json',
    });
    expect(
      await service.importPaste(JSON.stringify({ contract: 3, key: KEY_A, items: [] })),
    ).toEqual({ ok: false, error: 'invalid-payload' });
    // Contract-3 relics + human/privacy-protected fields: ONE code (N11).
    for (const field of ['family', 'feature', 'deck', 'given', 'meta']) {
      expect(
        await service.importPaste(payload({ [field]: 'x', key: KEY_A, items: [] })),
      ).toEqual({ ok: false, error: 'forbidden-fields' });
    }
    // Prototype-chain keys are malformed payloads, not data (W3/D51).
    expect(
      await service.importPaste(payload({ key: '__proto__', items: [{ name: 'X' }] })),
    ).toEqual({ ok: false, error: 'invalid-payload' });
    expect(await service.importPaste(payload({ key: '', items: [] }))).toEqual({
      ok: false,
      error: 'invalid-payload',
    });
    expect(await service.importPaste(payload({ key: KEY_A }))).toEqual({
      ok: false,
      error: 'invalid-payload', // items must be an array
    });

    // Nothing was written by any of the failed attempts.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual(CURRENT);
    expect(await getSection<string>(SECTION.groupContext)).toEqual(GROUP_CONTEXT);
  });

  it('never creates a key for an empty items list — no ghost context either (M1)', async () => {
    const service = createService();

    const result = await service.importPaste(
      payload({ key: 'ghost', items: [], groupContext: 'Who?' }),
    );

    expect(result).toMatchObject({ ok: true, imported: 0, skipped: 0, contextSwitched: false });
    expect(await getSection(SECTION.current)).toBeUndefined();
    expect(await getSection(SECTION.groupContext)).toBeUndefined();
    expect(service.currentKey()).toBeNull(); // no switch, no ghost key
  });

  it('updates the note of a KNOWN key on an empty import', async () => {
    // Known via the pools: the key sits in the current record.
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();

    const known = await service.importPaste(
      payload({ key: KEY_A, items: [], groupContext: 'New note' }),
    );
    expect(known).toMatchObject({ ok: true, imported: 0, skipped: 0, contextSwitched: false });
    expect(await getSection<string>(SECTION.groupContext)).toEqual({
      [KEY_A]: 'New note',
      [KEY_B]: GROUP_CONTEXT[KEY_B],
    });
    // The pools are untouched — the key is known, so only the note moved.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual(CURRENT);

    // Known via the current record alone (empty list, no note yet).
    await resetDatabase();
    await seedGroups({
      current: { [KEY_A]: [], [KEY_B]: [] },
      suggested: {},
      liked: {},
      groupContext: {},
    });
    const emptyLoad = createService();
    await emptyLoad.load(); // empty pools — but the key exists
    await emptyLoad.importPaste(
      payload({ key: KEY_A, items: [], groupContext: 'Registered later' }),
    );
    expect(await getSection<string>(SECTION.groupContext)).toEqual({ [KEY_A]: 'Registered later' });
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({ [KEY_A]: [], [KEY_B]: [] });
  });

  it('self-heals a corrupted (non-array) existing record (M3)', async () => {
    await seedGroups({
      current: { [KEY_A]: 'corrupt-not-an-array' as unknown as SwipeItem[] },
      suggested: {},
      liked: {},
      groupContext: {},
    });
    const service = createService();
    await service.load();

    const result = await service.importPaste(
      payload({ key: KEY_A, items: [{ id: 'lego', name: 'LEGO' }] }),
    );

    expect(result).toMatchObject({ ok: true, imported: 1 });
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [{ name: 'LEGO', id: 'lego' }],
    });
  });

  it('is a clean no-op when every item is a dupe (M3)', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();

    const result = await service.importPaste(
      payload({ key: KEY_A, items: [{ name: 'Puzzle' }] }), // identity dupe of the fixture
    );

    expect(result).toMatchObject({ ok: true, imported: 0, skipped: 1, contextSwitched: false });
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual(CURRENT);
    expect(await getSection<string>(SECTION.groupContext)).toEqual(GROUP_CONTEXT);
  });

  it('serializes two concurrent imports — the second dedups against the first (M3)', async () => {
    const service = createService();

    const [first, second] = await Promise.all([
      service.importPaste(payload({ key: 'max', items: [{ id: 'a', name: 'A' }] })),
      service.importPaste(
        payload({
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
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      max: [
        { name: 'A', id: 'a' },
        { name: 'B', id: 'b' },
      ],
    });
  });

  it('swipes stand down while an import is queued or running (W1)', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();
    expect(service.decide('like')).toBe(true); // baseline: swipe works
    finishFlyOff();

    const pending = service.importPaste(
      payload({ key: KEY_A, items: [{ id: 'lego', name: 'LEGO' }] }),
    );
    // The import is queued/running — a swipe fired now must stand down
    // (its fire-and-forget persist would race the import's commit).
    expect(service.decide('like')).toBe(false);
    const stackBefore = service.state().undoStack;
    service.undo(); // stands down too — no crash, no stack change
    expect(service.state().undoStack).toEqual(stackBefore);

    const result = await pending;
    expect(result.ok && result.imported).toBe(1);
  });

  it('resets the undo stack on the reveal switch (K2.4) — undo stays a clean no-op (M3)', async () => {
    const service = createService();

    await service.importPaste(payload({ key: 'max', items: [{ id: 'a', name: 'A' }] }));

    // The reveal switched the key → fresh session, empty undo stack.
    service.undo(); // must not throw — takes the undoNothing path
    expect(service.state().undoStack).toEqual([]);
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.undoNothing);
  });

  it('stands the mirror/reveal down and keeps the commit when the key switches mid-import (W2)', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();
    const NEW_KEY = 'movie-night-ideas';

    // Gate the import's commit so the test can switch key mid-task. The
    // first (and only) writeSections call is the import's commit — nothing
    // else persists in this test.
    const gate = gateFirstWriteSections();
    const importPromise = service.importPaste(
      payload({ key: NEW_KEY, items: [{ id: 'n', name: 'New' }] }),
    );
    await gate.reached; // the import is now paused at its commit
    await service.switchKey(KEY_B); // the user switches mid-import
    gate.release(); // let the commit through
    const result = await importPromise;

    // The commit stands (IDB is correct), but the mirror/reveal stand down
    // — writing the merge into a DIFFERENT key's state would leak keys
    // through currentMap, and revealing would fight their navigation (W2).
    // The stored preference keeps the user's choice.
    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: false });
    expect(service.currentKey()).toBe(KEY_B); // the user's choice wins
    expect(getStoredGroup()).toBe(KEY_B);
    expect(Object.hasOwn(service.state().currentMap, NEW_KEY)).toBe(false); // no leak
    const committed = await getSection<SwipeItem[]>(SECTION.current);
    expect(committed?.[NEW_KEY]).toEqual([{ name: 'New', id: 'n' }]); // the commit landed
  });

  it("lets a user switch during the reveal's load win — the committed data survives (W2 drift)", async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const service = createService();
    await service.load();
    const NEW_KEY = 'movie-night-ideas';

    // The W2 test above switches BEFORE the commit (post-commit guard).
    // This one lands the switch DURING the reveal's own load: the reveal's
    // switchKey already fired (the outcome reports the switch), but the
    // user's later switch reloads on top — the parked reveal-load wakes
    // into a switched world and must not apply anything over it.
    let releaseLoad!: () => void;
    const loadGate = new Promise<void>((resolve) => {
      releaseLoad = resolve;
    });
    let signalParked!: () => void;
    const loadParked = new Promise<void>((resolve) => {
      signalParked = resolve;
    });
    let loadCalls = 0;
    const realLoad = service.load.bind(service);
    vi.spyOn(service, 'load').mockImplementation(async () => {
      loadCalls += 1;
      if (loadCalls === 1) {
        signalParked(); // the reveal's load (the commit already landed)
        await loadGate;
        return; // superseded while parked — nothing to (re)load
      }
      return realLoad(); // the user's switch loads normally
    });

    const importPromise = service.importPaste(
      payload({ key: NEW_KEY, items: [{ id: 'n', name: 'New' }] }),
    );
    await loadParked; // the reveal is parked inside its load()
    const userSwitch = service.switchKey(KEY_B); // wins the view
    releaseLoad(); // the parked load wakes; the user's state stands
    const result = await importPromise;
    await userSwitch;

    // The switch to the imported key DID fire before the user overrode it —
    // the outcome reports what the task did; the view belongs to the user.
    expect(result).toMatchObject({ ok: true, imported: 1, key: NEW_KEY, contextSwitched: true });
    expect(service.currentKey()).toBe(KEY_B); // the user's choice stands
    expect(service.currentCards()).toEqual([MOVIE]);
    // The commit landed regardless — the next switch back reveals it.
    const committed = await getSection<SwipeItem[]>(SECTION.current);
    expect(committed?.[NEW_KEY]).toEqual([{ name: 'New', id: 'n' }]);
  });

  it('recomputes the first-visit flag after a successful import (design §4.3)', async () => {
    // An empty database (D73 — no seed): the boot check flags the first
    // visit, and a paste fills a pool — the import commit refreshes the
    // flag without a reload, so the start card's transition (design §4.3)
    // can key off the real state.
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);

    const result = await service.importPaste(
      payload({ key: KEY_A, items: [{ id: 'puzzle', name: 'Puzzle' }] }),
    );
    expect(result).toMatchObject({ ok: true, imported: 1 });
    expect(service.firstVisit()).toBe(false);
  });

  it('an empty import keeps the first-visit flag (nothing new landed)', async () => {
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);

    const result = await service.importPaste(payload({ key: KEY_A, items: [] }));
    expect(result).toMatchObject({ ok: true, imported: 0 });
    expect(service.firstVisit()).toBe(true);
  });

  it('recomputes the first-visit flag even when the reveal stands down (W2 path)', async () => {
    // The refresh sits AFTER the commit and BEFORE the W2 key check — a
    // mid-import key switch stands the REVEAL down, but the flag must
    // still recompute. A refactor moving the call behind the stand-down
    // return would silently break the start card's transition.
    const service = createService();
    await service.checkFirstVisit();
    expect(service.firstVisit()).toBe(true);

    // Gate the import's commit so the key switch lands mid-task. The empty
    // DB makes the switch's load fail — switchKey resolves regardless
    // (load() swallows load errors into the error signal).
    const gate = gateFirstWriteSections();
    const importPromise = service.importPaste(
      payload({ key: 'brainstorm', items: [{ id: 'b', name: 'Brain' }] }),
    );
    await gate.reached; // the import is paused at its commit
    await service.switchKey(KEY_B); // the user switches mid-import
    gate.release(); // let the commit through
    const result = await importPromise;

    expect(result).toMatchObject({ ok: true, imported: 1, contextSwitched: false });
    // The commit landed → the flag recomputed even though the reveal stood
    // down: the W2 branch does not skip the refresh.
    expect(service.firstVisit()).toBe(false);
  });
});
/* ── Delete operations (D16/D85) ───────────────────────────────── */

/**
 * The delete UI's service layer: the paste import's discipline (queue,
 * persist-wait, recompute, reload) verified end-to-end through the real
 * IDB. The UiService instance is exposed here because the delete flow's
 * view refresh decides whether the start screen reopens (wipe-all / an
 * emptied space) — the tests assert that decision through the signal.
 */
describe('DataService — delete operations (D16/D85)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** createService, but with the UiService instance exposed (see above). */
  function createServiceWithUi(): { service: DataService; ui: UiService } {
    const ui = new UiService();
    const injector = Injector.create({ providers: [{ provide: UiService, useValue: ui }] });
    const service = runInInjectionContext(injector, () => new DataService());
    return { service, ui };
  }

  it('deleteCurrentKey removes the key everywhere and falls back to the next group', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const { service, ui } = createServiceWithUi();
    await service.load();
    expect(service.currentKey()).toBe(KEY_A);
    ui.dismissModeSelect(); // the user is in the app

    const result = await service.deleteCurrentKey();

    expect(result).toEqual({
      ok: true,
      outcome: { keysRemoved: 1, removed: { current: 4, suggested: 1, liked: 0 }, restored: 0 },
    });
    // IDB: KEY_A is gone from every section; KEY_B survives.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({ [KEY_B]: [MOVIE] });
    expect(await getSection<SwipeItem[]>(SECTION.suggested)).toEqual({ [KEY_B]: [] });
    expect(await getSection<SwipeItem[]>(SECTION.liked)).toEqual({ [KEY_B]: [] });
    expect(await getSection<string>(SECTION.groupContext)).toEqual({
      [KEY_B]: GROUP_CONTEXT[KEY_B],
    });
    // View: the loader fell back to KEY_B; data remains → no reopen.
    expect(service.currentKey()).toBe(KEY_B);
    expect(service.currentCards()).toEqual([MOVIE]);
    expect(ui.modeSelectDismissed()).toBe(true);
    // The stored slot pointed at the deleted key — cleared.
    expect(getStoredGroup()).toBeNull();
  });

  it('deleteCurrentKey of the LAST group returns the app to the how-to', async () => {
    await seedGroups({
      current: { [KEY_A]: [PUZZLE] },
      suggested: {},
      liked: {},
      groupContext: {},
    });
    setStoredGroup(KEY_A);
    const { service, ui } = createServiceWithUi();
    await service.load();
    ui.dismissModeSelect();

    const result = await service.deleteCurrentKey();

    expect(result.ok).toBe(true);
    // The space is empty: the loader has nothing to fall back to, the
    // first-visit flag is true again → the start screen (how-to) takes
    // over instead of stranding the user on the "no group" overlay.
    expect(service.firstVisit()).toBe(true);
    expect(ui.modeSelectDismissed()).toBe(false);
    expect(getStoredGroup()).toBeNull();
  });

  it('keeps the stored group when it points at a DIFFERENT key (stored hygiene)', async () => {
    await seedGroups({
      current: { [KEY_A]: [], [KEY_B]: [MOVIE] }, // KEY_A carries nothing
      suggested: {},
      liked: {},
      groupContext: {},
    });
    setStoredGroup(KEY_A); // stored but empty — not a candidate
    const { service } = createServiceWithUi();
    await service.load();

    // The emptied stored key yields to a data-carrying one …
    expect(service.currentKey()).toBe(KEY_B);
    const result = await service.deleteCurrentKey(); // deletes KEY_B

    expect(result.ok && result.outcome.keysRemoved).toBe(1);
    // … the delete kills the stored group ONLY when it points at the
    // deleted key — KEY_A survives the slot (N7).
    expect(getStoredGroup()).toBe(KEY_A);
  });

  it('resetCurrentProgress moves the swiped items back and reloads the view', async () => {
    await seedGroups({
      current: { [KEY_A]: [{ name: 'Fresh Card' }] },
      suggested: { [KEY_A]: [{ name: 'Swiped One' }, { name: 'Swiped Two' }] },
      liked: { [KEY_A]: [{ name: 'Swiped Two' }] }, // liked stays in suggested (block-list)
      groupContext: {},
    });
    setStoredGroup(KEY_A);
    const { service, ui } = createServiceWithUi();
    await service.load();
    ui.dismissModeSelect();

    const result = await service.resetCurrentProgress();

    expect(result).toEqual({
      ok: true,
      outcome: { keysRemoved: 1, removed: { current: 0, suggested: 2, liked: 1 }, restored: 2 },
    });
    // IDB: the swiped items are back in current ('Swiped Two' deduped —
    // it sat in suggested AND liked), the progress sections are clear.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [{ name: 'Fresh Card' }, { name: 'Swiped One' }, { name: 'Swiped Two' }],
    });
    expect(await getSection(SECTION.suggested)).toEqual({});
    expect(await getSection(SECTION.liked)).toEqual({});
    // View reloaded: the restored items are swipable again; data remains.
    expect(service.currentCards()).toEqual([
      { name: 'Fresh Card' },
      { name: 'Swiped One' },
      { name: 'Swiped Two' },
    ]);
    expect(ui.modeSelectDismissed()).toBe(true);
  });

  it('wipeAll empties every group, clears the stored group and reopens the how-to', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const { service, ui } = createServiceWithUi();
    await service.load();
    ui.dismissModeSelect();

    const result = await service.wipeAll();

    expect(result).toEqual({
      ok: true,
      // Both groups go — the counts sum every pool section.
      outcome: { keysRemoved: 2, removed: { current: 5, suggested: 1, liked: 0 }, restored: 0 },
    });
    // Every section is empty …
    expect(await getSection(SECTION.current)).toEqual({});
    expect(await getSection(SECTION.suggested)).toEqual({});
    expect(await getSection(SECTION.liked)).toEqual({});
    expect(await getSection(SECTION.groupContext)).toEqual({});
    // … the stored group is factory-clean …
    expect(getStoredGroup()).toBeNull();
    // … and the app is home: how-to (every pool empty), start screen up.
    expect(service.firstVisit()).toBe(true);
    expect(ui.modeSelectDismissed()).toBe(false);
  });

  it('refuses the key ops without an active key, and everything while a fly-off animates', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const { service } = createServiceWithUi();
    // No load yet → no active key.
    expect(await service.deleteCurrentKey()).toEqual({ ok: false, error: 'no-key' });
    expect(await service.resetCurrentProgress()).toEqual({ ok: false, error: 'no-key' });
    expect(await service.previewDelete('key')).toBeNull();
    expect(await service.previewDelete('progress')).toBeNull();

    await service.load();
    expect(service.decide('like')).toBe(true); // starts the fly-off
    expect(await service.deleteCurrentKey()).toEqual({ ok: false, error: 'busy' });
    expect(await service.resetCurrentProgress()).toEqual({ ok: false, error: 'busy' });
    expect(await service.wipeAll()).toEqual({ ok: false, error: 'busy' });
    expect(await service.previewDelete('key')).toBeNull();
    finishFlyOff();
  });

  it('previewDelete reports the counts WITHOUT writing — the delete then matches', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const { service } = createServiceWithUi();
    await service.load();

    const preview = await service.previewDelete('key');
    expect(preview).toEqual({
      keysRemoved: 1,
      removed: { current: 4, suggested: 1, liked: 0 },
      restored: 0,
    });
    // Nothing written by the preview …
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual(CURRENT);

    // … and the delete's own outcome carries the same numbers.
    const result = await service.deleteCurrentKey();
    expect(result.ok ? result.outcome : null).toEqual(preview);
  });

  it('previewDelete covers progress and wipe-all too', async () => {
    // A non-overlapping pool for the progress preview: the standard
    // fixture's pre-swiped CANDLE sits in current AND suggested, so its
    // move-back would dedup to zero (restored 0) — this fixture keeps the
    // restored count meaningful.
    await seedGroups({
      current: { [KEY_A]: [{ name: 'Fresh' }], [KEY_B]: [MOVIE] },
      suggested: { [KEY_A]: [{ name: 'Swiped' }], [KEY_B]: [] },
      liked: {},
    });
    setStoredGroup(KEY_A);
    const { service } = createServiceWithUi();
    await service.load();

    expect(await service.previewDelete('progress')).toEqual({
      keysRemoved: 1,
      removed: { current: 0, suggested: 1, liked: 0 },
      restored: 1,
    });
    expect(await service.previewDelete('all')).toEqual({
      keysRemoved: 2,
      removed: { current: 2, suggested: 1, liked: 0 },
      restored: 0,
    });
    // The previews wrote nothing — the pools are untouched.
    expect(await getSection<SwipeItem[]>(SECTION.current)).toEqual({
      [KEY_A]: [{ name: 'Fresh' }],
      [KEY_B]: [MOVIE],
    });
    expect(await getSection<string>(SECTION.groupContext)).toEqual(GROUP_CONTEXT);
  });

  it('an import and a delete serialize through the same queue — no clobber', async () => {
    await seedGroups();
    setStoredGroup(KEY_A);
    const { service } = createServiceWithUi();
    await service.load();

    // Park the import's commit; the delete queued behind it must wait for
    // the queue lock — otherwise its read-modify-write could interleave
    // with the import commit (the delete's snapshot could miss the import,
    // or the import's merge could resurrect deleted data).
    const gate = gateFirstWriteSections();
    const importPromise = service.importPaste(
      payload({ key: KEY_B, items: [{ id: 'extra', name: 'Extra' }] }),
    );
    await gate.reached; // the import is paused at its commit
    const deletePromise = service.deleteCurrentKey(); // captured KEY_A at enqueue
    gate.release();

    const [importResult, deleteResult] = await Promise.all([importPromise, deletePromise]);

    expect(importResult).toMatchObject({ ok: true, imported: 1 });
    expect(deleteResult.ok && deleteResult.outcome.keysRemoved).toBe(1);
    // KEY_A is gone AND the import survived — the delete ran on a snapshot
    // that already carried the import's commit.
    const current = await getSection<SwipeItem[]>(SECTION.current);
    expect(current).toEqual({
      [KEY_B]: [MOVIE, { name: 'Extra', id: 'extra' }],
    });
    expect(service.currentKey()).toBe(KEY_B);
    expect(service.currentCards()).toEqual([MOVIE, { name: 'Extra', id: 'extra' }]);
  });
});
/* ── Copy methods and clipboard ────────────────────────────────── */

describe('DataService — copy methods and clipboard', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Stubs the async clipboard; `text()` returns the single copied text. */
  function stubClipboard(): { text: () => string } {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    return {
      text: () => {
        expect(writeText).toHaveBeenCalledTimes(1);
        return writeText.mock.calls[0][0] as string;
      },
    };
  }

  it('copies a single item in the generic format (<name> per line, D91)', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await service.copyItem(BOOK);

    expect(clipboard.text()).toBe('Book');
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copiedOne('Book'));
  });

  it('copyLikes: empty → toast, filled → names + count toast', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await service.copyLikes(); // nothing liked yet — no clipboard write
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.noLikedToast);

    service.decide('like');
    finishFlyOff();
    await drainIdb();
    await service.copyLikes();

    expect(clipboard.text()).toBe('Puzzle');
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copyToast(1));
  });

  it('copySuggested copies the block-list with a count toast', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await service.copySuggested();

    expect(clipboard.text()).toBe('Candle'); // the fixture's pre-swiped item
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copyToast(1));
  });

  it('empty suggested lists toast instead of copying', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await seedGroups({ suggested: { [KEY_A]: [], [KEY_B]: [] } });
    const service = createService();
    await service.load();

    await service.copySuggested();

    expect(writeText).not.toHaveBeenCalled();
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.noSuggestedToast);
  });

  it('falls back to execCommand when the async clipboard refuses', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    const execCommand = vi.fn().mockReturnValue(true);
    const textarea = { value: '', select: vi.fn() };
    vi.stubGlobal('document', {
      createElement: () => textarea,
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand,
    });
    const service = createService();
    await service.load();

    await service.copyItem(BOOK);

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(textarea.value).toBe('Book');
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copiedOne('Book'));
  });

  it('reports the copy failure when both clipboard paths fail', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    vi.stubGlobal('document', {
      createElement: () => ({ value: '', select: vi.fn() }),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn().mockReturnValue(false),
    });
    const service = createService();
    await service.load();

    await service.copyItem(BOOK);

    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copyFailed);
  });

  it('copyText reports the result without a toast', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const service = createService();

    expect(await service.copyText('hello')).toBe(true);
    expect(service.toasts()).toHaveLength(0);
  });
});

/* ── Agent brief (copyBrief, contract 4) ───────────────────────── */

describe('DataService — agent brief (copyBrief, contract 4)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Stubs the async clipboard; `text()` returns the single copied document. */
  function stubClipboard(): { text: () => string } {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    return {
      text: () => {
        expect(writeText).toHaveBeenCalledTimes(1);
        return writeText.mock.calls[0][0] as string;
      },
    };
  }

  it('copies the contract-4 brief: schema, live lists, the guide, no leaks', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await service.copyBrief();

    const brief = JSON.parse(clipboard.text());
    expect(brief.contract).toBe(4);
    expect(brief.key).toBe(KEY_A);
    expect(brief.instructions).toBe(AGENT_INSTRUCTIONS); // the SSOT rides in full
    // Fixture: 4 current items; CANDLE pre-swiped (suggested).
    expect(brief.unswiped).toEqual([PUZZLE, BOOK, FLOWERS]);
    expect(brief.swiped).toEqual([CANDLE]);
    expect(brief.liked).toEqual([]);
    expect(brief.disliked).toEqual([CANDLE]);
    expect(brief.groupContext).toBe(GROUP_CONTEXT[KEY_A]);
    // The top-level key list is exact — nothing extra can sneak in (D59).
    expect(Object.keys(brief)).toEqual([
      'contract',
      'key',
      'groupContext',
      'instructions',
      'unswiped',
      'swiped',
      'liked',
      'disliked',
    ]);
    // The success toast confirms the copy.
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.briefCopied);
  });

  it('projects items through the import whitelist — unknown fields never ride along', async () => {
    await seedGroups({
      current: {
        [KEY_A]: [{ name: 'Mystery Box', bogus: 'nope', description: '  padded  ' } as SwipeItem],
        [KEY_B]: [MOVIE],
      },
    });
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await service.copyBrief();

    const brief = JSON.parse(clipboard.text());
    expect(brief.unswiped).toEqual([{ name: 'Mystery Box', description: 'padded' }]);
  });

  it('swipe-2 → brief: the lists reflect the two decisions', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    // Session pool: PUZZLE, BOOK, FLOWERS (CANDLE pre-swiped). One like,
    // one nope — the fly-off must land between them (a second decide
    // stands down while animating).
    expect(service.decide('like')).toBe(true);
    finishFlyOff();
    expect(service.decide('nope')).toBe(true);
    await drainIdb();

    await service.copyBrief();

    const brief = JSON.parse(clipboard.text());
    expect(brief.unswiped).toEqual([FLOWERS]);
    // The fixture's pre-swiped CANDLE rides along with the two fresh
    // decisions — the brief reflects the WHOLE live state.
    expect(brief.swiped).toEqual([CANDLE, PUZZLE, BOOK]);
    expect(brief.liked).toEqual([PUZZLE]);
    expect(brief.disliked).toEqual([CANDLE, BOOK]);
  });

  it('reads the group context FRESH from IDB — a note written after the load rides along', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await putSection({
      section: SECTION.groupContext,
      data: { [KEY_A]: 'A note written after the load' },
    });
    await service.copyBrief();

    expect(JSON.parse(clipboard.text()).groupContext).toBe('A note written after the load');
  });

  it('is a no-op without an active key', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    // No load() — no key active, so there is no brief to copy.
    const service = createService();
    await service.copyBrief();
    expect(writeText).not.toHaveBeenCalled();
    expect(service.toasts()).toHaveLength(0);
  });

  it('reports the copy failure when the clipboard refuses', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    // No document stub: the execCommand fallback has nowhere to run (node).
    const service = createService();
    await service.load();

    await service.copyBrief();

    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copyFailed);
  });

  it('still copies when the context read fails — groupContext null, fail open', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    // The one-shot rejection lands on copyBrief's context read (the load's
    // reads already happened). The brief must go out regardless (D79b).
    dbSpy.getSection.mockRejectedValueOnce(new Error('idb down'));
    await service.copyBrief();

    const brief = JSON.parse(clipboard.text());
    expect(brief.groupContext).toBeNull();
    expect(brief.key).toBe(KEY_A);
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.briefCopied);
  });

  it('treats a whitespace-only context as unset (null)', async () => {
    await seedGroups({ groupContext: { [KEY_A]: '   ', [KEY_B]: GROUP_CONTEXT[KEY_B] } });
    const clipboard = stubClipboard();
    const service = createService();
    await service.load();

    await service.copyBrief();

    expect(JSON.parse(clipboard.text()).groupContext).toBeNull();
  });
});

/* ── Ask ChatGPT jump guards (D98/D99) ─────────────────────────── */

describe('DataService — Ask ChatGPT jump guards (D98/D99)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Stubs the async clipboard; `text()` returns the single copied text. */
  function stubClipboard(): { text: () => string } {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    return {
      text: () => {
        expect(writeText).toHaveBeenCalledTimes(1);
        return writeText.mock.calls[0][0] as string;
      },
    };
  }

  it('the panel jump stands down while its list is empty', async () => {
    // KEY_A's liked list is empty in the fixture — the foot anchor is
    // aria-disabled; the service guard is the belt-and-braces behind it.
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.load();
    // D104: the guard reports false — the fill dialog's delayed jump would
    // navigate nowhere (the component consumes the boolean).
    expect(await service.jumpToChatGpt('liked')).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    expect(service.toasts()).toHaveLength(0); // stands down — no toast either
  });

  it('the panel jump stands down without an active group', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    // No load() — activeKey stays null (defensive; the app loads a key
    // before any panel anchor exists).
    const service = createService();
    expect(await service.jumpToChatGpt('liked')).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
    expect(service.toasts()).toHaveLength(0);
  });

  it('the new-group jump needs no key or list (D99)', async () => {
    const clipboard = stubClipboard();
    // No load() either — the start-card jump works before anything exists.
    const service = createService();
    // D104: a landed prompt reports true — the fill dialog opens the tab
    // after its delay (the boolean gates the navigation).
    expect(await service.jumpToChatGpt('new-group')).toBe(true);
    const prompt = clipboard.text();
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
    expect(prompt).toContain('I want to create a new group');
  });

  it('the append-frame jump hands the active group\'s current items (D101)', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load(); // KEY_A is the stored group
    expect(await service.jumpToChatGpt('group')).toBe(true); // D104
    const prompt = clipboard.text();
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
    expect(prompt).toContain('Group key: ' + KEY_A);
    expect(prompt).toContain("The group's items:");
    expect(prompt).toContain('Puzzle');
    expect(prompt).toContain('Flowers');
    // P3: the group note stays brief-only — it never rides along.
    expect(prompt).not.toContain('80th birthday');
  });
});

/* ── The drained jump (D102) ───────────────────────────────────── */

describe('DataService — the drained jump (D102)', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    // KEY_A is fully swiped: empty pool, swiped + liked lists carry items —
    // the drained state. KEY_B stays data-free in BOTH maps, so KEY_A is the
    // only picker candidate and the stored group wins (candidateKeys counts
    // filled current/suggested lists only).
    await seedGroups({
      current: { [KEY_A]: [], [KEY_B]: [] },
      suggested: { [KEY_A]: [PUZZLE], [KEY_B]: [] },
      liked: { [KEY_A]: [FLOWERS], [KEY_B]: [] },
    });
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Stubs the async clipboard; `text()` returns the single copied text. */
  function stubClipboard(): { text: () => string } {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    return {
      text: () => {
        expect(writeText).toHaveBeenCalledTimes(1);
        return writeText.mock.calls[0][0] as string;
      },
    };
  }

  it('the drained jump hands the swiped list and the liked subset (D102)', async () => {
    const clipboard = stubClipboard();
    const service = createService();
    await service.load(); // KEY_A is the stored group
    expect(await service.jumpToChatGpt('drained')).toBe(true); // D104
    const prompt = clipboard.text();
    expect(prompt.startsWith(AGENT_INSTRUCTIONS)).toBe(true);
    expect(prompt).toContain('Group key: ' + KEY_A);
    expect(prompt).toContain('The group has been swiped through completely');
    expect(prompt).toContain("The user's swiped items:\nPuzzle");
    expect(prompt).toContain("The user's liked items:\nFlowers");
    expect(prompt).toContain('orient future suggestions toward them');
    // The group heading never rides in — drained names its own sections.
    expect(prompt).not.toContain("The group's items:");
    // P3: the group note stays brief-only — it never rides along.
    expect(prompt).not.toContain('80th birthday');
  });

  it('the drained jump stands down when the swiped list is empty (defensive)', async () => {
    // KEY_A carries nothing at all — KEY_B's filled pool wins the fallback,
    // and KEY_B's swiped list is empty: the belt-and-braces guard fires.
    await seedGroups({
      current: { [KEY_A]: [], [KEY_B]: [MOVIE] },
      suggested: { [KEY_A]: [], [KEY_B]: [] },
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.load();
    expect(await service.jumpToChatGpt('drained')).toBe(false); // D104 guard
    expect(writeText).not.toHaveBeenCalled();
    expect(service.toasts()).toHaveLength(0); // stands down — no toast either
  });

  it('the drained jump stands down without an active group', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    // No load() — activeKey stays null (defensive; the append frame only
    // emits drained once a group exists — without one it emits new-group).
    const service = createService();
    expect(await service.jumpToChatGpt('drained')).toBe(false); // D104 guard
    expect(writeText).not.toHaveBeenCalled();
    expect(service.toasts()).toHaveLength(0);
  });

  it('reports the copy failure when the clipboard refuses (D104)', async () => {
    // Both clipboard paths fail: the jump reports false, so the fill dialog's
    // delayed navigation never fires — the toast degrades honestly instead
    // (no progress bar over a tab that never opens).
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    vi.stubGlobal('document', {
      createElement: () => ({ value: '', select: vi.fn() }),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn().mockReturnValue(false),
    });
    const service = createService();
    await service.load();
    expect(await service.jumpToChatGpt('drained')).toBe(false);
    expect(service.toasts().at(-1)?.message).toBe(STRINGS.copyFailed);
  });
});

/* ── The delayed jump's progress-bar flag (D104) ──────────────────── */

describe("DataService — the delayed jump's progress bar (D104)", () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE_TIMERS);
    useFakeWindowStorage();
    await resetDatabase();
    await seedGroups();
    setStoredGroup(KEY_A);
  });

  afterEach(() => {
    dropFakeWindowStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('the delayed copy marks its success toast with the progress span', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.load(); // KEY_A is the stored group

    // The fill dialog passes JUMP_DELAY_MS — the toast carries the bar's
    // span so the hand-off is perceived before the tab opens.
    expect(await service.jumpToChatGpt('group', JUMP_DELAY_MS)).toBe(true);
    const toast = service.toasts().at(-1);
    expect(toast?.message).toBe(STRINGS.jumpCopied);
    expect(toast?.progressMs).toBe(JUMP_DELAY_MS);
  });

  it('the failure toast stays plain — no bar over a tab that never opens', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    vi.stubGlobal('document', {
      createElement: () => ({ value: '', select: vi.fn() }),
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn().mockReturnValue(false),
    });
    const service = createService();
    await service.load();

    // The flag rides ONLY on success — the degradation is the plain toast.
    expect(await service.jumpToChatGpt('group', JUMP_DELAY_MS)).toBe(false);
    const toast = service.toasts().at(-1);
    expect(toast?.message).toBe(STRINGS.copyFailed);
    expect(toast?.progressMs).toBeUndefined();
  });

  it('the panel jumps carry no progress span — they navigate natively', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const service = createService();
    await service.load();

    // No flag: the anchor's native navigation opens the tab at once.
    expect(await service.jumpToChatGpt('group')).toBe(true);
    expect(service.toasts().at(-1)?.progressMs).toBeUndefined();
  });

  it('the jump delay stays below the toast lifetime — the toast outlives the hand-off', () => {
    // Coupling pin: a delay past TOAST_MS would let the toast vanish BEFORE
    // the tab opens — the progress bar's story would end mid-sentence.
    expect(JUMP_DELAY_MS).toBeLessThan(TOAST_MS);
  });
});