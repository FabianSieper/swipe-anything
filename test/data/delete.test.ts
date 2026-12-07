/**
 * delete.ts — the delete core's unit tests (D16/D85 semantics).
 *
 * Runs against fake-indexeddb (wired via vitest setupFiles). The scopes
 * come from the REAL adapters, so the tests pin both the core's
 * semantics and the families' delete-scope contracts (D30): the MTG key
 * delete covers both features + the shared lists in one call, the
 * progress reset is move-back-first with identity dedup, unknown keys
 * are idempotent no-ops, and nothing outside the sections store is ever
 * touched.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DB_NAME,
  closeDatabase,
  getAsset,
  getSection,
  putAsset,
  putSection,
} from '../../src/app/data/db';
import { deleteKeys, resetProgress } from '../../src/app/data/delete';
import { mtgAdapter } from '../../src/app/data/mtg-adapter';
import { geschenkeAdapter } from '../../src/app/data/geschenke-adapter';

/** The real scope contracts under test (D30). */
const MTG_SCOPES = mtgAdapter.deleteScopes();
const GES_SCOPES = geschenkeAdapter.deleteScopes();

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

beforeEach(resetDatabase);

function seed(family: string, feature: string, section: string, data: Record<string, unknown>): Promise<void> {
  return putSection({ family, feature, section, data });
}

describe('deleteKeys', () => {
  it('removes one MTG key from both features AND the shared sections in one call', async () => {
    await seed('mtg', 'cards', 'current', { K1: ['a', 'b'], K2: ['c'] });
    await seed('mtg', 'cards', 'suggested', { K1: ['a'] });
    await seed('mtg', 'cards', 'liked', { K1: [] });
    await seed('mtg', 'commanders', 'current', { K1: ['d'] });
    await seed('mtg', '', 'deck', { K1: [], K2: [] });
    await seed('mtg', '', 'meta', { K1: { name: 'x' } });
    await seed('mtg', '', 'context', { K1: 'ctx' });

    const outcome = await deleteKeys('mtg', MTG_SCOPES, 'K1');

    expect(outcome.keysRemoved).toBe(1);
    expect(outcome.removed).toEqual({ current: 3, suggested: 1, liked: 0 });
    expect(outcome.restored).toBe(0);
    // K1 is gone everywhere; K2 survives; records stay (empty, not deleted).
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K2: ['c'] });
    expect(await getSection('mtg', 'cards', 'suggested')).toEqual({});
    expect(await getSection('mtg', 'cards', 'liked')).toEqual({});
    expect(await getSection('mtg', 'commanders', 'current')).toEqual({});
    expect(await getSection('mtg', '', 'deck')).toEqual({ K2: [] });
    expect(await getSection('mtg', '', 'meta')).toEqual({});
    expect(await getSection('mtg', '', 'context')).toEqual({});
  });

  it('removes one geschenke person from every section of the family', async () => {
    await seed('geschenke', '', 'current', { p: [{ name: 'x' }] });
    await seed('geschenke', '', 'suggested', { p: [{ name: 'y' }] });
    await seed('geschenke', '', 'liked', { p: [{ name: 'z' }] });
    await seed('geschenke', '', 'given', { p: [{ name: 'g' }] });
    await seed('geschenke', '', 'meta', { p: { name: 'P' } });
    await seed('geschenke', '', 'context', { p: 'ctx' });

    const outcome = await deleteKeys('geschenke', GES_SCOPES, 'p');

    expect(outcome.keysRemoved).toBe(1);
    // given/meta/context are keyed containers, not pools — no item count.
    expect(outcome.removed).toEqual({ current: 1, suggested: 1, liked: 1 });
    expect(await getSection('geschenke', '', 'current')).toEqual({});
    expect(await getSection('geschenke', '', 'suggested')).toEqual({});
    expect(await getSection('geschenke', '', 'liked')).toEqual({});
    expect(await getSection('geschenke', '', 'given')).toEqual({});
    expect(await getSection('geschenke', '', 'meta')).toEqual({});
    expect(await getSection('geschenke', '', 'context')).toEqual({});
  });

  it('treats an unknown key as an idempotent no-op (zero counts, nothing written)', async () => {
    await seed('mtg', 'cards', 'current', { K2: ['c'] });

    const outcome = await deleteKeys('mtg', MTG_SCOPES, 'nope');

    expect(outcome).toEqual({
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    });
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K2: ['c'] });
    // A delete never CREATES a section that was never written.
    expect(await getSection('mtg', 'cards', 'liked')).toBeUndefined();
  });

  it('wipes every key of the family when the key is null (whole-category wipe)', async () => {
    await seed('mtg', 'cards', 'current', { K1: ['a'], K2: ['b'] });
    await seed('mtg', 'commanders', 'current', { K1: ['c'] });
    await seed('mtg', '', 'deck', { K1: [], K2: [] });

    const outcome = await deleteKeys('mtg', MTG_SCOPES, null);

    expect(outcome.keysRemoved).toBe(2);
    expect(outcome.removed.current).toBe(3);
    expect(await getSection('mtg', 'cards', 'current')).toEqual({});
    expect(await getSection('mtg', 'commanders', 'current')).toEqual({});
    expect(await getSection('mtg', '', 'deck')).toEqual({});
  });

  it('wipes every geschenke person (null key) including given/meta/context', async () => {
    await seed('geschenke', '', 'current', { p1: [{ name: 'x' }], p2: [{ name: 'y' }] });
    await seed('geschenke', '', 'liked', { p1: [{ name: 'z' }] });
    await seed('geschenke', '', 'given', { p1: [{ name: 'g' }] });
    await seed('geschenke', '', 'meta', { p1: { name: 'P' }, p2: { name: 'Q' } });
    await seed('geschenke', '', 'context', { p1: 'ctx' });

    const outcome = await deleteKeys('geschenke', GES_SCOPES, null);

    expect(outcome.keysRemoved).toBe(2);
    expect(outcome.removed).toEqual({ current: 2, suggested: 0, liked: 1 });
    expect(await getSection('geschenke', '', 'current')).toEqual({});
    expect(await getSection('geschenke', '', 'liked')).toEqual({});
    expect(await getSection('geschenke', '', 'given')).toEqual({});
    expect(await getSection('geschenke', '', 'meta')).toEqual({});
    expect(await getSection('geschenke', '', 'context')).toEqual({});
  });

  it('never touches the other family', async () => {
    await seed('mtg', 'cards', 'current', { K1: ['a'] });
    await seed('geschenke', '', 'current', { p: [{ name: 'x' }] });

    await deleteKeys('mtg', MTG_SCOPES, null);

    expect(await getSection('geschenke', '', 'current')).toEqual({ p: [{ name: 'x' }] });
  });

  it('keeps the assets store untouched (wipeAll keeps image assets — old §6.7)', async () => {
    await putAsset('asset-1', new Blob(['x']), 'image/png');
    await seed('mtg', 'cards', 'current', { K1: ['a'] });

    await deleteKeys('mtg', MTG_SCOPES, null);

    expect(await getAsset('asset-1')).toBeDefined();
  });

  it('treats a prototype-chain key (__proto__) as an ordinary unknown key', async () => {
    // Carried from the old agent-management spec: a key like '__proto__'
    // must delete nothing and corrupt nothing — Object.hasOwn guards make
    // it behave exactly like any other never-seen key.
    await seed('mtg', 'cards', 'current', { K1: ['a'] });
    await seed('mtg', 'cards', 'suggested', { K1: ['b'] });

    const outcome = await deleteKeys('mtg', MTG_SCOPES, '__proto__');

    expect(outcome.keysRemoved).toBe(0);
    expect(outcome.removed).toEqual({ current: 0, suggested: 0, liked: 0 });
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K1: ['a'] });
    expect(await getSection('mtg', 'cards', 'suggested')).toEqual({ K1: ['b'] });
  });
});

