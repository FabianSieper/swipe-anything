/**
 * Brief lists (design §3.5, D42/D59) — the pure list computation for the
 * Agenten-Brief, the app's read-back path. The four swipe lists are derived
 * from the LIVE signals of the active key (never the stale *Map records);
 * the group context is read separately by the caller (getSection).
 *
 * Formulas (both families):
 * - unswiped = current − basis (deck mtg / given geschenke) − suggested −
 *   liked, via buildPool — identity-less items drop out with it (F8 edge).
 * - swiped = suggested ∪ liked, identity-deduped (first wins); geschenke's
 *   live `suggested` is the merged view (not-liked + liked), so the union
 *   is what makes the list correct for both shapes.
 * - liked = liked, RAW: identity-less items stay in (F8 — no crash).
 * - disliked = suggested − liked.
 *
 * Items leave this module in contract-3 shape (D74): MTG items are plain
 * strings; gift items carry only the field whitelist (id/name/description/
 * image/tags/price). The projection runs THROUGH the import normalizers —
 * the same code that shapes a paste into the app — so the brief can never
 * contradict the contract-3 guide it embeds: legacy `icon`, unknown
 * fields, oversized tags, non-http(s) images and untrimmed text are
 * normalized or dropped exactly like on import.
 */

import { buildPool } from '../core/pool';
import { itemIdentity, itemName } from '../core/names';
import type { SwipeItem, SwipeItemObject } from '../core/model/item';
import { mtgAdapter } from './mtg-adapter';
import { geschenkeAdapter } from './geschenke-adapter';
import { isAcceptableImageUrl, MAX_IMPORT_TAGS } from './paste-import';

/** The two registered families (the brief names them exactly). */
export type BriefFamily = 'mtg' | 'geschenke';

export interface BriefListsInput {
  family: BriefFamily;
  /** current[key] — the unswiped remainder of the active key. */
  current: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
  /** The dedup basis: deckCards (mtg) / givenCards (geschenke). */
  basis: SwipeItem[];
}

export interface BriefLists {
  unswiped: SwipeItem[];
  swiped: SwipeItem[];
  liked: SwipeItem[];
  disliked: SwipeItem[];
  /** The projected dedup basis — full list, unfiltered. */
  basis: SwipeItem[];
}

/**
 * MTG items leave as contract-3 strings: the import normalizer trims and
 * reduces a hand-edited object to its name (the card pool is name-only).
 */
function projectMtgCard(item: SwipeItem): SwipeItem {
  const normalized = mtgAdapter.normalizeImportItem(item);
  // F8 edge: a whitespace-only string has nothing to normalize to — it
  // survives (empty) in the raw lists and drops out of the identity ones.
  return normalized ?? itemName(item).trim();
}

/**
 * Gift items leave in contract-3 shape. The import normalizer IS the
 * contract-3 projector (whitelist, trims, tags cap, image scheme check,
 * name = id fallback) — reusing it keeps the brief consistent with the
 * guide it embeds. Identity-less items (F8 edge, hand-edited data) get
 * null from it; they survive in a raw shape with the same field rules.
 */
function projectGift(item: SwipeItem): SwipeItemObject {
  if (typeof item === 'string') return { name: item.trim() };
  const normalized = geschenkeAdapter.normalizeImportItem(item);
  if (normalized) return normalized as SwipeItemObject;

  // F8 fallback: keep whatever whitelisted fields the identity-less item
  // carries — normalized exactly like the import would.
  const gift = {} as SwipeItemObject;
  const description = typeof item.description === 'string' ? item.description.trim() : '';
  if (description) gift.description = description;
  if (isAcceptableImageUrl(item['image'])) {
    gift['image'] = (item['image'] as string).trim();
  }
  if (Array.isArray(item['tags'])) {
    const tags = (item['tags'] as unknown[])
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, MAX_IMPORT_TAGS);
    if (tags.length) gift['tags'] = tags;
  }
  const price = typeof item['price'] === 'string' ? (item['price'] as string).trim() : '';
  if (price) gift['price'] = price;
  return gift;
}

/** Computes the four brief lists + the projected basis from live signals. */
export function computeBriefLists(input: BriefListsInput): BriefLists {
  const project = input.family === 'mtg' ? projectMtgCard : projectGift;
  const current = input.current.map(project);
  const suggested = input.suggested.map(project);
  const liked = input.liked.map(project);
  const basis = input.basis.map(project);

  // unswiped (F8): buildPool drops identity-less candidates and subtracts
  // the basis plus everything already swiped (liked ⊆ suggested in both
  // families, but excluding all four keeps hand-edited data honest).
  const exclusions =
    input.family === 'mtg'
      ? { deck: basis, suggested, liked }
      : { given: basis, suggested, liked };
  const unswiped = buildPool(current, exclusions, itemIdentity);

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

  return { unswiped, swiped, liked, disliked, basis };
}
