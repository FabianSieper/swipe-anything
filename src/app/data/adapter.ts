/**
 * Generic group adapter (R7, D86) — the single data-operation adapter.
 *
 * The family adapters (mtg/geschenke) are gone: ONE generic item model, so
 * ONE adapter translates the plain `AppView` (the object projection of the
 * app state) into IndexedDB section writes. The persistence mechanics (one
 * transaction) live in db.ts; the adapter only knows the generic group
 * space (D86): current/suggested/liked pools keyed by group key, plus the
 * group-context note.
 */

import type { SwipeItem } from '../core/model/item';
import type { SectionWrite } from './db';
import { SECTION } from './db';

/**
 * The plain object view of the app state that the adapter reads from.
 * Reads only — key mutation goes through the service.
 */
export interface AppView {
  /** The active group key; null when no group is loaded. */
  activeKey: string | null;
  /** Full section maps (every key) — writes merge the active key in. */
  currentMap: Record<string, SwipeItem[]>;
  suggestedMap: Record<string, SwipeItem[]>;
  likedMap: Record<string, SwipeItem[]>;
  /** The active key's live lists. */
  currentCards: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
}

/**
 * The generic group adapter.
 */
export interface GroupAdapter {
  /**
   * The app state projected onto IndexedDB section writes for the active
   * key. One swipe decision updates current+suggested+liked — the caller
   * persists all returned writes in ONE transaction. MUST merge the new
   * per-key list into a copy of the existing map (`{...map, [key]: list}`):
   * section writes replace the whole record, so a single-key record would
   * wipe every other key's list. Returns an empty array when there is no
   * active key (never a write with empty data — that would wipe a section).
   *
   * `suggested` is the FULL block-list (liked items stay in it — the
   * generic bookkeeping rule, D86), so the brief/disliked semantics hold
   * without family branches.
   */
  buildWrites(app: AppView): SectionWrite<SwipeItem[]>[];
  /**
   * Section-write templates that register a NEW key on its first import —
   * the group-context container, so the key is fully registered even
   * before a note is set. The value type is `unknown` because the
   * containers differ per section. Templates carry a SINGLE-key map; the
   * caller merges them into the existing record (and skips keys that
   * already exist) — a section write replaces the whole record. The caller
   * does NOT call this when the import carries no items (M1: an empty
   * import never creates a key).
   */
  importRegistration(key: string): SectionWrite<unknown>[];
  /**
   * The sections a key-delete wipes (delete.ts). The generic delete core
   * takes the scope from here — the section vocabulary lives in one place.
   */
  deleteScopes(): string[];
}

/**
 * The generic adapter — the app's only one (R7, D86).
 */
export const genericAdapter: GroupAdapter = {
  buildWrites(app: AppView): SectionWrite<SwipeItem[]>[] {
    const key = app.activeKey;
    if (!key) return [];
    return [
      {
        section: SECTION.suggested,
        data: { ...app.suggestedMap, [key]: app.suggested },
      },
      {
        section: SECTION.liked,
        data: { ...app.likedMap, [key]: app.liked },
      },
      {
        section: SECTION.current,
        data: { ...app.currentMap, [key]: app.currentCards },
      },
    ];
  },

  importRegistration(key: string): SectionWrite<unknown>[] {
    // The group-context container registers the key; the import's items
    // fill `current` (the service's merge write).
    return [
      {
        section: SECTION.groupContext,
        data: { [key]: '' },
      },
    ];
  },

  deleteScopes(): string[] {
    // The three pool sections plus the group note — one key-delete covers
    // everything of a group.
    return [SECTION.current, SECTION.suggested, SECTION.liked, SECTION.groupContext];
  },
};
