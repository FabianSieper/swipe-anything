/* Tinder — pure core logic (shared base).
 * No DOM, no fetch. Runs in Node (tests) and in the browser (inlined into the HTML).
 *
 * The core is shared across swipeable themes ("modes"). Each mode in MODES
 * defines how its items are normalized and how the swipe bookkeeping works:
 *   - mtg:      card suggestions (plain strings, keyed by Archidekt link)
 *   - geschenke: gift ideas ({ name, description? }, keyed by person slug)
 * The swipe state machine (createSession), the pool builder (buildPool) and the
 * shared helpers (normalizeName, itemName, normalizeKey) work for every mode.
 */
(function (root, factory) {
  if (typeof module === "object" && typeof module.exports === "object") {
    module.exports = factory();
  } else {
    root.TinderCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function normalizeName(s) {
    return String(s == null ? "" : s).trim().toLowerCase();
  }

  /* Works with an item object ({ name, ... }) or a plain string. */
  function itemName(entry) {
    if (entry == null) return "";
    return typeof entry === "string" ? entry : (entry.name || "");
  }

  /* Normalizes a picker key (an Archidekt link or a person slug). */
  function normalizeKey(raw) {
    var s = String(raw || "").trim().replace(/\/+$/, "");
    return s || null;
  }

  /* Builds the suggestion pool: removes every item in the exclusion sets
   * (deck/given + suggested, whichever the caller passes) by normalized name. */
  function buildPool(candidates, exclusions) {
    var blocked = new Set();
    var ex = exclusions || {};
    for (var k in ex) {
      var list = ex[k];
      if (Array.isArray(list)) {
        for (var j = 0; j < list.length; j++) {
          var name = itemName(list[j]);
          if (name) blocked.add(normalizeName(name));
        }
      }
    }
    var list = Array.isArray(candidates) ? candidates : [];
    return list.filter(function (item) {
      var name = itemName(item);
      return name && !blocked.has(normalizeName(name));
    });
  }

  /* The swipe state machine over a pre-filtered pool. */
  function createSession(pool, options) {
    var list = Array.isArray(pool) ? pool.slice() : [];
    var total = list.length;
    var opts = options || {};
    var likes = Array.isArray(opts.initialLiked) ? opts.initialLiked.slice() : [];
    var disliked = Array.isArray(opts.initialDisliked) ? opts.initialDisliked.slice() : [];
    var index = 0;

    function current() {
      return index < list.length ? list[index] : null;
    }

    function peek(offset) {
      var target = index + (typeof offset === "number" ? offset : 1);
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
      var card = current();
      if (card === null) return null;
      index += 1;
      if (decision === "like") likes.push(card);
      else disliked.push(card);
      return {
        card: itemName(card),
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
      var card = list[index];
      var likeIndex = likes.indexOf(card);
      if (likeIndex !== -1) likes.splice(likeIndex, 1);
      var dislikeIndex = disliked.indexOf(card);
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

  var MODES = {
    mtg: {
      id: "mtg",
      /* A card item is a plain string (an English card name). */
      normalizeItem: function (entry) {
        var name = String(itemName(entry)).trim();
        return name || null;
      },
      /* Dedups a list of card names case-insensitively, keeping the first. */
      normalizeItems: function (list) {
        var seen = new Set();
        var out = [];
        var items = Array.isArray(list) ? list : [];
        for (var i = 0; i < items.length; i++) {
          var name = String(itemName(items[i])).trim();
          if (!name) continue;
          var key = normalizeName(name);
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(name);
        }
        return out;
      },
      itemName: itemName,
      /* After a card is swiped, it enters the block-list; when liked, it also
       * enters the saved list. Dedup is exact (case-sensitive), matching the
       * original MTG behaviour. */
      applySwipe: function (state, item, decision) {
        var suggested = Array.isArray(state && state.suggested) ? state.suggested.slice() : [];
        var liked = Array.isArray(state && state.liked) ? state.liked.slice() : [];
        var name = String(itemName(item)).trim();
        if (!name) return { version: state && state.version ? state.version : 1, suggested: suggested, liked: liked };
        if (suggested.indexOf(name) === -1) suggested.push(name);
        if (decision === "like" && liked.indexOf(name) === -1) liked.push(name);
        return { version: state && state.version ? state.version : 1, suggested: suggested, liked: liked };
      },
      formatCopyText: function (likes) {
        var list = Array.isArray(likes) ? likes : [];
        return list.map(function (item) { return "1x " + String(itemName(item)).trim(); }).join("\n");
      },
    },

    geschenke: {
      id: "geschenke",
      /* A gift item is { name, description? }. */
      normalizeItem: function (entry) {
        var obj = typeof entry === "string" ? { name: entry } : entry;
        var name = String((obj && obj.name) || "").trim();
        if (!name) return null;
        var gift = { name: name };
        var desc = String((obj && obj.description) || "").trim();
        if (desc) gift.description = desc;
        return gift;
      },
      /* Dedups a list of gifts case-insensitively by name, keeping the first. */
      normalizeItems: function (list) {
        var seen = new Set();
        var out = [];
        var items = Array.isArray(list) ? list : [];
        for (var i = 0; i < items.length; i++) {
          var gift = MODES.geschenke.normalizeItem(items[i]);
          if (!gift) continue;
          var key = normalizeName(gift.name);
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(gift);
        }
        return out;
      },
      itemName: itemName,
      /* After a gift is swiped, it enters the block-list; when liked, it also
       * enters the saved list. Dedup is case-insensitive. */
      applySwipe: function (state, item, decision) {
        var gift = MODES.geschenke.normalizeItem(item);
        if (!gift) {
          return {
            version: state && state.version ? state.version : 1,
            suggested: Array.isArray(state && state.suggested) ? state.suggested.slice() : [],
            liked: Array.isArray(state && state.liked) ? state.liked.slice() : [],
          };
        }
        var suggested = Array.isArray(state && state.suggested) ? state.suggested.slice() : [];
        var liked = Array.isArray(state && state.liked) ? state.liked.slice() : [];
        var hasSuggested = suggested.some(function (g) { return normalizeName(itemName(g)) === normalizeName(gift.name); });
        if (!hasSuggested) suggested.push(gift);
        var hasLiked = liked.some(function (g) { return normalizeName(itemName(g)) === normalizeName(gift.name); });
        if (decision === "like" && !hasLiked) liked.push(gift);
        return { version: state && state.version ? state.version : 1, suggested: suggested, liked: liked };
      },
      formatCopyText: function (likes) {
        var list = Array.isArray(likes) ? likes : [];
        return list.map(function (item) { return "- " + String(itemName(item)).trim(); }).join("\n");
      },
    },
  };

  return {
    normalizeName: normalizeName,
    itemName: itemName,
    normalizeKey: normalizeKey,
    buildPool: buildPool,
    createSession: createSession,
    MODES: MODES,
  };
});
