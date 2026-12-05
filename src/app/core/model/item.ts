/**
 * Core item types for the swipe app.
 *
 * An item is either a plain string (card name) or an object with a name field.
 * This allows the app to work with both simple string lists and rich object data.
 */

/**
 * A swipeable item — either a plain string (card name) or an object with name + optional fields.
 */
export type SwipeItem = string | SwipeItemObject;

/**
 * Object form of a swipeable item (e.g., a gift with description).
 */
export interface SwipeItemObject {
  name: string;
  description?: string;
  [key: string]: unknown;
}

/**
 * A card data object returned from the Scryfall API (or the local server proxy).
 */
export interface CardData {
  name: string;
  manaCost: string;
  typeLine: string;
  oracleText: string;
  edhrecRank: number | null;
  image: string | null;
  priceEur: string | null;
  priceUsd: string | null;
}

/**
 * Session state for the swipe flow.
 */
export interface SwipeSession {
  current(): SwipeItem | null;
  peek(offset?: number): SwipeItem | null;
  remaining(): number;
  total(): number;
  isEmpty(): boolean;
  swipe(decision: SwipeDecision): SwipeResult | null;
  undo(): SwipeItem | null;
  likes(): SwipeItem[];
  disliked(): SwipeItem[];
}

/**
 * A like or reject decision.
 */
export type SwipeDecision = 'like' | 'nope';

/**
 * Result of a swipe action.
 */
export interface SwipeResult {
  card: string;
  decision: SwipeDecision;
  remaining: number;
  liked: boolean;
}

/**
 * Exclusion sets for building the suggestion pool.
 */
export interface ExclusionSets {
  [key: string]: SwipeItem[] | string[] | undefined;
}

/**
 * Mode definition — encapsulates normalization, swipe bookkeeping, and copy formatting.
 */
export interface ModeDefinition {
  id: string;
  /** Normalizes one item to its canonical form (string card name / gift object), or null. */
  normalizeItem(item: SwipeItem): SwipeItem | null;
  /** Dedups a list of items by normalized name, keeping the first. */
  normalizeItems(list: SwipeItem[]): SwipeItem[];
  itemName(item: SwipeItem): string;
  applySwipe(
    state: ModeState,
    item: SwipeItem,
    decision: SwipeDecision
  ): ModeState;
  formatCopyText(items: SwipeItem[]): string;
}

/**
 * State for the mode's suggested/liked lists.
 */
export interface ModeState {
  version: number;
  suggested: SwipeItem[];
  liked: SwipeItem[];
}
