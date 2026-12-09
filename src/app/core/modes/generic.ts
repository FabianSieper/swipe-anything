/**
 * Generic mode — the single swipe mode of R7 (D86).
 *
 * One item model (the plain object of core/model/item), one normalization
 * (the exhaustive field whitelist) and one bookkeeping rule: every swipe
 * lands in `suggested` (the block-list), a like additionally lands in
 * `liked`. Dedup runs on the item identity (id with name fallback), so
 * same-name items with distinct ids book separately.
 */

import type { SwipeItem, ModeDefinition, ModeState, SwipeDecision } from '../model/item';
import { itemName, itemIdentity } from '../names';

/** The optional rich fields of the whitelist — copied when set, never mutated. */
function copyOptionalFields(source: SwipeItem, target: SwipeItem): void {
  const id = typeof source.id === 'string' ? source.id.trim() : '';
  if (id) target.id = id;

  const description = typeof source.description === 'string' ? source.description.trim() : '';
  if (description) target.description = description;

  const image = typeof source.image === 'string' ? source.image.trim() : '';
  if (image) target.image = image;

  const price = typeof source.price === 'string' ? source.price.trim() : '';
  if (price) target.price = price;

  if (Array.isArray(source.tags)) {
    const tags = source.tags
      .map((tag) => String(tag).trim())
      .filter(Boolean);
    if (tags.length) target.tags = tags;
  }
}

/**
 * The generic mode definition.
 */
export const genericMode: ModeDefinition = {
  /**
   * Normalizes one item to its canonical form: `name` is required (an
   * item without one has nothing to display), every other field passes
   * through the whitelist trimmed — unknown fields never reach the model.
   */
  normalizeItem(entry: SwipeItem): SwipeItem | null {
    if (entry == null || typeof entry !== 'object') return null;
    const name = String(entry.name || '').trim();
    if (!name) return null;

    const item: SwipeItem = { name };
    copyOptionalFields(entry, item);
    return item;
  },

  itemName,

  /**
   * After an item is swiped it enters the block-list; when liked it also
   * enters the saved list. Dedup is identity-based (id with name fallback,
   * compared trim-and-lowercase).
   */
  applySwipe(
    state: ModeState,
    item: SwipeItem,
    decision: SwipeDecision
  ): ModeState {
    const version = state && state.version ? state.version : 1;
    const suggested = Array.isArray(state && state.suggested) ? state.suggested.slice() : [];
    const liked = Array.isArray(state && state.liked) ? state.liked.slice() : [];

    const normalized = genericMode.normalizeItem(item);
    if (!normalized) return { version, suggested, liked };

    const identity = itemIdentity(normalized);
    if (!suggested.some((entry) => itemIdentity(entry) === identity)) {
      suggested.push(normalized);
    }
    if (decision === 'like' && !liked.some((entry) => itemIdentity(entry) === identity)) {
      liked.push(normalized);
    }

    return { version, suggested, liked };
  },

  /**
   * Copy format (D91): one `<name>` per line — the name is the line, no
   * prefix. Whitespace-only names drop out.
   */
  formatCopyText(items: SwipeItem[]): string {
    const list = Array.isArray(items) ? items : [];
    return list
      .map((item) => String(itemName(item)).trim())
      .filter(Boolean)
      .join('\n');
  },
};
