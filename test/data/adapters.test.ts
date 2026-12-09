/**
 * genericAdapter unit tests (R7, D86): the single data-operation adapter.
 *
 * The family adapters are gone — ONE generic item model, so ONE adapter
 * translates the plain AppView (the object projection of the app state)
 * into IndexedDB section writes. No IndexedDB here: the adapter is pure —
 * it only builds the write records; the transaction lives in db.ts and
 * the orchestration in data.service.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { genericAdapter, type AppView } from '../../src/app/data/adapter';
import { SECTION } from '../../src/app/data/db';

/** Builds an empty AppView, overridden per test. */
function appView(overrides: Partial<AppView> = {}): AppView {
  return {
    activeKey: null,
    currentMap: {},
    suggestedMap: {},
    likedMap: {},
    currentCards: [],
    suggested: [],
    liked: [],
    ...overrides,
  };
}

describe('genericAdapter.buildWrites', () => {
  it('returns no writes without an active key', () => {
    // Never a write with empty data — that would wipe a section record.
    expect(genericAdapter.buildWrites(appView())).toEqual([]);
  });

  it('writes the active key lists, merging over the existing maps', () => {
    const app = appView({
      activeKey: 'oma',
      currentCards: [{ name: 'Puzzle' }],
      suggested: [{ name: 'Candle' }],
      liked: [{ name: 'Flowers' }],
      currentMap: { ben: [{ name: 'Kept current' }] },
      suggestedMap: { ben: [{ name: 'Kept' }] },
      likedMap: { ben: [{ name: 'Kept liked' }] },
    });
    // Section writes replace whole records: without the merge, every
    // persist would wipe every other key's list.
    expect(genericAdapter.buildWrites(app)).toEqual([
      { section: SECTION.suggested, data: { ben: [{ name: 'Kept' }], oma: [{ name: 'Candle' }] } },
      { section: SECTION.liked, data: { ben: [{ name: 'Kept liked' }], oma: [{ name: 'Flowers' }] } },
      { section: SECTION.current, data: { ben: [{ name: 'Kept current' }], oma: [{ name: 'Puzzle' }] } },
    ]);
  });

  it('copies the maps — the input view is never mutated', () => {
    const suggestedMap = { ben: [{ name: 'Kept' }] };
    const app = appView({
      activeKey: 'oma',
      suggested: [{ name: 'Candle' }],
      suggestedMap,
    });
    const writes = genericAdapter.buildWrites(app);
    // The merge must be a spread copy: mutating the caller's map would
    // corrupt the live state the UI renders from.
    expect(Object.keys(suggestedMap)).toEqual(['ben']);
    const write = writes.find((w) => w.section === SECTION.suggested);
    expect(write?.data).not.toBe(suggestedMap);
    expect(write?.data).toEqual({ ben: [{ name: 'Kept' }], oma: [{ name: 'Candle' }] });
  });

  it('writes exactly the three pool sections, once each', () => {
    const writes = genericAdapter.buildWrites(appView({ activeKey: 'oma' }));
    expect(writes).toHaveLength(3);
    expect(writes.map((w) => w.section).sort()).toEqual(
      [SECTION.current, SECTION.suggested, SECTION.liked].sort(),
    );
  });

  it('writes the active key even when its lists are empty', () => {
    // An active key always persists all three lists — empty arrays are a
    // legitimate state (everything swiped), unlike the no-key case.
    const writes = genericAdapter.buildWrites(appView({ activeKey: 'oma' }));
    for (const write of writes) {
      expect(write.data).toEqual({ oma: [] });
    }
  });

  it('keeps liked items in suggested (full block-list semantics, D86)', () => {
    const app = appView({
      activeKey: 'oma',
      suggested: [{ name: 'A' }, { name: 'B' }],
      liked: [{ name: 'B' }],
    });
    const writes = genericAdapter.buildWrites(app);
    expect(writes.find((w) => w.section === SECTION.suggested)?.data).toEqual({
      oma: [{ name: 'A' }, { name: 'B' }],
    });
  });
});

describe('genericAdapter.importRegistration', () => {
  it('registers a new key with a single groupContext write', () => {
    // The group-context container registers the key (the import's items
    // fill `current` via the service's merge write); the template carries
    // a SINGLE-key map — the caller merges it into the existing record.
    expect(genericAdapter.importRegistration('oma-erika')).toEqual([
      { section: SECTION.groupContext, data: { 'oma-erika': '' } },
    ]);
  });
});

describe('genericAdapter.deleteScopes', () => {
  it('covers the three pool sections plus the group note', () => {
    // One key-delete covers everything of a group — the section vocabulary
    // lives in this one place.
    expect(genericAdapter.deleteScopes()).toEqual([
      SECTION.current,
      SECTION.suggested,
      SECTION.liked,
      SECTION.groupContext,
    ]);
  });
});