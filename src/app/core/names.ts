/**
 * Shared name helpers — the single source of truth for turning a swipe item
 * into a comparable string. Re-used by the pool builder, the mode definitions
 * and the data service.
 */

import type { SwipeItem } from './model/item';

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
