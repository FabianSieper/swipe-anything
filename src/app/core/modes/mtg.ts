/**
 * MTG mode — card suggestions (plain strings, keyed by Archidekt link).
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
 * MTG mode definition.
 */
export const mtgMode: ModeDefinition = {
  id: 'mtg',

  /**
   * A card item is a plain string (an English card name).
   */
  normalizeItem(entry: SwipeItem): any {
    const name = String(itemName(entry)).trim();
    return name || null;
  },

  /**
   * Dedups a list of card names case-insensitively, keeping the first.
   */
  normalizeItems(list: SwipeItem[]): any[] {
    const seen = new Set<string>();
    const out: any[] = [];
    const items = Array.isArray(list) ? list : [];

    for (let i = 0; i < items.length; i++) {
      const name = String(itemName(items[i])).trim();
      if (!name) continue;

      const key = normalizeName(name);
      if (seen.has(key)) continue;

      seen.add(key);
      out.push(name);
    }

    return out;
  },

  itemName,

  /**
   * After a card is swiped, it enters the block-list; when liked, it also
   * enters the saved list. Dedup is exact (case-sensitive), matching the
   * original MTG behaviour.
   */
  applySwipe(
    state: ModeState,
    item: SwipeItem,
    decision: SwipeDecision
  ): ModeState {
    const suggested = Array.isArray(state && state.suggested) ? state.suggested.slice() : [];
    const liked = Array.isArray(state && state.liked) ? state.liked.slice() : [];

    const name = String(itemName(item)).trim();

    if (!name) {
      return {
        version: state && state.version ? state.version : 1,
        suggested,
        liked,
      };
    }

    if (suggested.indexOf(name) === -1) {
      suggested.push(name);
    }

    if (decision === 'like' && liked.indexOf(name) === -1) {
      liked.push(name);
    }

    return {
      version: state && state.version ? state.version : 1,
      suggested,
      liked,
    };
  },

  /**
   * Format copy text: "1x <card name>" per line.
   */
  formatCopyText(items: SwipeItem[]): string {
    const list = Array.isArray(items) ? items : [];
    return list
      .map((item) => '1x ' + String(itemName(item)).trim())
      .join('\n');
  },
};
