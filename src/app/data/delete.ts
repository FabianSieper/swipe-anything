/**
 * Delete operations — the IndexedDB core of the in-app delete UI (D16, D85).
 *
 * R7 (D86): one generic group space, so the family plumbing is gone. The
 * operations map onto the `app|groups|` sections one-to-one:
 *
 * - `deleteKeys(scopes, key)` removes `key` — or every key when `key` is
 *   null (the wipe-all, D85) — from every listed section.
 * - `resetProgress(scopes, key)` is move-back-first: swiped items return
 *   to `current` BEFORE suggested/liked are cleared — a swipe prunes the
 *   item from current, so clearing alone would NOT make the swiped items
 *   swipable again. Dedup runs on the item identity (D86: id with name
 *   fallback); restored items append — the original pre-swipe order is
 *   not recoverable.
 * - `countKeyDeletion` / `countProgressReset` run the SAME read+plan as
 *   the matching delete but write NOTHING — the confirmation dialog's
 *   quantity messages (D16: the user sees what would go before saying
 *   yes).
 *
 * Every operation reads ONE atomic snapshot (readSections) and commits ONE
 * transaction (writeSections) — the same discipline as the paste import.
 * Unknown keys are idempotent no-ops (zero counts, nothing written);
 * never-created sections are never created by a delete. The counts back
 * the delete UI's confirmation messages (D16).
 */
import type { SwipeItem } from '../core/model/item';
import { itemIdentity } from '../core/names';
import { SECTION, readSections, sectionId, writeSections, type SectionWrite } from './db';

/**
 * The delete operations of the data dialog (D16/D85):
 *
 * - `key`      — the active group, across every section
 * - `progress` — the active group's swiped items move back into its pool
 * - `all`      — every group (the app returns to the first-visit how-to)
 *
 * The former `category` op is gone with the categories (D86).
 */
export type DeleteOp = 'key' | 'progress' | 'all';

/** What a delete operation removed or restored. */
export interface DeleteOutcome {
  /** Distinct keys removed — 0 when the key never existed (no-op). */
  keysRemoved: number;
  /** Pool items removed, counted per pool section (current/suggested/liked). */
  removed: { current: number; suggested: number; liked: number };
  /** resetProgress only: items moved back into current. */
  restored: number;
}

/**
 * The total pool items an outcome removed (current + suggested + liked) —
 * the dialog's quantity messages count THIS. The counting rule lives
 * here, not in the view.
 */
export function itemsRemoved(outcome: DeleteOutcome): number {
  return outcome.removed.current + outcome.removed.suggested + outcome.removed.liked;
}

/** A planned delete: the writes to commit + the counts they carry. */
interface DeletePlan {
  writes: SectionWrite<unknown>[];
  keysRemoved: number;
  removed: { current: number; suggested: number; liked: number };
  restored: number;
}

/**
 * The sections whose removed items count as pool items (the pool trio —
 * the group-context values are keyed strings, not swipe pools: their keys
 * vanish without a count).
 */
const POOL_SECTIONS: ReadonlySet<string> = new Set<string>([
  SECTION.current,
  SECTION.suggested,
  SECTION.liked,
]);

type PoolSection = typeof SECTION.current | typeof SECTION.suggested | typeof SECTION.liked;

function isPoolSection(section: string): section is PoolSection {
  return POOL_SECTIONS.has(section);
}

/**
 * Plans the key deletion across the given sections (pure — the snapshot
 * decides, nothing is read or written here).
 */
function planKeyDeletion(
  snapshot: ReadonlyMap<string, Record<string, unknown>>,
  scopes: ReadonlyArray<string>,
  key: string | null,
): DeletePlan {
  const removed = { current: 0, suggested: 0, liked: 0 };
  const writes: SectionWrite<unknown>[] = [];
  const keysHit = new Set<string>();

  for (const section of scopes) {
    const record = snapshot.get(sectionId(section));
    if (record === undefined) continue; // never created — untouched
    const targets =
      key === null ? Object.keys(record) : Object.hasOwn(record, key) ? [key] : [];
    if (!targets.length) continue; // no match — the record stays as it is

    const next: Record<string, unknown> = { ...record };
    for (const k of targets) {
      const value = next[k];
      delete next[k];
      keysHit.add(k);
      if (isPoolSection(section) && Array.isArray(value)) {
        removed[section] += value.length;
      }
    }
    writes.push({ section, data: next });
  }

  return { writes, keysRemoved: keysHit.size, removed, restored: 0 };
}

