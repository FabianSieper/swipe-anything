/**
 * Geschenke mode — gift ideas ({ name, description? }, keyed by person slug).
 */

import type { SwipeItem, ModeDefinition, ModeState, SwipeDecision } from '../model/item';
import { itemName, normalizeName } from '../names';

/**
 * Geschenke mode definition.
 */
export const geschenkeMode: ModeDefinition = {
  /**
   * A gift item is { name, description? }.
   */
  normalizeItem(entry: SwipeItem): SwipeItem | null {
    const obj = typeof entry === 'string' ? { name: entry } : entry;
    const name = String((obj && obj.name) || '').trim();

    if (!name) return null;

    const gift: { name: string; description?: string } = { name };
    const desc = String((obj && obj.description) || '').trim();
    if (desc) gift.description = desc;

    return gift;
  },

  itemName,

  /**
   * After a gift is swiped, it enters the block-list; when liked, it also
   * enters the saved list. Dedup is case-insensitive.
   */
  applySwipe(
    state: ModeState,
    item: SwipeItem,
    decision: SwipeDecision
  ): ModeState {
    const gift = geschenkeMode.normalizeItem(item);

    if (!gift) {
      return {
        version: state && state.version ? state.version : 1,
        suggested: Array.isArray(state && state.suggested) ? state.suggested.slice() : [],
        liked: Array.isArray(state && state.liked) ? state.liked.slice() : [],
      };
    }

    const suggested = Array.isArray(state && state.suggested) ? state.suggested.slice() : [];
    const liked = Array.isArray(state && state.liked) ? state.liked.slice() : [];
    const giftName = normalizeName(itemName(gift));

    const hasSuggested = suggested.some((g) => normalizeName(itemName(g)) === giftName);
    if (!hasSuggested) {
      suggested.push(gift);
    }

    const hasLiked = liked.some((g) => normalizeName(itemName(g)) === giftName);
    if (decision === 'like' && !hasLiked) {
      liked.push(gift);
    }

    return {
      version: state && state.version ? state.version : 1,
      suggested,
      liked,
    };
  },

  /**
   * Format copy text: "- <gift name>" per line.
   */
  formatCopyText(items: SwipeItem[]): string {
    const list = Array.isArray(items) ? items : [];
    return list
      .map((item) => '- ' + String(itemName(item)).trim())
      .join('\n');
  },
};
