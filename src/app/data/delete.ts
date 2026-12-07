/**
 * Delete operations — the IndexedDB core of the in-app delete UI (D16, D85).
 *
 * Carries the semantics of the removed server management routes (the
 * REQUIREMENTS §6.7 of that time — the old serve.mjs's
 * /__agent/key|category|progress|all, gone with R5) over to the sections
 * store, one-to-one:
 *
 * - `deleteKeys(family, scopes, key)` removes `key` — or every key when
 *   `key` is null (a whole-family wipe) — from every section of the
 *   family's scope. For MTG one call covers both features AND the shared
 *   deck/meta/context lists; the scope comes from the family's adapter
 *   (D30: family knowledge lives in the adapters, the core knows none).
 * - `deleteFamilies(familyScopes)` wipes every listed family in ONE
 *   transaction (the wipe-all operation, D85) — keys counted per family
 *   and summed, like the old /__agent/all route.
 * - `resetProgress(family, scopes, dedupKey, key)` is move-back-first:
 *   swiped items return to `current` BEFORE suggested/liked are cleared —
 *   a swipe prunes the item from current, so clearing alone would NOT
 *   make the swiped items swipable again. Dedup runs on the adapter's
 *   identity (D74: MTG the normalized name, geschenke the id with name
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
import { SECTION, readSections, sectionId, writeSections, type SectionWrite } from './db';

/** One (feature, section) scope of a family's persisted data. */
export interface DeleteScope {
  feature: string;
  section: string;
}

/** A family paired with its delete scope (the adapters' deleteScopes). */
export interface FamilyScopes {
  family: string;
  scopes: DeleteScope[];
}

/**
 * The four delete operations of the data dialog (D16/D85 — the carry-over
 * of the old server's /__agent/key|category|progress|all):
 *
 * - `key`      — the active key, across every section of its family
 *                (MTG: both features + the shared deck/meta/context lists)
 * - `category` — every key of the active family
 * - `progress` — the active key's swiped items move back into its pool
 * - `all`      — every family (the app returns to the first-visit how-to)
 */
export type DeleteOp = 'key' | 'category' | 'progress' | 'all';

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
 * The sections whose removed items count as pool items (the old server
 * counted exactly these; deck/meta/context/given values are keyed
 * containers, not swipe pools — their keys vanish without a count).
 */
const COUNTED_SECTIONS: ReadonlySet<string> = new Set<string>([
  SECTION.current,
  SECTION.suggested,
  SECTION.liked,
]);

type PoolSection = typeof SECTION.current | typeof SECTION.suggested | typeof SECTION.liked;

function isPoolSection(section: string): section is PoolSection {
  return COUNTED_SECTIONS.has(section);
}

/** Every section id a set of family scopes covers (read snapshot input). */
function scopeIds(familyScopes: ReadonlyArray<FamilyScopes>): string[] {
  const ids: string[] = [];
  for (const { family, scopes } of familyScopes) {
    for (const scope of scopes) {
      const id = sectionId(family, scope.feature, scope.section);
      if (ids.indexOf(id) === -1) ids.push(id);
    }
  }
  return ids;
}

/**
 * Plans the key deletion across the given families (pure — the snapshot
 * decides, nothing is read or written here). Keys are counted PER FAMILY
 * and summed: the same key string in two families counts twice, matching
 * the old /__agent/all's per-family sum.
 */
function planKeyDeletion(
  snapshot: ReadonlyMap<string, Record<string, unknown>>,
  familyScopes: ReadonlyArray<FamilyScopes>,
  key: string | null,
): DeletePlan {
  const removed = { current: 0, suggested: 0, liked: 0 };
  const writes: SectionWrite<unknown>[] = [];
  let keysRemoved = 0;

  for (const { family, scopes } of familyScopes) {
    const keysHit = new Set<string>();
    for (const scope of scopes) {
      const record = snapshot.get(sectionId(family, scope.feature, scope.section));
      if (record === undefined) continue; // never created — untouched
      const targets =
        key === null ? Object.keys(record) : Object.hasOwn(record, key) ? [key] : [];
      if (!targets.length) continue; // no match — the record stays as it is

      const next: Record<string, unknown> = { ...record };
      for (const k of targets) {
        const value = next[k];
        delete next[k];
        keysHit.add(k);
        if (isPoolSection(scope.section) && Array.isArray(value)) {
          removed[scope.section] += value.length;
        }
      }
      writes.push({ family, feature: scope.feature, section: scope.section, data: next });
    }
    keysRemoved += keysHit.size;
  }

  return { writes, keysRemoved, removed, restored: 0 };
}

