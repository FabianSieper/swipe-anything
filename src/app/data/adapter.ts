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
}
