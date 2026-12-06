/**
 * Pool builder — removes excluded items from a candidate list.
 */

import type { SwipeItem, ExclusionSets } from './model/item';
import { itemName, normalizeName } from './names';

/**
 * Builds the suggestion pool: removes every item in the exclusion sets
 * (deck/given + suggested, whichever the caller passes) by normalized
 * name — or by `keyOf` when the caller supplies an identity function
 * (geschenke passes itemIdentity so same-name/different-id gifts stay
 * distinct, D74/W3).
 *
 * @param candidates - The list of items to filter.
 * @param exclusions - Object with exclusion sets (e.g., { deck: [...], suggested: [...] }).
 * @param keyOf - Identity function for exclusion matching (defaults to normalized name).
 * @returns A filtered list of items, excluding any that appear in the exclusion sets.
 */
export function buildPool(
  candidates: SwipeItem[],
  exclusions: ExclusionSets,
  keyOf: (item: SwipeItem) => string = (item) => normalizeName(itemName(item)),
): SwipeItem[] {
  const blocked = new Set<string>();
  const ex = exclusions || {};

  for (const key in ex) {
    const list = ex[key];
    if (Array.isArray(list)) {
      for (let j = 0; j < list.length; j++) {
        const blockedKey = keyOf(list[j]);
        if (blockedKey) blocked.add(blockedKey);
      }
    }
  }

  const list = Array.isArray(candidates) ? candidates : [];
  return list.filter((item) => {
    const key = keyOf(item);
    return !!key && !blocked.has(key);
  });
}
