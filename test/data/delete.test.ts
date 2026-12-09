/**
 * delete.ts — the delete core's unit tests (D16/D85 semantics, R7 group space).
 *
 * Runs against fake-indexeddb (wired via vitest setupFiles). The scopes
 * come from the REAL generic adapter, so the tests pin both the core's
 * semantics and the delete-scope contract: one key-delete covers the pool
 * trio plus the group note in one call, the progress reset is
 * move-back-first with identity dedup, unknown keys are idempotent no-ops,
 * and nothing outside the sections store is ever touched.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DB_NAME,
  SECTION,
  closeDatabase,
  getSection,
  putSection,
} from '../../src/app/data/db';
import { genericAdapter } from '../../src/app/data/adapter';
import {
  countKeyDeletion,
  countProgressReset,
  deleteKeys,
  itemsRemoved,
  resetProgress,
} from '../../src/app/data/delete';
import type { DeleteOp, DeleteOutcome } from '../../src/app/data/delete';

/** The real scope contract under test: pool trio + the group note (D86). */
const SCOPES = genericAdapter.deleteScopes();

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

/** Seeds one section record under the generic group space. */
function seed(section: string, data: Record<string, unknown>): Promise<void> {
  return putSection({ section, data });
}

describe('DeleteOp', () => {
  it('is exactly key | progress | all — the category op is gone with the families (D86)', () => {
    const ops: DeleteOp[] = ['key', 'progress', 'all'];
    expect(ops).toEqual(['key', 'progress', 'all']);
  });
});

