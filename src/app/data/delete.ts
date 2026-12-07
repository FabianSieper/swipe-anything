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
 * - `resetProgress(family, scopes, dedupKey, key)` is move-back-first:
 *   swiped items return to `current` BEFORE suggested/liked are cleared —
 *   a swipe prunes the item from current, so clearing alone would NOT
 *   make the swiped items swipable again. Dedup runs on the adapter's
 *   identity (D74: MTG the normalized name, geschenke the id with name
 *   fallback); restored items append — the original pre-swipe order is
 *   not recoverable.
 *
 * Both read ONE atomic snapshot (readSections) and commit ONE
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

/**
 * Deletes `key` (or every key when null) from every scope of the family.
 * One transaction for all affected records — a partial delete cannot be
 * observed. Records without a match are never rewritten.
 */
export async function deleteKeys(
  family: string,
  scopes: DeleteScope[],
  key: string | null,
): Promise<DeleteOutcome> {
  const ids = scopes.map((scope) => sectionId(family, scope.feature, scope.section));
  const snapshot = await readSections(ids);

  const removed = { current: 0, suggested: 0, liked: 0 };
  const keysHit = new Set<string>();
  const writes: SectionWrite<unknown>[] = [];

  for (const scope of scopes) {
    const record = snapshot.get(sectionId(family, scope.feature, scope.section));
    if (record === undefined) continue; // never created — untouched
    const targets =
      key === null
        ? Object.keys(record)
        : Object.hasOwn(record, key)
          ? [key]
          : [];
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

  if (writes.length) await writeSections(writes);
  return { keysRemoved: keysHit.size, removed, restored: 0 };
}

/**
 * Resets swipe progress: the swiped items of `key` (or every key when
 * null) move back into current, then the progress sections are cleared —
 * in ONE transaction, so a crash can never leave the items in limbo
 * (swiped but not restorable). suggested is gathered before liked: MTG
 * keeps liked items in suggested too (the full block-list), so identity
 * dedup is what keeps the pool free of doubles.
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
  // One (current ← suggested, liked) pair per feature carrying a pool.
  const features = Array.from(
    new Set(
      scopes
        .filter((scope) => scope.section === SECTION.current)
        .map((scope) => scope.feature),
    ),
  );

  const readIds: string[] = [];
  for (const feature of features) {
    for (const section of [SECTION.current, SECTION.suggested, SECTION.liked]) {
      const id = sectionId(family, feature, section);
      if (readIds.indexOf(id) === -1) readIds.push(id);
    }
  }
  const snapshot = await readSections(readIds);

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
    // entry). Existence guard per section: a progress section that was
    // never written stays unwritten — the module's no-create invariant
    // (a suggested-only key must not materialize an empty liked record).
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

  if (writes.length) await writeSections(writes);
  return { keysRemoved: keysHit.size, removed, restored };
}