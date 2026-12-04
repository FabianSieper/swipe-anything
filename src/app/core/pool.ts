/**
 * Pool builder — removes excluded items from a candidate list.
 */

import type { SwipeItem, ExclusionSets } from './model/item';

/**
 * Extracts the name from an item (works with both string and object forms).
 */
function itemName(entry: SwipeItem): string {
  if (entry == null) return '';
  return typeof entry === 'string' ? entry : (entry.name || '');
}

/**
 * Normalizes a name for comparison (trim + lowercase).
 */
function normalizeName(s: string): string {
  return String(s == null ? '' : s).trim().toLowerCase();
}

/**
 * Builds the suggestion pool: removes every item in the exclusion sets
 * (deck/given + suggested, whichever the caller passes) by normalized name.
 *
 * @param candidates - The list of items to filter.
 * @param exclusions - Object with exclusion sets (e.g., { deck: [...], suggested: [...] }).
 * @returns A filtered list of items, excluding any that appear in the exclusion sets.
 */
export function buildPool(candidates: SwipeItem[], exclusions: ExclusionSets): SwipeItem[] {
  const blocked = new Set<string>();
  const ex = exclusions || {};

  for (const key in ex) {
    const list = ex[key];
    if (Array.isArray(list)) {
      for (let j = 0; j < list.length; j++) {
        const name = itemName(list[j]);
        if (name) blocked.add(normalizeName(name));
      }
    }
  }

  const list = Array.isArray(candidates) ? candidates : [];
  return list.filter((item) => {
    const name = itemName(item);
    return name && !blocked.has(normalizeName(name));
  });
}