describe('deleteKeys', () => {
  it('removes one key from the pool sections AND the group note in one call', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }, { name: 'b' }], K2: [{ name: 'c' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'a' }] });
    await seed(SECTION.liked, { K1: [] });
    await seed(SECTION.groupContext, { K1: 'ctx' });

    const outcome = await deleteKeys(SCOPES, 'K1');

    expect(outcome.keysRemoved).toBe(1);
    // The pool trio counts items; the group note is a keyed container, not
    // a pool — its key vanishes without a count.
    expect(outcome.removed).toEqual({ current: 2, suggested: 1, liked: 0 });
    expect(outcome.restored).toBe(0);
    // K1 is gone everywhere; K2 survives; records stay (empty, not deleted).
    expect(await getSection(SECTION.current)).toEqual({ K2: [{ name: 'c' }] });
    expect(await getSection(SECTION.suggested)).toEqual({});
    expect(await getSection(SECTION.liked)).toEqual({});
    expect(await getSection(SECTION.groupContext)).toEqual({});
  });

  it('removes a key from exactly the sections that carry it', async () => {
    await seed(SECTION.current, { K2: [{ name: 'c' }] });
    await seed(SECTION.liked, { K1: [{ name: 'z' }] });

    const outcome = await deleteKeys(SCOPES, 'K1');

    expect(outcome).toEqual({
      keysRemoved: 1,
      removed: { current: 0, suggested: 0, liked: 1 },
      restored: 0,
    });
    // The record without the match is never rewritten — K2 stays untouched.
    expect(await getSection(SECTION.current)).toEqual({ K2: [{ name: 'c' }] });
    expect(await getSection(SECTION.liked)).toEqual({});
    // Sections with no record at all stay uncreated.
    expect(await getSection(SECTION.suggested)).toBeUndefined();
    expect(await getSection(SECTION.groupContext)).toBeUndefined();
  });

  it('only touches the listed sections', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'b' }] });

    const outcome = await deleteKeys([SECTION.current], 'K1');

    expect(outcome.removed).toEqual({ current: 1, suggested: 0, liked: 0 });
    expect(await getSection(SECTION.current)).toEqual({});
    // Not in the scope — the suggested record keeps its entry.
    expect(await getSection(SECTION.suggested)).toEqual({ K1: [{ name: 'b' }] });
  });

  it('treats an unknown key as an idempotent no-op (zero counts, nothing written)', async () => {
    await seed(SECTION.current, { K2: [{ name: 'c' }] });

    const outcome = await deleteKeys(SCOPES, 'nope');

    expect(outcome).toEqual({
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    });
    expect(await getSection(SECTION.current)).toEqual({ K2: [{ name: 'c' }] });
    // A delete never CREATES a section that was never written.
    expect(await getSection(SECTION.liked)).toBeUndefined();
  });

  it('wipes every key when the key is null (the all-op wipe, D85)', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }], K2: [{ name: 'b' }, { name: 'c' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'a' }] });
    await seed(SECTION.groupContext, { K1: 'ctx', K2: 'ctx' });

    const outcome = await deleteKeys(SCOPES, null);

    // keysRemoved counts DISTINCT keys across the sections, not records.
    expect(outcome.keysRemoved).toBe(2);
    expect(outcome.removed).toEqual({ current: 3, suggested: 1, liked: 0 });
    // Wiped records stay (empty, not deleted) — the app writes them again.
    expect(await getSection(SECTION.current)).toEqual({});
    expect(await getSection(SECTION.suggested)).toEqual({});
    expect(await getSection(SECTION.groupContext)).toEqual({});
    // A section that was never written is not materialized by a wipe.
    expect(await getSection(SECTION.liked)).toBeUndefined();
  });

  it('never materializes sections that were never written', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }] });

    await deleteKeys(SCOPES, 'K1');

    expect(await getSection(SECTION.current)).toEqual({});
    expect(await getSection(SECTION.suggested)).toBeUndefined();
    expect(await getSection(SECTION.liked)).toBeUndefined();
    expect(await getSection(SECTION.groupContext)).toBeUndefined();
  });

  it('drops a pool-section value that is not a list without counting it', async () => {
    // The count guard is Array.isArray — a corrupt non-list value removes
    // its key but contributes no item count.
    await seed(SECTION.current, { K1: 'kaputt', K2: [{ name: 'x' }] });

    const outcome = await deleteKeys(SCOPES, 'K1');

    expect(outcome.keysRemoved).toBe(1);
    expect(outcome.removed.current).toBe(0);
    expect(await getSection(SECTION.current)).toEqual({ K2: [{ name: 'x' }] });
  });

  it('treats a prototype-chain key (__proto__) as an ordinary unknown key', async () => {
    // A key like '__proto__' must delete nothing and corrupt nothing —
    // the Object.hasOwn guards make it behave exactly like any other
    // never-seen key.
    await seed(SECTION.current, { K1: [{ name: 'a' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'b' }] });

    const outcome = await deleteKeys(SCOPES, '__proto__');

    expect(outcome.keysRemoved).toBe(0);
    expect(outcome.removed).toEqual({ current: 0, suggested: 0, liked: 0 });
    expect(await getSection(SECTION.current)).toEqual({ K1: [{ name: 'a' }] });
    expect(await getSection(SECTION.suggested)).toEqual({ K1: [{ name: 'b' }] });
  });
});

