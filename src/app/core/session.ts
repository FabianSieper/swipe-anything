/**
 * Swipe session — the state machine over a pre-filtered pool.
 */

import type { SwipeItem, SwipeDecision, SwipeResult, SwipeSession } from './model/item';

/**
 * Options for creating a session.
 */
export interface SessionOptions {
  initialLiked?: SwipeItem[];
  initialDisliked?: SwipeItem[];
}

/**
 * Creates a swipe session over a pre-filtered pool.
 *
 * @param pool - The list of items to swipe through.
 * @param options - Optional initial liked/disliked lists.
 * @returns A session object with methods to query and advance the pool.
 */
export function createSession(pool: SwipeItem[], options: SessionOptions = {}): SwipeSession {
  const list = Array.isArray(pool) ? pool.slice() : [];
  const total = list.length;
  const opts = options || {};
  const likes: SwipeItem[] = Array.isArray(opts.initialLiked) ? opts.initialLiked.slice() : [];
  const disliked: SwipeItem[] = Array.isArray(opts.initialDisliked) ? opts.initialDisliked.slice() : [];
  let index = 0;

  function current(): SwipeItem | null {
    return index < list.length ? list[index] : null;
  }

  function peek(offset: number = 1): SwipeItem | null {
    const target = index + (typeof offset === 'number' ? offset : 1);
    return target < list.length ? list[target] : null;
  }

  function remaining(): number {
    return list.length - index;
  }

  function isEmpty(): boolean {
    return index >= list.length;
  }

  function swipe(decision: SwipeDecision): SwipeResult | null {
    if (decision !== 'like' && decision !== 'nope') {
      throw new TypeError('decision must be "like" or "nope"');
    }

    const card = current();
    if (card === null) return null;

    index += 1;

    if (decision === 'like') {
      likes.push(card);
    } else {
      disliked.push(card);
    }

    return {
      card: getItemName(card),
      decision,
      remaining: remaining(),
      liked: decision === 'like',
    };
  }

  /**
   * Undoes the most recent swipe: restores the card to the top of the pool
   * and removes it from the session's like/dislike lists.
   */
  function undo(): SwipeItem | null {
    if (index === 0) return null;

    index -= 1;
    const card = list[index];

    const likeIndex = likes.indexOf(card);
    if (likeIndex !== -1) likes.splice(likeIndex, 1);

    const dislikeIndex = disliked.indexOf(card);
    if (dislikeIndex !== -1) disliked.splice(dislikeIndex, 1);

    return card;
  }

  return {
    current,
    peek,
    remaining,
    total: () => total,
    isEmpty,
    swipe,
    undo,
    likes: () => likes.slice(),
    disliked: () => disliked.slice(),
  };
}

/**
 * Extracts the name from an item (works with both string and object forms).
 */
function getItemName(item: SwipeItem): string {
  if (item == null) return '';
  return typeof item === 'string' ? item : (item.name || '');
}
