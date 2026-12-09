/**
 * Shared name helpers — the single source of truth for turning a swipe item
 * into a comparable string. Re-used by the pool builder, the mode definition
 * and the data service.
 *
 * R7 (D86): items are objects only — the string form is gone, so the helpers
 * read the object shape directly.
 */

import type { SwipeItem } from './model/item';

/**
 * Extracts the display name from an item ('' for a missing item).
 */
export function itemName(entry: SwipeItem | null | undefined): string {
  if (entry == null) return '';
  return String(entry.name || '');
}

/**
 * Normalizes a name for comparison (trim + lowercase).
 */
export function normalizeName(s: string): string {
  return String(s == null ? '' : s).trim().toLowerCase();
}

/**
 * Identity of a swipe item for dedup/bookkeeping: the `id` field when the
 * item carries one, the name otherwise — compared trim-and-lowercase. Items
 * with distinct ids stay distinct through swipes, pool exclusion and import
 * dedup even when they share a display name.
 */
export function itemIdentity(entry: SwipeItem | null | undefined): string {
  if (entry == null) return '';
  const id = typeof entry.id === 'string' ? entry.id.trim() : '';
  return normalizeName(id || entry.name || '');
}
