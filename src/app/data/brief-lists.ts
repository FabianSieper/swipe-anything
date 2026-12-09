/**
 * Brief lists (design §3.5, D42/D59; R7 contract 4, D60) — the pure list
 * computation for the agent brief, the app's read-back path. The four
 * swipe lists are derived from the LIVE signals of the active key (never
 * the stale *Map records); the group context is read separately by the
 * caller (getSection).
 *
 * Formulas (D60 — the deck/given basis is gone, the agent tracks
 * exclusions itself):
 * - unswiped = current − suggested − liked, via buildPool — identity-less
 *   items drop out with it (F8 edge).
 * - swiped = suggested ∪ liked, identity-deduped (first wins); `suggested`
 *   is the full block-list (liked items stay in it), so the union is the
 *   correct shape.
 * - liked = liked, RAW: identity-less items stay in (F8 — no crash).
 * - disliked = suggested − liked.
 *
 * Items leave this module in contract-4 shape (D86): the generic object
 * with the field whitelist. The projection runs THROUGH the import
 * normalizer — the same code that shapes a paste into the app — so the
 * brief can never contradict the contract guide it embeds: unknown fields,
 * oversized tags, non-http(s) images and untrimmed text are normalized or
 * dropped exactly like on import.
 */

import { buildPool } from '../core/pool';
import { itemIdentity } from '../core/names';
import type { SwipeItem } from '../core/model/item';
import { normalizeImportItem, isAcceptableImageUrl, MAX_IMPORT_TAGS } from './paste-import';

export interface BriefListsInput {
  /** current[key] — the unswiped remainder of the active key. */
  current: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
}

export interface BriefLists {
  unswiped: SwipeItem[];
  swiped: SwipeItem[];
  liked: SwipeItem[];
  disliked: SwipeItem[];
}

/**
 * Contract-4 projection: the import normalizer IS the contract projector
 * (whitelist, trims, tags cap, image scheme check) — reusing it keeps the
 * brief consistent with the guide it embeds. Identity-less items (F8 edge,
 * hand-edited data — an item without a `name`) get null from it; they
 * survive in a raw shape with the same field rules.
 */
function projectItem(item: SwipeItem): SwipeItem {
  const normalized = normalizeImportItem(item);
  if (normalized) return normalized;

  // F8 fallback: keep whatever whitelisted fields the name-less item
  // carries — normalized exactly like the import would.
  const out: SwipeItem = { name: '' };
  const description = typeof item.description === 'string' ? item.description.trim() : '';
  if (description) out.description = description;
  if (isAcceptableImageUrl(item.image)) {
    out.image = String(item.image).trim();
  }
  if (Array.isArray(item.tags)) {
    const tags = item.tags
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, MAX_IMPORT_TAGS);
    if (tags.length) out.tags = tags;
  }
  const price = typeof item.price === 'string' ? item.price.trim() : '';
  if (price) out.price = price;
  return out;
}

/** Computes the four brief lists from live signals. */
export function computeBriefLists(input: BriefListsInput): BriefLists {
  const current = input.current.map(projectItem);
  const suggested = input.suggested.map(projectItem);
  const liked = input.liked.map(projectItem);

  // unswiped (F8): buildPool drops identity-less candidates and subtracts
  // everything already swiped (liked ⊆ suggested, but excluding both keeps
  // hand-edited data honest).
  const unswiped = buildPool(current, { suggested, liked });

  // swiped (F8): the union, identity-deduped, first wins; identity-less
  // items have no stable identity to hand an agent — they drop out.
  const swiped: SwipeItem[] = [];
  const seen = new Set<string>();
  for (const item of [...suggested, ...liked]) {
    const identity = itemIdentity(item);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    swiped.push(item);
  }

  // disliked: swiped but not liked — identity-wise, identity-less out.
  const likedIdentities = new Set(liked.map(itemIdentity));
  const disliked = suggested.filter((item) => {
    const identity = itemIdentity(item);
    return !!identity && !likedIdentities.has(identity);
  });

  return { unswiped, swiped, liked, disliked };
}
