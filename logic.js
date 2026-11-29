/* MTG Tinder — pure core logic.
 * No DOM, no fetch. Runs in Node (tests) and in the browser (inlined into the HTML). */
(function (root, factory) {
  if (typeof module === "object" && typeof module.exports === "object") {
    module.exports = factory();
  } else {
    root.MtgTinder = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function normalizeName(s) {
    return String(s == null ? "" : s).trim().toLowerCase();
  }

  /* Builds the suggestion pool: removes deck cards and every card in the
   * already-suggested set (seed + dynamically swiped cards). */
  function buildPool(candidates, exclusions) {
    const blocked = new Set();
    const ex = exclusions || {};
    for (const list of [ex.deck, ex.suggested]) {
      if (Array.isArray(list)) {
        for (const s of list) blocked.add(normalizeName(s));
      }
    }
    const list = Array.isArray(candidates) ? candidates : [];
    return list.filter((card) => card && !blocked.has(normalizeName(card.name)));
  }

  /* The swipe state machine over a pre-filtered pool. */
  function createSession(pool, options) {
    const list = Array.isArray(pool) ? pool.slice() : [];
    const total = list.length;
    const opts = options || {};
    const likes = Array.isArray(opts.initialLiked) ? opts.initialLiked.slice() : [];
    const disliked = Array.isArray(opts.initialDisliked) ? opts.initialDisliked.slice() : [];
    let index = 0;

    function current() {
      return index < list.length ? list[index] : null;
    }

    function peek(offset) {
      const target = index + (typeof offset === "number" ? offset : 1);
      return target < list.length ? list[target] : null;
    }

    function remaining() {
      return list.length - index;
    }

    function isEmpty() {
      return index >= list.length;
    }

    function swipe(decision) {
      if (decision !== "like" && decision !== "nope") {
        throw new TypeError('decision must be "like" or "nope"');
      }
      const card = current();
      if (card === null) return null;
      index += 1;
      if (decision === "like") likes.push(card);
      else disliked.push(card);
      return {
        card: card.name,
        decision: decision,
        remaining: remaining(),
        liked: decision === "like",
      };
    }

    /* Undoes the most recent swipe: restores the card to the top of the pool
     * and removes it from the session's like/dislike lists. */
    function undo() {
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
      current: current,
      peek: peek,
      remaining: remaining,
      total: function () {
        return total;
      },
      isEmpty: isEmpty,
      swipe: swipe,
      undo: undo,
      likes: function () {
        return likes.slice();
      },
      disliked: function () {
        return disliked.slice();
      },
    };
  }

  /* After a card has been tindered (swiped), it must enter the block-list of
   * already-suggested cards; if it was liked, it also enters the saved list. */
  function applySwipe(state, cardName, decision) {
    const suggested = Array.isArray(state && state.suggested) ? state.suggested.slice() : [];
    const liked = Array.isArray(state && state.liked) ? state.liked.slice() : [];
    if (!suggested.includes(cardName)) suggested.push(cardName);
    if (decision === "like" && !liked.includes(cardName)) liked.push(cardName);
    return { version: state && state.version ? state.version : 1, suggested: suggested, liked: liked };
  }

  function formatCopyText(likes) {
    const list = Array.isArray(likes) ? likes : [];
    return list.map((card) => "1x " + card.name).join("\n");
  }

  return {
    normalizeName: normalizeName,
    buildPool: buildPool,
    createSession: createSession,
    applySwipe: applySwipe,
    formatCopyText: formatCopyText,
  };
});
