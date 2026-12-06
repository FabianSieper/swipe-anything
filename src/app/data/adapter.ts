/**
 * Mode adapter interface — encapsulates mode-specific data operations.
 *
 * Browser-only refactor: adapters no longer talk HTTP. They translate the
 * plain `AppView` (the object projection of the app state) into IndexedDB
 * section writes (`buildWrites`) and describe how their family's seed files
 * map onto sections (`seedImports`). The persistence mechanics (one
 * transaction, seed marker) live in db.ts/seed.ts; everything family-
 * specific (MTG strings vs. gift objects, disjoint suggested/liked, shared
 * deck/meta lists) lives here (D30).
 */

import type { SwipeItem } from '../core/model/item';
import type { SectionWrite } from './db';
import type { PasteImportErrorCode } from './paste-import';

/**
 * Deck metadata (MTG) — the `meta` section, keyed by Archidekt link.
 */
export interface DeckMeta {
  name?: string | null;
  commander?: string | null;
  colors?: string[];
  colorIdentity?: string[];
}

/**
 * Person metadata (Geschenke) — the `meta` section, keyed by person slug.
 */
export interface PersonMeta {
  name?: string | null;
  occasion?: string | null;
  age?: number | null;
  interests?: string | null;
  budget?: number | null;
  notes?: string | null;
}

/**
 * The plain object view of the app state that adapters read from. Reads only
 * — key mutation goes through the service.
 */
export interface AppView {
  feature: 'cards' | 'commanders';
  archLink: string | null;
  personKey: string | null;
  decks: string[];
  people: string[];
  meta: Record<string, PersonMeta>;
  deckMeta: Record<string, DeckMeta>;
  currentMap: Record<string, SwipeItem[]>;
  suggestedMap: Record<string, SwipeItem[]>;
  likedMap: Record<string, SwipeItem[]>;
  currentCards: SwipeItem[];
  deckCards: SwipeItem[];
  givenCards: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
}

/**
 * One seed-file extraction: which field of which seed file (relative to the
 * seed root, e.g. `mtg/suggestions.json`) feeds which section of which
 * feature. `feature` is '' for sections shared across a family's features
 * (MTG deck/meta); `field` is the JSON field inside the seed file (always
 * equal to the section name in the shipped seeds).
 */
export interface SeedImport {
  file: string;
  feature: string;
  section: string;
  field: string;
}

/**
 * Mode adapter — defines how a mode seeds, persists and formats its data.
 */
export interface ModeAdapter {
  /** Family id ('mtg' | 'geschenke') — doubles as the sections-store family. */
  id: string;
  /** The family's seed files and the sections they fill. */
  seedImports(): SeedImport[];
  /**
   * The app state projected onto IndexedDB section writes for the active
   * key. One swipe decision updates current+suggested+liked — the caller
   * persists all returned writes in ONE transaction. The record value type
   * is `SwipeItem[]`: a section maps each key (deck/person) to its item
   * list. MUST merge the new per-key list into a copy of the existing map
   * (`{...map, [key]: list}`): section writes replace the whole record, so
   * a single-key record would wipe every other key's list. Returns an empty
   * array when there is no active key (never a write with empty data —
   * that would wipe a section).
   */
  buildWrites(app: AppView): SectionWrite<SwipeItem[]>[];
  pickerLabel(app: AppView, key: string): string;
  pickerMeta(app: AppView, key: string): string;
  pickerInitials(app: AppView, key: string): string;
  pickerCandidates(app: AppView): string[];
  isKeyActive(app: AppView, key: string): boolean;

  /* ── paste-import contract (contract 3, D74) ────────────────── */
  /**
   * Normalizes ONE raw item from a pasted payload into a SwipeItem, or
   * null when the item is unusable (the caller counts it as skipped).
   * Family rules live here: MTG items are plain strings; gift items carry
   * the D74 field set (id/name/description/image/tags/price, no icon).
   */
  normalizeImportItem(raw: unknown): SwipeItem | null;
  /**
   * The dedup key of an imported item — the import's identity contract
   * (D74). Gifts dedup by `id` (name as fallback), MTG by the normalized
   * card name. Used against the existing current[key] list only (D46):
   * suggested/liked stay out of the import's dedup scope.
   */
  importDedupKey(item: SwipeItem): string;
  /**
   * Family-specific fatal check on the payload's `feature` field. Returns
   * null when the feature is acceptable, or the error code when not. MTG
   * requires 'cards'/'commanders'; geschenke rejects any feature.
   */
  validateImportFeature(feature: unknown): PasteImportErrorCode | null;
  /**
   * Section-write templates that register a NEW key on its first import —
   * empty containers so the key appears in the picker even before any
   * swipe (MTG: the shared deck list; geschenke: person meta + group
   * context). The value type is `unknown` because the containers differ
   * per section (item lists, meta objects, context strings). Templates
   * carry a SINGLE-key map; the caller merges them into the existing
   * record (and skips keys that already exist) — a section write replaces
   * the whole record. The caller does NOT call this when the import
   * carries no items (M1: an empty import never creates a key).
   */
  importRegistration(key: string, feature: string): SectionWrite<unknown>[];
}