/** Commits a planned key deletion — ONE transaction, or nothing at all. */
async function commitKeyDeletion(
  familyScopes: ReadonlyArray<FamilyScopes>,
  key: string | null,
): Promise<DeleteOutcome> {
  const snapshot = await readSections(scopeIds(familyScopes));
  const plan = planKeyDeletion(snapshot, familyScopes, key);
  if (plan.writes.length) await writeSections(plan.writes);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * Deletes `key` (or every key when null) from every scope of the family.
 * One transaction for all affected records — a partial delete cannot be
 * observed. Records without a match are never rewritten.
 */
export function deleteKeys(
  family: string,
  scopes: DeleteScope[],
  key: string | null,
): Promise<DeleteOutcome> {
  return commitKeyDeletion([{ family, scopes }], key);
}

/**
 * Wipes every listed family (all keys) in ONE transaction — the wipe-all
 * operation (D85). The families' scopes come from their adapters, so the
 * core still knows no family (D30).
 */
export function deleteFamilies(familyScopes: ReadonlyArray<FamilyScopes>): Promise<DeleteOutcome> {
  return commitKeyDeletion(familyScopes, null);
}

/**
 * The confirmation dialog's quantity message for a key deletion: the
 * same read+plan as deleteKeys/deleteFamilies, writing nothing.
 */
export async function countKeyDeletion(
  familyScopes: ReadonlyArray<FamilyScopes>,
  key: string | null,
): Promise<DeleteOutcome> {
  const snapshot = await readSections(scopeIds(familyScopes));
  const plan = planKeyDeletion(snapshot, familyScopes, key);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * Plans the progress reset for ONE family (pure): move-back-first — the
 * swiped items per key (suggested, then liked) append to current unless
 * current already carries their identity (D74 dedup); then the progress
 * sections clear. Existence-guarded: a progress section that was never
 * written stays unwritten (no empty {} records); `current` IS written
 * when items move back — that is the point of the reset.
 */
function planProgressReset(
  snapshot: ReadonlyMap<string, Record<string, unknown>>,
  family: string,
  scopes: ReadonlyArray<DeleteScope>,
  dedupKey: (item: SwipeItem) => string,
  key: string | null,
): DeletePlan {
  // One (current ← suggested, liked) pair per feature carrying a pool.
  const features = Array.from(
    new Set(
      scopes
        .filter((scope) => scope.section === SECTION.current)
        .map((scope) => scope.feature),
    ),
  );

  const removed = { current: 0, suggested: 0, liked: 0 };
  const keysHit = new Set<string>();
  let restored = 0;
  const writes: SectionWrite<unknown>[] = [];

  for (const feature of features) {
    const currentRecord = snapshot.get(sectionId(family, feature, SECTION.current)) ?? {};
    const suggestedRecord = snapshot.get(sectionId(family, feature, SECTION.suggested)) ?? {};
    const likedRecord = snapshot.get(sectionId(family, feature, SECTION.liked)) ?? {};

    // Which keys carry progress in this feature?
    const progressKeys = new Set<string>();
    if (key === null) {
      for (const record of [suggestedRecord, likedRecord]) {
        for (const k of Object.keys(record)) progressKeys.add(k);
      }
    } else if (Object.hasOwn(suggestedRecord, key) || Object.hasOwn(likedRecord, key)) {
      progressKeys.add(key);
    }
    if (!progressKeys.size) continue; // no progress here — nothing to do

    // Move-back-first: gather the swiped items per key (suggested, then
    // liked), append the ones current does not carry yet (identity dedup).
    const nextCurrent: Record<string, unknown> = { ...currentRecord };
    let currentTouched = false;
    for (const k of progressKeys) {
      const existing = Array.isArray(nextCurrent[k]) ? (nextCurrent[k] as SwipeItem[]) : [];
      const have = new Set<string>(existing.map(dedupKey).filter(Boolean));
      const additions: SwipeItem[] = [];
      for (const record of [suggestedRecord, likedRecord]) {
        const list = Array.isArray(record[k]) ? (record[k] as SwipeItem[]) : [];
        for (const item of list) {
          const ident = dedupKey(item);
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
    // entry) — existence-guarded per section (see plan doc).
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
      writes.push({ family, feature, section: SECTION.current, data: nextCurrent });
    }
    if (snapshot.has(sectionId(family, feature, SECTION.suggested))) {
      writes.push({ family, feature, section: SECTION.suggested, data: nextSuggested });
    }
    if (snapshot.has(sectionId(family, feature, SECTION.liked))) {
      writes.push({ family, feature, section: SECTION.liked, data: nextLiked });
    }
  }

  return { writes, keysRemoved: keysHit.size, removed, restored };
}

/**
 * Resets swipe progress: the swiped items of `key` (or every key when
 * null) move back into current, then the progress sections are cleared —
 * in ONE transaction, so a crash can never leave the items in limbo
 * (swiped but not restorable).
 *
 * @param dedupKey - the family's item identity (the adapters'
 *   importDedupKey): MTG the normalized name, geschenke the id with name
 *   fallback (D74/W3).
 */
export async function resetProgress(
  family: string,
  scopes: DeleteScope[],
  dedupKey: (item: SwipeItem) => string,
  key: string | null,
): Promise<DeleteOutcome> {
  const plan = await planProgress(family, scopes, dedupKey, key);
  if (plan.writes.length) await writeSections(plan.writes);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * The confirmation dialog's quantity message for a progress reset: the
 * same read+plan as resetProgress, writing nothing.
 */
export async function countProgressReset(
  family: string,
  scopes: DeleteScope[],
  dedupKey: (item: SwipeItem) => string,
  key: string | null,
): Promise<DeleteOutcome> {
  const plan = await planProgress(family, scopes, dedupKey, key);
  return { keysRemoved: plan.keysRemoved, removed: plan.removed, restored: plan.restored };
}

/**
 * Reads ONE atomic snapshot and plans the progress reset — the shared
 * read+plan half of resetProgress/countProgressReset (the key pair's
 * planKeyDeletion/commitKeyDeletion split, mirrored). The reset only
 * ever touches the three pool sections, per feature.
 */
async function planProgress(
  family: string,
  scopes: ReadonlyArray<DeleteScope>,
  dedupKey: (item: SwipeItem) => string,
  key: string | null,
): Promise<DeletePlan> {
  const poolScopes: DeleteScope[] = [];
  for (const scope of scopes) {
    if (isPoolSection(scope.section)) poolScopes.push(scope);
  }
  const snapshot = await readSections(scopeIds([{ family, scopes: poolScopes }]));
  return planProgressReset(snapshot, family, poolScopes, dedupKey, key);
}