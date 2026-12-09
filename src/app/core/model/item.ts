/**
 * Core item types for the swipe app.
 *
 * R7 (D86): a swipe item is a plain OBJECT — `name` plus the optional rich
 * fields. The former string form (MTG card names) and the family split are
 * gone: one generic item model, one field whitelist (id/name/description/
 * image/tags/price), the data layer strips anything else.
 */

/**
 * A swipeable item — the generic D86 object. `name` is the display text;
 * `id` is the dedup key (falls back to the name). The optional fields are
 * the exhaustive whitelist — unknown fields never reach this shape.
 */
export interface SwipeItem {
  /** Display text (the card / idea name). Required. */
  name: string;
  /** Dedup key; defaults to the name when absent. */
  id?: string;
  /** Free text shown on the card face. */
  description?: string;
  /** http(s) image URL (the only image path, D88). */
  image?: string;
  /** Up to MAX_IMPORT_TAGS short strings. */
  tags?: string[];
  /** Free-form price string (shown in zoom/stage when set, D86). */
  price?: string;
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
  [key: string]: SwipeItem[] | undefined;
}

/**
 * Mode definition — encapsulates normalization, swipe bookkeeping, and copy
 * formatting. R7 (D86): a single generic mode; the family variants are gone.
 */
export interface ModeDefinition {
  /** Normalizes one item to its canonical form (whitelist strip), or null. */
  normalizeItem(item: SwipeItem): SwipeItem | null;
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
