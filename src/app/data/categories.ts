/**
 * Swipe-category registry — the single place that defines what can be swiped.
 *
 * A category is a flat, first-class entry (not a mode+feature nesting):
 * MTG Karten, MTG Commanders and Geschenke are peers. Adding a new swipe
 * category means adding one entry here plus an adapter/strings family — the
 * start screen and the in-app category menu render this list, so they pick
 * up new categories automatically.
 *
 * `family` groups categories that share an adapter + string table (MTG cards
 * and commanders share the MTG data layer); `feature` is the MTG-only knob
 * the adapter needs to pick its endpoints.
 */

/** Union of all registered category ids. */
export type CategoryId = 'mtg-cards' | 'mtg-commanders' | 'geschenke';

/** Locales the UI ships in. */
export type Lang = 'en' | 'de';

/**
 * One swipe category.
 */
export interface SwipeCategory {
  id: CategoryId;
  emoji: string;
  /** Localized display name (start screen + topbar button + menu). */
  name: Record<Lang, string>;
  /** Which data layer / string table this category uses. */
  family: 'mtg' | 'geschenke';
  /** MTG feature knob ('cards' | 'commanders'); undefined for other families. */
  feature?: 'cards' | 'commanders';
}

/**
 * The registry — render order is the display order everywhere.
 */
export const CATEGORIES: readonly SwipeCategory[] = [
  { id: 'mtg-cards', emoji: '🃏', name: { en: 'MTG Cards', de: 'MTG Karten' }, family: 'mtg', feature: 'cards' },
  {
    id: 'mtg-commanders',
    emoji: '👑',
    name: { en: 'MTG Commanders', de: 'MTG Commanders' },
    family: 'mtg',
    feature: 'commanders',
  },
  { id: 'geschenke', emoji: '🎁', name: { en: 'Gifts', de: 'Geschenke' }, family: 'geschenke' },
];

/**
 * Looks a category up by id (undefined for unknown ids).
 */
export function categoryById(id: string): SwipeCategory | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

/**
 * Maps a stored value to a category id, migrating pre-registry values
 * ('mtg' → 'mtg-cards') so existing installs keep their selection.
 */
export function migrateStoredCategory(stored: string): CategoryId | null {
  const legacy: Record<string, string> = { mtg: 'mtg-cards' };
  const id = legacy[stored] ?? stored;
  return categoryById(id) ? (id as CategoryId) : null;
}