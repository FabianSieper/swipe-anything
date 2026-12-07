/**
 * Geschenke mode — gift ideas ({ name, description? }, keyed by person slug).
 */

import type { SwipeItem, SwipeItemObject, ModeDefinition, ModeState, SwipeDecision } from '../model/item';
import { itemName, itemIdentity } from '../names';

/**
 * Geschenke mode definition.
 */
export const geschenkeMode: ModeDefinition = {
  /**
   * A gift item is { name, description? } plus the optional D74 fields
   * (id/image/tags/price).
   */
  normalizeItem(entry: SwipeItem): SwipeItem | null {
    const obj = (typeof entry === 'string' ? { name: entry } : entry) as SwipeItemObject;
    const name = String((obj && obj.name) || '').trim();

    if (!name) return null;

    const gift: SwipeItemObject = { name };
    const desc = String((obj && obj.description) || '').trim();
    if (desc) gift.description = desc;

    // Optional rich fields (REQUIREMENTS.md §4 item 2, D74) survive
    // normalisation, so agent-attached id/tags/image/price ride through
    // swipes into liked.
    // No `icon` (D74) — the field set is id/name/description/image/tags/price.
    if (Array.isArray(obj['tags'])) {
      const tags = (obj['tags'] as unknown[]).map((t) => String(t).trim()).filter(Boolean);
      if (tags.length) gift['tags'] = tags;
    }
    for (const key of ['id', 'image', 'price'] as const) {
      const value = obj[key];
      if (typeof value === 'string' && value.trim()) gift[key] = value.trim();
    }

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
    // D74/W3: identity is id-with-name-fallback, so same-name gifts with
    // distinct ids book separately (the second like is not swallowed).
    const giftName = itemIdentity(gift);

    const hasSuggested = suggested.some((g) => itemIdentity(g) === giftName);
    if (!hasSuggested) {
      suggested.push(gift);
    }

    const hasLiked = liked.some((g) => itemIdentity(g) === giftName);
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