/** Commits a planned key deletion — ONE transaction, or nothing at all. */
async function commitKeyDeletion(
  scopes: ReadonlyArray<string>,
  key: string | null,
): Promise<DeleteOutcome> {
  const snapshot = await readSections(scopes.map(sectionId));
  const plan = planKeyDeletion(snapshot, scopes, key);
  if (plan.writes.length) await writeSections(plan.writes);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * Deletes `key` (or every key when null) from every listed section. One
 * transaction for all affected records — a partial delete cannot be
 * observed. Records without a match are never rewritten.
 */
export function deleteKeys(
  scopes: ReadonlyArray<string>,
  key: string | null,
): Promise<DeleteOutcome> {
  return commitKeyDeletion(scopes, key);
}

/**
 * The confirmation dialog's quantity message for a key deletion: the
 * same read+plan as deleteKeys, writing nothing.
 */
export async function countKeyDeletion(
  scopes: ReadonlyArray<string>,
  key: string | null,
): Promise<DeleteOutcome> {
  const snapshot = await readSections(scopes.map(sectionId));
  const plan = planKeyDeletion(snapshot, scopes, key);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * Plans the progress reset (pure): move-back-first — the swiped items per
 * key (suggested, then liked) append to current unless current already
 * carries their identity (D86 dedup); then the progress sections clear.
 * Existence-guarded: a progress section that was never written stays
 * unwritten (no empty {} records); `current` IS written when items move
 * back — that is the point of the reset.
 */
function planProgressReset(
  snapshot: ReadonlyMap<string, Record<string, unknown>>,
  key: string | null,
): DeletePlan {
  const removed = { current: 0, suggested: 0, liked: 0 };
  const keysHit = new Set<string>();
  let restored = 0;
  const writes: SectionWrite<unknown>[] = [];

  const currentRecord = snapshot.get(sectionId(SECTION.current)) ?? {};
  const suggestedRecord = snapshot.get(sectionId(SECTION.suggested)) ?? {};
  const likedRecord = snapshot.get(sectionId(SECTION.liked)) ?? {};

  // Which keys carry progress?
  const progressKeys = new Set<string>();
  if (key === null) {
    for (const record of [suggestedRecord, likedRecord]) {
      for (const k of Object.keys(record)) progressKeys.add(k);
    }
  } else if (Object.hasOwn(suggestedRecord, key) || Object.hasOwn(likedRecord, key)) {
    progressKeys.add(key);
  }

  if (progressKeys.size) {
    // Move-back-first: gather the swiped items per key (suggested, then
    // liked), append the ones current does not carry yet (identity dedup).
    const nextCurrent: Record<string, unknown> = { ...currentRecord };
    let currentTouched = false;
    for (const k of progressKeys) {
      const existing = Array.isArray(nextCurrent[k]) ? (nextCurrent[k] as SwipeItem[]) : [];
      const have = new Set<string>(existing.map(itemIdentity).filter(Boolean));
      const additions: SwipeItem[] = [];
      for (const record of [suggestedRecord, likedRecord]) {
        const list = Array.isArray(record[k]) ? (record[k] as SwipeItem[]) : [];
        for (const item of list) {
          const ident = itemIdentity(item);
          if (!ident || have.has(ident)) continue;
          have.add(ident);
          additions.push(item);
        }
      }
      if (!additions.length) continue;
      nextCurrent[k] = existing.concat(additions);
      restored += additions.length;
      currentTouched = true;
    }

    // Then clear the progress sections (the key's entries, or every
    // entry) — existence-guarded per section (see docblock).
    const nextSuggested: Record<string, unknown> = { ...suggestedRecord };
    const nextLiked: Record<string, unknown> = { ...likedRecord };
    for (const k of progressKeys) {
      if (Object.hasOwn(nextSuggested, k)) {
        const value = nextSuggested[k];
        if (Array.isArray(value)) removed.suggested += value.length;
        delete nextSuggested[k];
      }
      if (Object.hasOwn(nextLiked, k)) {
        const value = nextLiked[k];
        if (Array.isArray(value)) removed.liked += value.length;
        delete nextLiked[k];
      }
      keysHit.add(k);
    }

    if (currentTouched) {
      writes.push({ section: SECTION.current, data: nextCurrent });
    }
    if (snapshot.has(sectionId(SECTION.suggested))) {
      writes.push({ section: SECTION.suggested, data: nextSuggested });
    }
    if (snapshot.has(sectionId(SECTION.liked))) {
      writes.push({ section: SECTION.liked, data: nextLiked });
    }
  }

  return { writes, keysRemoved: keysHit.size, removed, restored };
}

/**
 * Resets swipe progress: the swiped items of `key` (or every key when
 * null) move back into current, then the progress sections are cleared —
 * in ONE transaction, so a crash can never leave the items in limbo
 * (swiped but not restorable).
 */
export async function resetProgress(
  scopes: ReadonlyArray<string>,
  key: string | null,
): Promise<DeleteOutcome> {
  const plan = await planProgress(scopes, key);
  if (plan.writes.length) await writeSections(plan.writes);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * The confirmation dialog's quantity message for a progress reset: the
 * same read+plan as resetProgress, writing nothing.
 */
export async function countProgressReset(
  scopes: ReadonlyArray<string>,
  key: string | null,
): Promise<DeleteOutcome> {
  const plan = await planProgress(scopes, key);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * Reads ONE atomic snapshot (the pool sections only — the reset never
 * touches anything else) and plans the progress reset.
 */
async function planProgress(
  scopes: ReadonlyArray<string>,
  key: string | null,
): Promise<DeletePlan> {
  const poolScopes = scopes.filter((section) => isPoolSection(section));
  const snapshot = await readSections(poolScopes.map(sectionId));
  return planProgressReset(snapshot, key);
}