describe('resetProgress', () => {
  it('moves swiped items back into current BEFORE clearing (append: suggested, then liked — identity dedup)', async () => {
    await seed(SECTION.current, { K1: [{ name: 'Fresh Card' }] });
    await seed(SECTION.suggested, {
      K1: [{ name: 'Swiped One' }, { name: 'Swiped Two' }, { name: 'Liked Card' }],
    });
    await seed(SECTION.liked, { K1: [{ name: 'Liked Card' }] });
    // The group note is outside the reset scope — it must survive untouched.
    await seed(SECTION.groupContext, { K1: 'ctx' });

    const outcome = await resetProgress(SCOPES, 'K1');

    expect(outcome.restored).toBe(3);
    expect(outcome.removed).toEqual({ current: 0, suggested: 3, liked: 1 });
    expect(outcome.keysRemoved).toBe(1);
    // Append order: the pool keeps its items, the restored ones follow
    // (suggested first, liked second — the original pre-swipe order is
    // not recoverable). 'Liked Card' appears once despite both sections.
    expect(await getSection(SECTION.current)).toEqual({
      K1: [
        { name: 'Fresh Card' },
        { name: 'Swiped One' },
        { name: 'Swiped Two' },
        { name: 'Liked Card' },
      ],
    });
    expect(await getSection(SECTION.suggested)).toEqual({});
    expect(await getSection(SECTION.liked)).toEqual({});
    expect(await getSection(SECTION.groupContext)).toEqual({ K1: 'ctx' });
  });

  it('dedups against items current already carries (the undo case) — names compare trim+lowercase', async () => {
    await seed(SECTION.current, { K1: [{ name: 'Black Lotus' }, { name: 'fresh' }] });
    await seed(SECTION.suggested, {
      K1: [{ name: 'black lotus ' }, { name: 'Ancestral Recall' }],
    });
    await seed(SECTION.liked, { K1: [] });

    const outcome = await resetProgress(SCOPES, 'K1');

    // 'black lotus ' normalizes to the identity current already has.
    expect(outcome.restored).toBe(1);
    expect(outcome.removed).toEqual({ current: 0, suggested: 2, liked: 0 });
    expect(await getSection(SECTION.current)).toEqual({
      K1: [{ name: 'Black Lotus' }, { name: 'fresh' }, { name: 'Ancestral Recall' }],
    });
  });

  it('keeps same-name items distinct when they carry distinct ids (identity = id, name only as fallback)', async () => {
    await seed(SECTION.current, { g: [] });
    await seed(SECTION.suggested, {
      g: [
        { name: 'Tasse', id: 'a' },
        { name: 'Tasse', id: 'b' },
        { name: 'Tasse', id: 'a' }, // same identity as the first — collapses
      ],
    });
    await seed(SECTION.liked, { g: [] });

    const outcome = await resetProgress(SCOPES, 'g');

    expect(outcome.restored).toBe(2);
    const current = await getSection<{ name: string; id?: string }[]>(SECTION.current);
    expect(current?.['g']).toEqual([
      { name: 'Tasse', id: 'a' },
      { name: 'Tasse', id: 'b' },
    ]);
  });

  it('scopes to the key: other keys keep their progress', async () => {
    await seed(SECTION.current, { K1: [], K2: [{ name: 'keep' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'a' }], K2: [{ name: 'b' }] });
    await seed(SECTION.liked, { K1: [] });

    const outcome = await resetProgress(SCOPES, 'K1');

    expect(outcome.keysRemoved).toBe(1);
    expect(await getSection(SECTION.current)).toEqual({
      K1: [{ name: 'a' }],
      K2: [{ name: 'keep' }],
    });
    expect(await getSection(SECTION.suggested)).toEqual({ K2: [{ name: 'b' }] });
    expect(await getSection(SECTION.liked)).toEqual({});
  });

  it('resets every key when the key is null — a key with only progress gains a current entry', async () => {
    await seed(SECTION.current, { p1: [{ name: 'keep' }] });
    await seed(SECTION.suggested, {
      p1: [{ name: 'a' }],
      p2: [{ name: 'b', id: 'x' }], // p2 has no current entry at all
    });

    const outcome = await resetProgress(SCOPES, null);

    expect(outcome.restored).toBe(2);
    // p1: the pool keeps its item, the restored one follows; p2: the
    // move-back CREATES its current entry (that is the point of a reset).
    expect(await getSection(SECTION.current)).toEqual({
      p1: [{ name: 'keep' }, { name: 'a' }],
      p2: [{ name: 'b', id: 'x' }],
    });
    expect(await getSection(SECTION.suggested)).toEqual({});
  });

  it('is a clean no-op when nothing was swiped (and for an unknown key)', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }] });

    const empty: DeleteOutcome = {
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    };
    expect(await resetProgress(SCOPES, null)).toEqual(empty);
    expect(await resetProgress(SCOPES, 'nope')).toEqual(empty);
    expect(await getSection(SECTION.current)).toEqual({ K1: [{ name: 'a' }] });
    // Nothing written: the reset never materializes an empty record.
    expect(await getSection(SECTION.suggested)).toBeUndefined();
    expect(await getSection(SECTION.liked)).toBeUndefined();
  });

  it('never materializes a progress section that was never written (suggested-only key)', async () => {
    // The no-create invariant holds for resetProgress too: the restore
    // creates `current` (that IS the point), but a `liked` record that
    // was never written stays unwritten — no empty {} records.
    await seed(SECTION.suggested, { K1: [{ name: 'a' }] });

    const outcome = await resetProgress(SCOPES, 'K1');

    expect(outcome.restored).toBe(1);
    expect(outcome.keysRemoved).toBe(1);
    expect(await getSection(SECTION.current)).toEqual({ K1: [{ name: 'a' }] });
    expect(await getSection(SECTION.liked)).toBeUndefined();
    expect(await getSection(SECTION.suggested)).toEqual({});
  });

  it('treats a prototype-chain key (__proto__) as an ordinary unknown key', async () => {
    await seed(SECTION.suggested, { p: [{ name: 'a' }] });

    const outcome = await resetProgress(SCOPES, '__proto__');

    expect(outcome).toEqual({
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    });
    expect(await getSection(SECTION.suggested)).toEqual({ p: [{ name: 'a' }] });
  });
});

