/**
 * Shared name helpers — the single source of truth for turning a swipe item
 * into a comparable string. Re-used by the pool builder, the mode definitions
 * and the data service.
 */

import type { SwipeItem, SwipeItemObject } from './model/item';

/**
 * Extracts the name from an item (works with both the string and object form).
 */
export function itemName(entry: SwipeItem | null | undefined): string {
  if (entry == null) return '';
  return typeof entry === 'string' ? entry : (entry.name || '');
}

/**
 * Normalizes a name for comparison (trim + lowercase).
 */
export function normalizeName(s: string): string {
  return String(s == null ? '' : s).trim().toLowerCase();
}

/**
 * Identity of a swipe item for dedup/bookkeeping (D74 + review W3): the
 * `id` field when an object carries one, the name otherwise. Geschenke
 * items with distinct ids stay distinct through swipes even when they share
 * a display name; MTG items are plain strings, so their identity is the
 * normalized name — unchanged behaviour.
 */
export function itemIdentity(entry: SwipeItem | null | undefined): string {
  if (entry == null) return '';
  if (typeof entry === 'string') return normalizeName(entry);
  const obj = entry as SwipeItemObject;
  const id = typeof obj['id'] === 'string' ? (obj['id'] as string).trim() : '';
  return normalizeName(id || obj.name || '');
}
