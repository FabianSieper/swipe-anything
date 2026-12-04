/**
 * Geschenke mode — gift ideas ({ name, description? }, keyed by person slug).
 */

import type { SwipeItem, ModeDefinition, ModeState, SwipeDecision } from '../model/item';

/**
 * Extracts the name from an item.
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
 * Geschenke mode definition.
 */
export const geschenkeMode: ModeDefinition = {
  id: 'geschenke',

  /**
   * A gift item is { name, description? }.
   */
  normalizeItem(entry: SwipeItem): any {
    const obj = typeof entry === 'string' ? { name: entry } : entry;
    const name = String((obj && obj.name) || '').trim();

    if (!name) return null;

    const gift: { name: string; description?: string } = { name };
    const desc = String((obj && obj.description) || '').trim();
    if (desc) gift.description = desc;

    return gift;
  },

  /**
   * Dedups a list of gifts case-insensitively by name, keeping the first.
   */
  normalizeItems(list: SwipeItem[]): any[] {
    const seen = new Set<string>();
    const out: any[] = [];
    const items = Array.isArray(list) ? list : [];

    for (let i = 0; i < items.length; i++) {
      const gift = geschenkeMode.normalizeItem(items[i]);
      if (!gift) continue;

      const key = normalizeName(gift.name);
      if (seen.has(key)) continue;

      seen.add(key);
      out.push(gift);
    }

    return out;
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

    const hasSuggested = suggested.some((g) => normalizeName(itemName(g)) === normalizeName(gift.name));
    if (!hasSuggested) {
      suggested.push(gift);
    }

    const hasLiked = liked.some((g) => normalizeName(itemName(g)) === normalizeName(gift.name));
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
