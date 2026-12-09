/**
 * Pool builder — removes excluded items from a candidate list.
 *
 * R7 (D86): one identity rule for everything — `itemIdentity` (the `id`
 * with name fallback, compared trim-and-lowercase). Same-name candidates
 * with distinct ids stay distinct; the family-specific keyOf variants are
 * gone with the families.
 */

import type { SwipeItem, ExclusionSets } from './model/item';
import { itemIdentity } from './names';

/**
 * Builds the suggestion pool: removes every item in the exclusion sets
 * (suggested, liked — whichever the caller passes) by item identity.
 *
 * @param candidates - The list of items to filter.
 * @param exclusions - Object with exclusion sets (e.g., { suggested: [...] }).
 * @returns A filtered list of items, excluding any that appear in the exclusion sets.
 */
export function buildPool(
  candidates: SwipeItem[],
  exclusions: ExclusionSets,
): SwipeItem[] {
  const blocked = new Set<string>();
  const ex = exclusions || {};

  for (const key in ex) {
    const list = ex[key];
    if (Array.isArray(list)) {
      for (let j = 0; j < list.length; j++) {
        const blockedKey = itemIdentity(list[j]);
        if (blockedKey) blocked.add(blockedKey);
      }
    }
  }

  const list = Array.isArray(candidates) ? candidates : [];
  return list.filter((item) => {
    const key = itemIdentity(item);
    return !!key && !blocked.has(key);
  });
}