describe('resetProgress', () => {
  it('moves swiped items back into current BEFORE clearing (MTG: liked stays in suggested — deduped)', async () => {
    await seed('mtg', 'cards', 'current', { K1: ['Fresh Card'] });
    await seed('mtg', 'cards', 'suggested', { K1: ['Swiped One', 'Swiped Two', 'Liked Card'] });
    await seed('mtg', 'cards', 'liked', { K1: ['Liked Card'] });

    const outcome = await resetProgress('mtg', MTG_SCOPES, mtgAdapter.importDedupKey, 'K1');

    expect(outcome.restored).toBe(3);
    expect(outcome.removed).toEqual({ current: 0, suggested: 3, liked: 1 });
    expect(outcome.keysRemoved).toBe(1);
    // Append order: the pool keeps its items, the restored ones follow
    // (suggested first, liked second — the original pre-swipe order is
    // not recoverable). 'Liked Card' appears once despite both sections.
    expect(await getSection('mtg', 'cards', 'current')).toEqual({
      K1: ['Fresh Card', 'Swiped One', 'Swiped Two', 'Liked Card'],
    });
    expect(await getSection('mtg', 'cards', 'suggested')).toEqual({});
    expect(await getSection('mtg', 'cards', 'liked')).toEqual({});
  });

  it('dedups against items current already carries (the undo case) — case-insensitively', async () => {
    await seed('mtg', 'cards', 'current', { K1: ['Black Lotus', 'fresh'] });
    await seed('mtg', 'cards', 'suggested', { K1: ['black lotus', 'Ancestral Recall'] });
    await seed('mtg', 'cards', 'liked', { K1: [] });

    const outcome = await resetProgress('mtg', MTG_SCOPES, mtgAdapter.importDedupKey, 'K1');

    // 'black lotus' normalizes to the identity current already has.
    expect(outcome.restored).toBe(1);
    expect(await getSection('mtg', 'cards', 'current')).toEqual({
      K1: ['Black Lotus', 'fresh', 'Ancestral Recall'],
    });
  });

  it('scopes to the key: other keys keep their progress', async () => {
    await seed('mtg', 'cards', 'current', { K1: [], K2: ['keep'] });
    await seed('mtg', 'cards', 'suggested', { K1: ['a'], K2: ['b'] });
    await seed('mtg', 'cards', 'liked', { K1: [] });

    const outcome = await resetProgress('mtg', MTG_SCOPES, mtgAdapter.importDedupKey, 'K1');

    expect(outcome.keysRemoved).toBe(1);
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K1: ['a'], K2: ['keep'] });
    expect(await getSection('mtg', 'cards', 'suggested')).toEqual({ K2: ['b'] });
    expect(await getSection('mtg', 'cards', 'liked')).toEqual({});
  });

  it('resets the whole family when the key is null — each MTG feature independently', async () => {
    await seed('mtg', 'cards', 'suggested', { K1: ['a'] });
    await seed('mtg', 'commanders', 'suggested', { K2: ['b'] });

    const outcome = await resetProgress('mtg', MTG_SCOPES, mtgAdapter.importDedupKey, null);

    expect(outcome.restored).toBe(2);
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K1: ['a'] });
    expect(await getSection('mtg', 'commanders', 'current')).toEqual({ K2: ['b'] });
    expect(await getSection('mtg', 'cards', 'suggested')).toEqual({});
    expect(await getSection('mtg', 'commanders', 'suggested')).toEqual({});
  });

  it('is a clean no-op when nothing was swiped', async () => {
    await seed('mtg', 'cards', 'current', { K1: ['a'] });

    const outcome = await resetProgress('mtg', MTG_SCOPES, mtgAdapter.importDedupKey, null);

    expect(outcome).toEqual({
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    });
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K1: ['a'] });
  });

  it('honors the geschenke identity (D74/W3): same name with distinct ids stays distinct, an exact dupe collapses', async () => {
    await seed('geschenke', '', 'current', { p: [] });
    await seed('geschenke', '', 'suggested', {
      p: [
        { name: 'Tasse', id: 'a' },
        { name: 'Tasse', id: 'b' },
        { name: 'Tasse', id: 'a' }, // same identity as the first — collapses
      ],
    });
    await seed('geschenke', '', 'liked', { p: [] });

    const outcome = await resetProgress('geschenke', GES_SCOPES, geschenkeAdapter.importDedupKey, 'p');

    expect(outcome.restored).toBe(2);
    const current = await getSection<{ name: string; id?: string }[]>('geschenke', '', 'current');
    expect(current?.['p']).toEqual([
      { name: 'Tasse', id: 'a' },
      { name: 'Tasse', id: 'b' },
    ]);
  });

  it('never materializes a progress section that was never written (suggested-only key)', async () => {
    // The no-create invariant holds for resetProgress too: the restore
    // creates `current` (that IS the point), but a `liked` record that
    // was never written stays unwritten — no empty {} records.
    await seed('mtg', 'cards', 'suggested', { K1: ['a'] });

    const outcome = await resetProgress('mtg', MTG_SCOPES, mtgAdapter.importDedupKey, 'K1');

    expect(outcome.restored).toBe(1);
    expect(outcome.keysRemoved).toBe(1);
    expect(await getSection('mtg', 'cards', 'current')).toEqual({ K1: ['a'] });
    expect(await getSection('mtg', 'cards', 'liked')).toBeUndefined();
    expect(await getSection('mtg', 'cards', 'suggested')).toEqual({});
  });

  it('resets progress for every geschenke person (null key) — a key with only progress gains a current entry', async () => {
    await seed('geschenke', '', 'current', { p1: [{ name: 'keep' }] });
    await seed('geschenke', '', 'suggested', {
      p1: [{ name: 'a' }],
      p2: [{ name: 'b', id: 'x' }], // p2 has no current entry at all
    });

    const outcome = await resetProgress('geschenke', GES_SCOPES, geschenkeAdapter.importDedupKey, null);

    expect(outcome.restored).toBe(2);
    // p1: the pool keeps its item, the restored one follows; p2: the
    // move-back CREATES its current entry (that is the point of a reset).
    expect(await getSection('geschenke', '', 'current')).toEqual({
      p1: [{ name: 'keep' }, { name: 'a' }],
      p2: [{ name: 'b', id: 'x' }],
    });
    expect(await getSection('geschenke', '', 'suggested')).toEqual({});
  });

  it('treats a prototype-chain key (__proto__) as an ordinary unknown key', async () => {
    await seed('geschenke', '', 'suggested', { p: [{ name: 'a' }] });

    const outcome = await resetProgress('geschenke', GES_SCOPES, geschenkeAdapter.importDedupKey, '__proto__');

    expect(outcome).toEqual({
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    });
    expect(await getSection('geschenke', '', 'suggested')).toEqual({ p: [{ name: 'a' }] });
  });
});