describe('count functions (the confirmation dialog, D16)', () => {
  it('countKeyDeletion reports the same outcome as deleteKeys — without writing', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }, { name: 'b' }], K2: [{ name: 'c' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'a' }] });
    await seed(SECTION.liked, { K1: [] });

    const planned = await countKeyDeletion(SCOPES, 'K1');

    expect(planned).toEqual({
      keysRemoved: 1,
      removed: { current: 2, suggested: 1, liked: 0 },
      restored: 0,
    });
    // The count wrote NOTHING — the records are untouched.
    expect(await getSection(SECTION.current)).toEqual({
      K1: [{ name: 'a' }, { name: 'b' }],
      K2: [{ name: 'c' }],
    });

    const outcome = await deleteKeys(SCOPES, 'K1');
    expect(outcome).toEqual(planned);
  });

  it('countProgressReset reports the same outcome as resetProgress — without writing', async () => {
    await seed(SECTION.current, { K1: [{ name: 'keep' }] });
    await seed(SECTION.suggested, { K1: [{ name: 'a' }, { name: 'b' }] });
    await seed(SECTION.liked, { K1: [{ name: 'c' }] });

    const planned = await countProgressReset(SCOPES, null);

    expect(planned).toEqual({
      keysRemoved: 1,
      removed: { current: 0, suggested: 2, liked: 1 },
      restored: 3,
    });
    // The count wrote NOTHING — the progress is still in place.
    expect(await getSection(SECTION.suggested)).toEqual({
      K1: [{ name: 'a' }, { name: 'b' }],
    });

    const outcome = await resetProgress(SCOPES, null);
    expect(outcome).toEqual(planned);
    expect(await getSection(SECTION.current)).toEqual({
      K1: [{ name: 'keep' }, { name: 'a' }, { name: 'b' }, { name: 'c' }],
    });
  });

  it('counts an unknown key as zero (the confirmation stays truthful)', async () => {
    await seed(SECTION.current, { K1: [{ name: 'a' }] });

    const empty: DeleteOutcome = {
      keysRemoved: 0,
      removed: { current: 0, suggested: 0, liked: 0 },
      restored: 0,
    };
    expect(await countKeyDeletion(SCOPES, 'nope')).toEqual(empty);
    expect(await countProgressReset(SCOPES, 'nope')).toEqual(empty);
  });
});

describe('itemsRemoved', () => {
  it('sums the three pool sections — the dialog quantity counts THIS', () => {
    const outcome: DeleteOutcome = {
      keysRemoved: 1,
      removed: { current: 2, suggested: 1, liked: 3 },
      restored: 5, // restored items are NOT removed — they stay out of the sum
    };
    expect(itemsRemoved(outcome)).toBe(6);
  });
});