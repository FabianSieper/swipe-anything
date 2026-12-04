/* Tinder — UI (shared base, mode-switchable).
 * Runs inside the inlined HTML (after logic.js). Reads data from the local server.
 *
 * One shell, two modes ("mtg" = card suggestions, "geschenke" = gift ideas),
 * switchable in the UI. The mode is stored in localStorage ("tinder-mode") and
 * drives body[data-mode], the 3D background palette, the static strings and the
 * data layer. Mode-specific logic lives in the MODE_ADAPTERS table below;
 * everything else (drag/tilt/zoom/panels/keyboard/picker) is shared.
 *
 * Data model (keyed by Archidekt link):
 *   /mtg/suggestions.json        → { version, current: {link: [cards]}, deck: {link: [cards]}, meta: {link: {name, commander, colors, colorIdentity}} }
 *   /mtg/suggested.json          → { version, suggested: {link: [cards]} }
 *   /mtg/liked.json              → { version, liked: {link: [cards]} }
 *   /mtg/commander-suggestions.json / commander-suggested.json / commander-liked.json → same shapes (commanders feature)
 *
 * Data model (keyed by person slug):
 *   /geschenke/suggestions.json  → { version, current: {key: [gifts]}, given: {key: [gifts]}, meta: {key: {name, occasion, budget, ...}} }
 *   /geschenke/suggested.json    → { version, suggested: {key: [gifts]} }  (disjoint from liked)
 *   /geschenke/liked.json        → { version, liked: {key: [gifts]} }
 *
 * A gift is { name, description? }.
 */
(function () {
  "use strict";

  var TinderCore = window.TinderCore;
  var MODES = TinderCore.MODES;
  var buildPool = TinderCore.buildPool;
  var createSession = TinderCore.createSession;

  /* ─────────────────────────────────────────────────────────────
   * Per-mode UI strings.
   * ──────────────────────────────────────────────────────────── */
  var STRINGS = {
    mtg: {
      lang: "en",
      title: "MTG Tinder",
      emoji: "🃏",
      logoText: 'MTG <strong>Tinder</strong>',
      badgeLike: "LIKE",
      badgeNope: "NOPE",
      hint: "← reject · → like · Space: Zoom",
      emptyTitle: "All done",
      emptyHint: 'To load more suggestions, let an LLM agent fill the file — see the <strong>mtg-tinder-suggestions</strong> skill — then reload the app.',
      emptySummary: null,
      progressUnit: "cards",
      panelLikedTitle: "💘 Liked cards",
      panelSuggestedTitle: "🚫 Already suggested",
      panelEmptyLiked: "No liked cards yet.<br>Swipe right or tap ♥.",
      panelEmptySuggested: "No suggested cards yet.",
      copyButton: "Copy list",
      closeButton: "Close",
      copyToast: function (n) { return "Copied: " + n + " cards"; },
      noLikedToast: "No liked cards",
      noSuggestedToast: "No suggested cards",
      copyFailed: "Copy failed — please copy manually",
      copiedOne: function (n) { return "Copied: " + n; },
      undoNothing: "Nothing to undo",
      undoToast: function (n) { return "Undo: " + n; },
      saveFailed: function (m) { return "Save failed: " + m; },
      overlayTitle: "App unreachable",
      pickerTitle: "Active deck",
      pickerLabel: "Decks",
      pickerAria: "Decks",
      btnSuggestedTitle: "Already-suggested cards",
      btnMatchesTitle: "Liked cards",
      btnLikeTitle: "Like (→)",
      btnNopeTitle: "Reject (←)",
      btnUndoTitle: "Undo (last swipe)",
      tabs: true,
    },
    geschenke: {
      lang: "de",
      title: "Geschenke-Tinder",
      emoji: "🎁",
      logoText: 'Geschenke <strong>Tinder</strong>',
      badgeLike: "Gefällt",
      badgeNope: "Nein",
      hint: "← ablehnen · → gefallen · Leertaste: Zoom",
      emptyTitle: "Alles erledigt",
      emptyHint: 'Neue Ideen: LLM-Agent befüllen lassen (Skill: <strong>geschenke-tinder-suggestions</strong>), dann App neu laden.',
      emptySummary: function (liked, rejected) { return "💘 " + liked + " gefällt · 🚫 " + rejected + " abgelehnt"; },
      progressUnit: "Ideen",
      panelLikedTitle: "💘 Gewünscht",
      panelSuggestedTitle: "🚫 Bereits vorgeschlagen",
      panelEmptyLiked: "Noch keine Wunsch-Ideen.<br>Swipe nach rechts oder tippe auf ♥.",
      panelEmptySuggested: "Noch keine Vorschläge.",
      copyButton: "Liste kopieren",
      closeButton: "Schließen",
      copyToast: function (n) { return "Kopiert: " + n + " Ideen"; },
      noLikedToast: "Keine Wunsch-Ideen",
      noSuggestedToast: "Keine Vorschläge",
      copyFailed: "Kopieren fehlgeschlagen — bitte manuell kopieren",
      copiedOne: function (n) { return "Kopiert: " + n; },
      undoNothing: "Nichts zum Rückgängigmachen",
      undoToast: function (n) { return "Rückgängig: " + n; },
      saveFailed: function (m) { return "Fehler beim Speichern: " + m; },
      overlayTitle: "App nicht erreichbar",
      pickerTitle: "Aktive Person",
      pickerLabel: "Personen",
      pickerAria: "Personen",
      btnSuggestedTitle: "Bereits vorgeschlagen",
      btnMatchesTitle: "Gewünschte Ideen",
      btnLikeTitle: "Gefallen (→)",
      btnNopeTitle: "Ablehnen (←)",
      btnUndoTitle: "Rückgängig (letzter Swipe)",
      tabs: false,
    },
  };

  /* ─────────────────────────────────────────────────────────────
   * Per-mode data layer. Everything the UI needs from the backend
   * lives here; the rest of the app is shared.
   * ──────────────────────────────────────────────────────────── */
  var ADAPTERS = {
    mtg: {
      id: "mtg",
      storageKey: "mtg-tinder-deck",
      endpoints: function (feature) {
        var prefix = feature === "commanders" ? "commander-" : "";
        return {
          suggestions: "/mtg/" + prefix + "suggestions.json",
          suggested: "/mtg/" + prefix + "suggested.json",
          liked: "/mtg/" + prefix + "liked.json",
          postSuggestions: "/mtg/" + prefix + "suggestions",
          postSuggested: "/mtg/" + prefix + "suggested",
          postLiked: "/mtg/" + prefix + "liked",
        };
      },
      currentKey: function (app) { return app.archLink; },
      pickerKeys: function (app) { return app.decks; },
      pickerLabel: function (app, key) {
        var slug = String(key).replace(/\/+$/, "").split("/").pop() || String(key);
        var label = slug
          .split(/[^a-zA-Z0-9]+/)
          .filter(Boolean)
          .map(function (word) { return word.charAt(0).toUpperCase() + word.slice(1); })
          .join(" ");
        return (app.deckMeta[key] && app.deckMeta[key].name) || label;
      },
      pickerMeta: function (app, key) {
        var meta = app.deckMeta[key];
        if (!meta) return "";
        var parts = [];
        if (meta.commander) parts.push(String(meta.commander));
        if (Array.isArray(meta.colors) && meta.colors.length) parts.push(meta.colors.join(" / "));
        return parts.join(" · ");
      },
      pickerInitials: function (app, key) {
        var name = String(ADAPTERS.mtg.pickerLabel(app, key)).trim();
        var words = name.split(/\s+/).filter(Boolean);
        if (!words.length) return "?";
        if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
        return (words[0][0] + words[words.length - 1][0]).toUpperCase();
      },
      /* Picker candidates: decks with current or suggested (active always kept). */
      pickerCandidates: function (app) {
        var out = app.decks.filter(function (link) {
          var current = app.currentMap[link] || [];
          var suggested = app.suggestedMap[link] || [];
          return current.length > 0 || suggested.length > 0;
        });
        if (app.archLink && out.indexOf(app.archLink) === -1) out.push(app.archLink);
        return out;
      },
      saveCurrentCards: function (app) {
        var ep = ADAPTERS.mtg.endpoints(app.feature);
        return postJSON(ep.postSuggestions, { archLink: app.archLink, cards: app.currentCards }, "/mtg/suggestions");
      },
      saveSuggested: function (app) {
        var ep = ADAPTERS.mtg.endpoints(app.feature);
        return postJSON(ep.postSuggested, { archLink: app.archLink, suggested: app.suggested }, "/mtg/suggested");
      },
      saveLiked: function (app) {
        var ep = ADAPTERS.mtg.endpoints(app.feature);
        return postJSON(ep.postLiked, { archLink: app.archLink, liked: app.liked }, "/mtg/liked");
      },
      /* The picker value is the Archidekt link (stored per deck). */
      isKeyActive: function (app, key) { return key === app.archLink; },
      setKey: function (app, key) { app.archLink = key; },
    },

    geschenke: {
      id: "geschenke",
      storageKey: "geschenke-tinder-person",
      endpoints: function () {
        return {
          suggestions: "/geschenke/suggestions.json",
          suggested: "/geschenke/suggested.json",
          liked: "/geschenke/liked.json",
          postSuggestions: "/geschenke/suggestions",
          postSuggested: "/geschenke/suggested",
          postLiked: "/geschenke/liked",
        };
      },
      currentKey: function (app) { return app.personKey; },
      pickerKeys: function (app) { return app.people; },
      pickerLabel: function (app, key) {
        var meta = app.meta[key] || {};
        return (meta.name && String(meta.name).trim()) || key;
      },
      pickerMeta: function (app, key) {
        var meta = app.meta[key] || {};
        var parts = [];
        if (meta.occasion) parts.push(String(meta.occasion));
        if (meta.budget) parts.push(String(meta.budget) + " €");
        return parts.join(" · ");
      },
      pickerInitials: function (app, key) {
        var name = String(ADAPTERS.geschenke.pickerLabel(app, key)).trim();
        var words = name.split(/\s+/).filter(Boolean);
        if (!words.length) return "?";
        if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
        return (words[0][0] + words[words.length - 1][0]).toUpperCase();
      },
      pickerCandidates: function (app) {
        var out = app.people.filter(function (key) {
          var current = app.currentMap[key] || [];
          var suggested = app.suggestedMap[key] || [];
          return current.length > 0 || suggested.length > 0;
        });
        if (app.personKey && out.indexOf(app.personKey) === -1) out.push(app.personKey);
        return out;
      },
      saveCurrentCards: function (app) {
        return postJSON("/geschenke/suggestions", { key: app.personKey, cards: app.currentCards }, "/geschenke/suggestions");
      },
      saveSuggested: function (app) {
        /* suggested.json holds only not-liked gifts (disjoint from liked.json) */
        var notLiked = app.suggested.filter(function (gift) { return !isLiked(app, gift); });
        return postJSON("/geschenke/suggested", { key: app.personKey, suggested: notLiked }, "/geschenke/suggested");
      },
      saveLiked: function (app) {
        return postJSON("/geschenke/liked", { key: app.personKey, liked: app.liked }, "/geschenke/liked");
      },
      isKeyActive: function (app, key) { return key === app.personKey; },
      setKey: function (app, key) { app.personKey = key; },
    },
  };

  /* ─────────────────────────────────────────────────────────────
   * App state + mode
   * ──────────────────────────────────────────────────────────── */
  var currentMode = (document.body.dataset && document.body.dataset.mode) === "geschenke" ? "geschenke" : "mtg";
  var strings = STRINGS[currentMode];
  var adapter = ADAPTERS[currentMode];

  var app = {
    feature: "cards", // mtg: "cards" | "commanders"; geschenke: "cards" (unused)
    archLink: null, // mtg: active Archidekt link
    personKey: null, // geschenke: active person slug
    decks: [], // mtg: available Archidekt links (from the deck section)
    people: [], // geschenke: available person slugs (from the meta section)
    meta: {}, // geschenke: { key: { name, occasion, budget, ... } }
    deckMeta: {}, // mtg: { link: { name, commander, colors, colorIdentity } }
    currentMap: {}, // { key: [items] } — current suggestions per key
    suggestedMap: {}, // { key: [items] } — already-made list per key
    currentCards: [], // current suggestions for the active key (strings for mtg, gift objects for geschenke)
    deckCards: [], // mtg: deck cards for the active link
    givenCards: [], // geschenke: given (excluded) gifts for the active person
    suggested: [], // already-made (block-list) for the active key
    liked: [], // favorites for the active key
    session: null,
    undoStack: [], // [{ name, index }] — position of each swiped card in currentCards
    swipeTimer: null, // pending end-of-swipe render (cleared on key/feature switch)
    cache: new Map(), // card name → fetched data (mtg only)
    animating: false,
    zoomed: false,
    wasZoomed: false,
    lastOverCard: null,
  };

  function $(id) { return document.getElementById(id); }

  /* ─────────────────────────────────────────────────────────────
   * Small helpers
   * ──────────────────────────────────────────────────────────── */
  function isLiked(appRef, gift) {
    var key = String((gift && gift.name) || "").trim().toLowerCase();
    return appRef.liked.some(function (g) {
      return String((g && g.name) || "").trim().toLowerCase() === key;
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function itemName(item) { return TinderCore.itemName(item); }

  async function fetchJSON(path) {
    var res = await fetch(path, { cache: "no-store" });
    if (!res.ok) {
      var detail = "";
      try {
        var body = await res.json();
        if (body && body.error) detail = " " + body.error;
      } catch (e) { /* ignore */ }
      throw new Error(path + ": " + res.status + detail);
    }
    return await res.json();
  }

  async function postJSON(path, body, label) {
    var res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(label + ": " + res.status);
    return await res.json();
  }

  function showOverlay(title, sub) {
    $("overlay-title").textContent = title;
    $("overlay-sub").textContent = sub;
    $("overlay").classList.add("show");
    $("overlay").setAttribute("aria-hidden", "false");
  }

  function hideOverlay() {
    $("overlay").classList.remove("show");
    $("overlay").setAttribute("aria-hidden", "true");
  }

  function showErrorOverlay(title, text) {
    showOverlay(title, text);
  }

  function showToast(text) {
    var toast = $("toast");
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () { toast.classList.remove("show"); }, 2400);
  }

  /* ─────────────────────────────────────────────────────────────
   * MTG: card data (server proxy + direct Scryfall fallback)
   * ──────────────────────────────────────────────────────────── */
  async function fetchCardData(name) {
    if (app.cache.has(name)) return app.cache.get(name);
    var result = await fetchCardDataViaServer(name);
    if (!result) result = await fetchCardDataFromScryfall(name);
    if (result) app.cache.set(name, result);
    return result;
  }

  async function fetchCardDataViaServer(name) {
    try {
      var res = await fetch("/mtg/card?name=" + encodeURIComponent(name), { cache: "no-store" });
      if (!res.ok) return null;
      var result = await res.json();
      if (!result || !result.name) return null;
      return result;
    } catch (error) {
      return null;
    }
  }

  async function fetchCardDataFromScryfall(name) {
    try {
      var res = await fetch("https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(name));
      if (!res.ok) return null;
      var card = await res.json();
      if (!card || !card.name) return null;
      return {
        name: card.name,
        manaCost: card.mana_cost || "",
        typeLine: card.type_line || "",
        oracleText: card.oracle_text || "",
        edhrecRank: typeof card.edhrec_rank === "number" ? card.edhrec_rank : null,
        image: (card.image_uris && (card.image_uris.normal || card.image_uris.large || card.image_uris.art_crop)) || null,
        priceEur: (card.prices && card.prices.eur) || null,
        priceUsd: (card.prices && card.prices.usd) || null,
      };
    } catch (error) {
      return null;
    }
  }

  /* ─────────────────────────────────────────────────────────────
   * Loading + session
   * ──────────────────────────────────────────────────────────── */
  async function loadData() {
    if (currentMode === "mtg") return loadDataMtg();
    return loadDataGeschenke();
  }

  async function loadDataMtg() {
    var ep = adapter.endpoints(app.feature);
    var results = await Promise.all([
      fetchJSON(ep.suggestions),
      fetchJSON(ep.suggested),
      fetchJSON(ep.liked),
      fetchJSON("/mtg/suggestions.json"), // shared deck list (always)
    ]);
    var suggestionsFile = results[0];
    var suggestedFile = results[1];
    var likedFile = results[2];
    var deckFile = results[3];
    var deckSection = (deckFile && deckFile.deck) || {};
    var metaSection = (deckFile && deckFile.meta) || {};
    app.deckMeta = metaSection;
    app.decks = Object.keys(deckSection).sort();
    if (!app.decks.length) {
      throw new Error("No deck loaded yet — run scripts/load-deck.mjs with an Archidekt URL");
    }
    var current = (suggestionsFile && suggestionsFile.current) || {};
    var suggested = (suggestedFile && suggestedFile.suggested) || {};
    var liked = (likedFile && likedFile.liked) || {};
    app.currentMap = current;
    app.suggestedMap = suggested;
    if (!app.archLink || app.decks.indexOf(app.archLink) === -1) {
      var stored = null;
      try { stored = window.localStorage.getItem(adapter.storageKey); } catch (e) { /* ignore */ }
      var candidates = adapter.pickerCandidates(app);
      var fallback = candidates[0] || app.decks[0];
      app.archLink = stored && app.decks.indexOf(stored) !== -1 ? stored : fallback;
    }
    app.currentCards = Array.isArray(current[app.archLink]) ? current[app.archLink].slice() : [];
    app.suggested = Array.isArray(suggested[app.archLink]) ? suggested[app.archLink].slice() : [];
    app.liked = Array.isArray(liked[app.archLink]) ? liked[app.archLink].slice() : [];
    app.deckCards = Array.isArray(deckSection[app.archLink]) ? deckSection[app.archLink].slice() : [];
    buildSession();
    populatePicker();
    updateTabButtons();
    updatePickerChip();
  }

  async function loadDataGeschenke() {
    var results = await Promise.all([
      fetchJSON("/geschenke/suggestions.json"),
      fetchJSON("/geschenke/suggested.json"),
      fetchJSON("/geschenke/liked.json"),
    ]);
    var suggestionsFile = results[0];
    var suggestedFile = results[1];
    var likedFile = results[2];
    var meta = (suggestionsFile && suggestionsFile.meta) || {};
    var given = (suggestionsFile && suggestionsFile.given) || {};
    app.meta = meta;
    app.people = Object.keys(meta).sort(function (a, b) {
      var an = (meta[a] && meta[a].name) || a;
      var bn = (meta[b] && meta[b].name) || b;
      return an.localeCompare(bn, "de");
    });
    if (!app.people.length) {
      throw new Error('Keine Person geladen — führe "node scripts/add-person.mjs --name …" aus');
    }
    var current = (suggestionsFile && suggestionsFile.current) || {};
    var suggested = (suggestedFile && suggestedFile.suggested) || {};
    var liked = (likedFile && likedFile.liked) || {};
    app.currentMap = current;
    app.suggestedMap = suggested;
    if (!app.personKey || app.people.indexOf(app.personKey) === -1) {
      var stored = null;
      try { stored = window.localStorage.getItem(adapter.storageKey); } catch (e) { /* ignore */ }
      var candidates = adapter.pickerCandidates(app);
      var fallback = candidates[0] || app.people[0];
      app.personKey = stored && app.people.indexOf(stored) !== -1 ? stored : fallback;
    }
    app.currentCards = Array.isArray(current[app.personKey]) ? current[app.personKey].slice() : [];
    app.givenCards = Array.isArray(given[app.personKey]) ? given[app.personKey].slice() : [];
    // suggested.json holds only not-liked gifts; liked.json holds only liked
    // gifts — they are disjoint. The frontend keeps a merged view (app.suggested)
    // for the panel, the pool exclusion and the counts.
    var notLiked = Array.isArray(suggested[app.personKey]) ? suggested[app.personKey] : [];
    app.liked = Array.isArray(liked[app.personKey]) ? liked[app.personKey].slice() : [];
    var mergedSeen = new Set();
    app.suggested = [];
    notLiked.concat(app.liked).forEach(function (gift) {
      var key = String((gift && gift.name) || "").trim().toLowerCase();
      if (!key || mergedSeen.has(key)) return;
      mergedSeen.add(key);
      app.suggested.push(gift);
    });
    buildSession();
    populatePicker();
    updatePickerChip();
  }

  function buildSession() {
    app.undoStack = [];
    if (currentMode === "mtg") {
      var pool = buildPool(
        app.currentCards.map(function (n) { return { name: n }; }),
        { deck: app.deckCards, suggested: app.suggested }
      );
      app.session = createSession(pool);
    } else {
      var giftPool = buildPool(app.currentCards, { given: app.givenCards, suggested: app.suggested });
      app.session = createSession(giftPool);
    }
  }

  function saveCurrentCards() { return adapter.saveCurrentCards(app); }
  function saveSuggested() { return adapter.saveSuggested(app); }
  function saveLiked() { return adapter.saveLiked(app); }

  /* ─────────────────────────────────────────────────────────────
   * Rendering
   * ──────────────────────────────────────────────────────────── */
  var cardTop = $("card-top");

  function formatPrice(eur, usd) {
    if (eur) return "€" + eur;
    if (usd) return "$" + usd;
    return "";
  }

  function updateProgress() {
    var total = app.session ? app.session.total() : 0;
    var remaining = app.session ? app.session.remaining() : 0;
    var done = total - remaining;
    $("progress-label").textContent = done + " / " + total + " " + strings.progressUnit;
    $("progress-fill").style.width = total > 0 ? Math.round((done / total) * 100) + "%" : "0%";
  }

  function updateMatchCount() {
    var badge = $("match-count");
    badge.textContent = app.liked.length;
    badge.hidden = app.liked.length === 0;
  }

  function updateSuggestedCount() {
    var badge = $("suggested-count");
    badge.textContent = app.suggested.length;
    badge.hidden = app.suggested.length === 0;
  }

  function updateEmptySummary() {
    if (!strings.emptySummary) {
      $("empty-summary").hidden = true;
      return;
    }
    var rejected = Math.max(0, app.suggested.length - app.liked.length);
    $("empty-summary").textContent = strings.emptySummary(app.liked.length, rejected);
    $("empty-summary").hidden = false;
  }

  function showEmpty() {
    $("empty").hidden = false;
    $("empty-title").textContent = strings.emptyTitle;
    updateEmptySummary();
    var stack = $("stack");
    if (stack) stack.style.display = "none";
    var actions = document.querySelector(".actions");
    if (actions) actions.style.display = "none";
    var hint = document.querySelector(".hint");
    if (hint) hint.style.display = "none";
  }

  function hideEmpty() {
    $("empty").hidden = true;
    var stack = $("stack");
    if (stack) stack.style.display = "";
    var actions = document.querySelector(".actions");
    if (actions) actions.style.display = "";
    var hint = document.querySelector(".hint");
    if (hint) hint.style.display = "";
  }

  /* Loads the current card and preloads the next 2 card images (mtg only). */
  function loadAhead(onCurrent) {
    if (!app.session) return;
    var names = [];
    for (var i = 0; i <= 2; i++) {
      var next = app.session.peek(i);
      if (!next) break;
      names.push(next.name);
    }
    (async function () {
      for (var i = 0; i < names.length; i++) {
        var name = names[i];
        var isCurrent = i === 0;
        if (!isCurrent && app.cache.has(name)) continue;
        var data = await fetchCardData(name);
        if (isCurrent) {
          if (onCurrent) onCurrent(data);
        } else if (data && data.image) {
          var preload = new Image();
          preload.src = data.image;
        }
      }
    })();
  }

  function render() {
    var card = app.session ? app.session.current() : null;
    cardTop.style.transition = "none";
    cardTop.style.transform = "";
    cardTop.style.opacity = "1";
    cardTop.style.setProperty("--tx", "0");
    cardTop.style.setProperty("--rot", "0deg");
    cardTop.style.setProperty("--rx", "0deg");
    cardTop.style.setProperty("--ry", "0deg");
    cardTop.style.setProperty("--shine", "0");
    $("badge-like").style.opacity = 0;
    $("badge-nope").style.opacity = 0;

    if (card === null) {
      hideOverlay();
      showEmpty();
      updateProgress();
      updateMatchCount();
      updateSuggestedCount();
      return;
    }

    hideEmpty();
    hideOverlay();
    updateSuggestedCount();

    // apply the tilt + shine based on the last pointer position over the card
    var stackRect = document.getElementById("stack").getBoundingClientRect();
    if (app.lastOverCard) {
      updateTilt(app.lastOverCard.x, app.lastOverCard.y);
    } else {
      updateTilt(stackRect.left + stackRect.width / 2, stackRect.top + stackRect.height / 2);
    }
    // restore the CSS transition for the tilt so it animates smoothly from here on
    cardTop.style.transition = "";

    cardTop.classList.remove("pop");
    void cardTop.offsetWidth; /* restart animation */
    cardTop.classList.add("pop");

    var name = itemName(card);

    if (currentMode === "mtg") {
      var price = $("card-price");
      price.hidden = true;
      price.textContent = "";
      var img = $("card-img");
      img.hidden = true;
      img.removeAttribute("src");
      img.alt = name;
      $("art-loading").hidden = false;
      $("art-fallback").hidden = true;
      // hide the geschenke-only art bits
      $("card-emoji").textContent = "🎁";
      $("card-name").textContent = "";
      $("card-desc").hidden = true;
      $("card-desc").textContent = "";

      updateProgress();
      updateMatchCount();
      updateSuggestedCount();

      loadAhead(function (data) {
        if (!app.session || !app.session.current() || itemName(app.session.current()) !== name) return;
        if (data) {
          var price2 = formatPrice(data.priceEur, data.priceUsd);
          if (price2) {
            price.textContent = price2;
            price.hidden = false;
          }
          if (data.image) {
            img.src = data.image;
            img.hidden = false;
            $("art-loading").hidden = true;
            $("art-fallback").hidden = true;
          } else {
            $("art-loading").hidden = true;
            $("art-fallback").hidden = false;
          }
        } else {
          $("art-loading").hidden = true;
          $("art-fallback").hidden = false;
        }
      });
    } else {
      $("card-emoji").textContent = "🎁";
      $("card-name").textContent = name;
      var desc = $("card-desc");
      if (card.description) {
        desc.textContent = card.description;
        desc.hidden = false;
      } else {
        desc.textContent = "";
        desc.hidden = true;
      }
      // hide the mtg-only art bits
      $("card-price").hidden = true;
      $("card-price").textContent = "";
      var mtgImg = $("card-img");
      mtgImg.hidden = true;
      mtgImg.removeAttribute("src");
      $("art-loading").hidden = true;
      $("art-fallback").hidden = true;

      updateProgress();
      updateMatchCount();
      updateSuggestedCount();
    }
  }

  /* ─────────────────────────────────────────────────────────────
   * Swipe
   * ──────────────────────────────────────────────────────────── */
  function decide(decision) {
    if (app.animating) return;
    var card = app.session ? app.session.current() : null;
    if (!card) return;
    var wasZoomed = app.wasZoomed;
    app.wasZoomed = false;
    app.animating = true;
    // fly the card off the screen (like → right, reject → left)
    cardTop.style.transition = "transform 0.34s cubic-bezier(0.3, 0.7, 0.4, 1), opacity 0.34s ease";
    cardTop.style.setProperty("--tx", (decision === "like" ? 190 : -190) + "%");
    cardTop.style.setProperty("--rot", (decision === "like" ? 24 : -24) + "deg");
    cardTop.style.opacity = "0.15";
    var result = app.session.swipe(decision);
    if (!result) { app.animating = false; return; }
    var resultName = result.card;
    // record where the card was in the current suggestions file (for undo)
    var originalIndex = currentMode === "mtg"
      ? app.currentCards.indexOf(resultName)
      : app.currentCards.findIndex(function (g) { return itemName(g) === resultName; });
    app.undoStack.push({ name: resultName, index: originalIndex });
    // update the current suggestions file (remove the swiped card)
    app.currentCards = app.currentCards.filter(function (item) { return itemName(item) !== resultName; });
    // update the already-made list (add the card) and the liked list (if liked)
    var next = MODES[currentMode].applySwipe({ version: 1, suggested: app.suggested, liked: app.liked }, currentMode === "mtg" ? resultName : card, decision);
    app.suggested = next.suggested;
    app.liked = next.liked;
    // persist
    saveCurrentCards().catch(function (err) { showToast(strings.saveFailed(err.message)); });
    saveSuggested().catch(function (err) { showToast(strings.saveFailed(err.message)); });
    saveLiked().catch(function (err) { showToast(strings.saveFailed(err.message)); });
    updateMatchCount();
    updateSuggestedCount();
    clearTimeout(app.swipeTimer);
    app.swipeTimer = setTimeout(function () {
      app.swipeTimer = null;
      app.animating = false;
      render();
      if (wasZoomed && app.session && !app.session.isEmpty()) {
        toggleZoom();
      }
    }, 330);
  }

  function undo() {
    if (app.animating) return;
    if (!app.session) return;
    var card = app.session.undo();
    if (!card) {
      showToast(strings.undoNothing);
      return;
    }
    // restore the card to the current suggestions file (at its original position)
    var entry = app.undoStack.pop();
    var cardName = itemName(card);
    var insertIndex = entry && entry.name === cardName ? Math.min(entry.index, app.currentCards.length) : app.currentCards.length;
    app.currentCards.splice(insertIndex, 0, currentMode === "mtg" ? cardName : card);
    // remove it from the already-made list and the liked list
    app.suggested = app.suggested.filter(function (item) { return itemName(item) !== cardName; });
    app.liked = app.liked.filter(function (item) { return itemName(item) !== cardName; });
    // persist
    saveCurrentCards().catch(function (err) { showToast(strings.saveFailed(err.message)); });
    saveSuggested().catch(function (err) { showToast(strings.saveFailed(err.message)); });
    saveLiked().catch(function (err) { showToast(strings.saveFailed(err.message)); });
    updateMatchCount();
    updateSuggestedCount();
    render();
    showToast(strings.undoToast(cardName));
  }

  /* ─────────────────────────────────────────────────────────────
   * Zoom (Spacebar)
   * ──────────────────────────────────────────────────────────── */
  function toggleZoom() {
    var zoom = $("zoom");
    if (!zoom.hidden) {
      zoom.hidden = true;
      app.zoomed = false;
      return;
    }
    var card = app.session ? app.session.current() : null;
    if (!card) return;
    if (currentMode === "mtg") {
      var data = app.cache.get(itemName(card));
      var price = data ? formatPrice(data.priceEur, data.priceUsd) : "";
      $("zoom-price").textContent = price;
      $("zoom-price").hidden = !price;
      var img = $("zoom-img");
      if (data && data.image) {
        img.src = data.image;
        img.hidden = false;
        img.alt = itemName(card);
      } else {
        img.hidden = true;
      }
      $("zoom-emoji").textContent = "🎁";
      $("zoom-name").textContent = "";
      $("zoom-desc").hidden = true;
    } else {
      $("zoom-emoji").textContent = "🎁";
      $("zoom-name").textContent = itemName(card);
      var desc = $("zoom-desc");
      if (card.description) {
        desc.textContent = card.description;
        desc.hidden = false;
      } else {
        desc.textContent = "";
        desc.hidden = true;
      }
      $("zoom-img").hidden = true;
      $("zoom-price").hidden = true;
      $("zoom-price").textContent = "";
    }
    zoom.hidden = false;
    app.zoomed = true;
  }

  function closeZoom() {
    var zoom = $("zoom");
    if (!zoom.hidden) {
      zoom.hidden = true;
      app.zoomed = false;
    }
  }

  /* ─────────────────────────────────────────────────────────────
   * Drag + swipe
   * ──────────────────────────────────────────────────────────── */
  var drag = null;
  var SWIPE_DISTANCE = 90;
  var FLICK_VELOCITY = 450;

  function onPointerDown(event) {
    if (app.animating) return;
    if (app.zoomed) return;
    if (app.session && app.session.isEmpty()) return;
    drag = { startX: event.clientX, startY: event.clientY, startT: performance.now(), dx: 0 };
    cardTop.classList.add("dragging");
    try { cardTop.setPointerCapture(event.pointerId); } catch (e) { /* ignore */ }
  }

  function onPointerMove(event) {
    if (!drag) return;
    drag.dx = event.clientX - drag.startX;
    cardTop.style.transition = "none";
    cardTop.style.setProperty("--tx", drag.dx + "px");
    cardTop.style.setProperty("--rot", (drag.dx / 18) + "deg");
    cardTop.style.setProperty("--rx", "0deg");
    cardTop.style.setProperty("--ry", "0deg");
    cardTop.style.setProperty("--shine", "0");
    var like = $("badge-like");
    var nope = $("badge-nope");
    like.style.opacity = drag.dx > 24 ? Math.min(1, (drag.dx - 24) / 60) : 0;
    nope.style.opacity = drag.dx < -24 ? Math.min(1, (-drag.dx - 24) / 60) : 0;
  }

  function onPointerUp() {
    if (!drag) return;
    var dx = drag.dx;
    var dt = (performance.now() - drag.startT) / 1000;
    var velocity = dt > 0 ? dx / dt : 0;
    cardTop.classList.remove("dragging");
    if (Math.abs(dx) >= SWIPE_DISTANCE || Math.abs(velocity) >= FLICK_VELOCITY) {
      var decision = dx >= 0 || velocity > 0 ? "like" : "nope";
      setTimeout(function () { decide(decision); }, 160);
    } else {
      cardTop.style.transition = "transform 0.32s cubic-bezier(0.2, 0.8, 0.3, 1)";
      cardTop.style.setProperty("--tx", "0px");
      cardTop.style.setProperty("--rot", "0deg");
      $("badge-like").style.opacity = 0;
      $("badge-nope").style.opacity = 0;
    }
    drag = null;
  }

  /* 3D tilt + shine follow the mouse */
  function updateTilt(clientX, clientY) {
    var rect = document.getElementById("stack").getBoundingClientRect();
    var dx = (clientX - (rect.left + rect.width / 2)) / rect.width;
    var dy = (clientY - (rect.top + rect.height / 2)) / rect.height;
    var rx = Math.max(-12, Math.min(12, dy * 14));
    var ry = Math.max(-16, Math.min(16, dx * 20));
    cardTop.style.setProperty("--rx", rx.toFixed(2) + "deg");
    cardTop.style.setProperty("--ry", ry.toFixed(2) + "deg");
    var px = ((clientX - rect.left) / rect.width) * 100;
    var py = ((clientY - rect.top) / rect.height) * 100;
    cardTop.style.setProperty("--mx", Math.max(0, Math.min(100, px)).toFixed(1) + "%");
    cardTop.style.setProperty("--my", Math.max(0, Math.min(100, py)).toFixed(1) + "%");
    var dist = Math.sqrt(dx * dx + dy * dy);
    cardTop.style.setProperty("--shine", dist < 1.4 ? "1" : "0");
  }

  window.addEventListener("pointermove", function (event) {
    if (app.animating || drag) return;
    // the tilt follows the pointer only when the pointer is over the card —
    // over the buttons the card keeps its current tilt
    var stackRect = document.getElementById("stack").getBoundingClientRect();
    var overCard = event.clientX >= stackRect.left && event.clientX <= stackRect.right &&
                   event.clientY >= stackRect.top && event.clientY <= stackRect.bottom;
    if (!overCard) return;
    app.lastOverCard = { x: event.clientX, y: event.clientY };
    updateTilt(event.clientX, event.clientY);
  }, { passive: true });

  cardTop.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);

  /* buttons + keyboard */
  $("btn-like").addEventListener("click", function () { decide("like"); });
  $("btn-nope").addEventListener("click", function () { decide("nope"); });
  $("btn-undo").addEventListener("click", undo);

  window.addEventListener("keydown", function (event) {
    if (isPickerMenuOpen()) return; // the picker menu handles its own keys
    if (event.key === " " || event.code === "Space") {
      event.preventDefault();
      toggleZoom();
      return;
    }
    if (app.zoomed) {
      if (event.key === "ArrowRight") {
        app.wasZoomed = true;
        closeZoom();
        decide("like");
        return;
      }
      if (event.key === "ArrowLeft") {
        app.wasZoomed = true;
        closeZoom();
        decide("nope");
        return;
      }
      if (event.key === "Escape") closeZoom();
      return;
    }
    if (event.key === "ArrowRight") decide("like");
    else if (event.key === "ArrowLeft") decide("nope");
    else if (event.key === "Escape") { closePanel(); closePanelLeft(); hideOverlay(); }
  });

  $("zoom").addEventListener("click", function () { closeZoom(); });

  /* ─────────────────────────────────────────────────────────────
   * Panels
   * ──────────────────────────────────────────────────────────── */
  function openPanel() {
    renderPanel();
    $("panel").classList.add("open");
    $("panel").setAttribute("aria-hidden", "false");
  }

  function closePanel() {
    $("panel").classList.remove("open");
    $("panel").setAttribute("aria-hidden", "true");
  }

  function openPanelLeft() {
    renderPanelLeft();
    $("panel-left").classList.add("open");
    $("panel-left").setAttribute("aria-hidden", "false");
  }

  function closePanelLeft() {
    $("panel-left").classList.remove("open");
    $("panel-left").setAttribute("aria-hidden", "true");
  }

  function hidePanels() {
    closePanel();
    closePanelLeft();
  }

  /* Preview (mtg only — hover over a row shows the card image) */
  function showPreview(name) {
    if (currentMode !== "mtg") return;
    var data = app.cache.get(name);
    var img = $("preview-img");
    if (data && data.image) {
      img.src = data.image;
      img.alt = name;
      $("preview").hidden = false;
    } else {
      fetchCardData(name).then(function (d) {
        if (d && d.image) {
          img.src = d.image;
          img.alt = name;
          $("preview").hidden = false;
        }
      });
    }
  }

  function hidePreview() {
    $("preview").hidden = true;
  }

  function rowHtml(item) {
    var name = itemName(item);
    if (currentMode === "mtg") {
      return '<div class="match-row" data-name="' + escapeHtml(name) + '"><img class="match-img" data-name="' + escapeHtml(name) + '" alt="" hidden><div class="info"><strong>' + escapeHtml(name) + '</strong><small>loading …</small></div></div>';
    }
    return '<div class="match-row" data-name="' + escapeHtml(name) + '"><span class="match-glyph">🎁</span><div class="info"><strong>' + escapeHtml(name) + '</strong><small>' + escapeHtml(item.description || "") + '</small></div></div>';
  }

  async function fillRow(row) {
    var name = row.getAttribute("data-name");
    if (currentMode === "mtg") {
      var data = await fetchCardData(name);
      if (data) {
        var img = row.querySelector(".match-img");
        if (data.image) { img.src = data.image; img.hidden = false; }
        row.querySelector("small").textContent = data.typeLine || "";
      } else {
        row.querySelector("small").textContent = "(no data)";
      }
    }
  }

  function renderPanel() {
    var body = $("panel-body");
    var liked = app.liked.slice();
    hidePreview();
    if (liked.length === 0) {
      body.innerHTML = '<div class="panel-empty">' + strings.panelEmptyLiked + '</div>';
      $("btn-copy").disabled = true;
      return;
    }
    $("btn-copy").disabled = false;
    body.innerHTML = liked.map(rowHtml).join("");
    var rows = body.querySelectorAll(".match-row");
    // bind the interactions immediately — the preview must work even while the row is loading
    rows.forEach(function (row) {
      var name = row.getAttribute("data-name");
      row.addEventListener("click", function () { copyCardName(name); });
      if (currentMode === "mtg") {
        row.addEventListener("mouseenter", function () { showPreview(name); });
        row.addEventListener("mouseleave", function () { hidePreview(); });
      }
    });
    if (currentMode === "mtg") {
      Promise.all(Array.from(rows).map(fillRow));
    }
  }

  function renderPanelLeft() {
    var body = $("panel-left-body");
    var suggested = app.suggested.slice();
    hidePreview();
    if (suggested.length === 0) {
      body.innerHTML = '<div class="panel-empty">' + strings.panelEmptySuggested + '</div>';
      $("btn-copy-suggested").disabled = true;
      return;
    }
    $("btn-copy-suggested").disabled = false;
    body.innerHTML = suggested.map(rowHtml).join("");
    var rows = body.querySelectorAll(".match-row");
    rows.forEach(function (row) {
      var name = row.getAttribute("data-name");
      row.addEventListener("click", function () { copyCardName(name); });
      if (currentMode === "mtg") {
        row.addEventListener("mouseenter", function () { showPreview(name); });
        row.addEventListener("mouseleave", function () { hidePreview(); });
      }
    });
    if (currentMode === "mtg") {
      Promise.all(Array.from(rows).map(fillRow));
    }
  }

  /* Copy */
  async function copyCardName(name) {
    try {
      await navigator.clipboard.writeText(name);
      showToast(strings.copiedOne(name));
    } catch (error) {
      try {
        var textarea = document.createElement("textarea");
        textarea.value = name;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        showToast(strings.copiedOne(name));
      } catch (error2) {
        showToast(strings.copyFailed);
      }
    }
  }

  async function copyLikes() {
    var liked = app.liked.slice();
    if (liked.length === 0) {
      showToast(strings.noLikedToast);
      return;
    }
    var text = MODES[currentMode].formatCopyText(liked);
    try {
      await navigator.clipboard.writeText(text);
      showToast(strings.copyToast(liked.length));
    } catch (error) {
      try {
        var textarea = document.createElement("textarea");
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        showToast(strings.copyToast(liked.length));
      } catch (error2) {
        showToast(strings.copyFailed);
      }
    }
  }

  async function copySuggested() {
    var suggested = app.suggested.slice();
    if (suggested.length === 0) {
      showToast(strings.noSuggestedToast);
      return;
    }
    var text = MODES[currentMode].formatCopyText(suggested);
    try {
      await navigator.clipboard.writeText(text);
      showToast(strings.copyToast(suggested.length));
    } catch (error) {
      try {
        var textarea = document.createElement("textarea");
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        showToast(strings.copyToast(suggested.length));
      } catch (error2) {
        showToast(strings.copyFailed);
      }
    }
  }

  $("btn-matches").addEventListener("click", function () {
    if ($("panel").classList.contains("open")) closePanel();
    else openPanel();
  });
  $("panel-close").addEventListener("click", closePanel);
  $("btn-copy-close").addEventListener("click", closePanel);
  $("btn-copy").addEventListener("click", copyLikes);

  $("btn-suggested").addEventListener("click", function () {
    if ($("panel-left").classList.contains("open")) closePanelLeft();
    else openPanelLeft();
  });
  $("panel-left-close").addEventListener("click", closePanelLeft);
  $("btn-close-suggested").addEventListener("click", closePanelLeft);
  $("btn-copy-suggested").addEventListener("click", copySuggested);

  /* ─────────────────────────────────────────────────────────────
   * Tabs (mtg only) + picker
   * ──────────────────────────────────────────────────────────── */
  function updateTabButtons() {
    if (currentMode !== "mtg") return;
    var buttons = document.querySelectorAll(".tab");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle("active", buttons[i].getAttribute("data-tab") === app.feature);
    }
    var label = $("panel-title-liked");
    var leftLabel = $("panel-title-suggested");
    if (app.feature === "commanders") {
      if (label) label.textContent = "👑 Liked commanders";
      if (leftLabel) leftLabel.textContent = "👑 Processed commanders";
    } else {
      if (label) label.textContent = strings.panelLikedTitle;
      if (leftLabel) leftLabel.textContent = strings.panelSuggestedTitle;
    }
  }

  function updatePickerChip() {
    var key = adapter.currentKey(app);
    var avatar = $("picker-avatar");
    var name = $("picker-btn-name");
    var meta = $("picker-btn-meta");
    if (!name) return;
    var label = adapter.pickerLabel(app, key);
    if (avatar) avatar.textContent = adapter.pickerInitials(app, key);
    name.textContent = label || "—";
    var metaText = adapter.pickerMeta(app, key);
    if (meta) {
      meta.textContent = metaText;
      meta.hidden = !metaText;
    }
    var btn = $("picker-btn");
    if (btn) btn.title = label + (metaText ? " · " + metaText : "");
  }

  function pickerMenu() { return $("picker-menu"); }
  function pickerMenuList() { return $("picker-menu-list"); }
  function pickerBtn() { return $("picker-btn"); }

  function isPickerMenuOpen() {
    var menu = pickerMenu();
    return !!menu && !menu.hidden;
  }

  function setPickerMenuOpen(open) {
    var menu = pickerMenu();
    var btn = pickerBtn();
    if (!menu || !btn) return;
    var wasOpen = !menu.hidden;
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      var selected = menu.querySelector('[aria-selected="true"]');
      var target = selected || menu.querySelector(".picker-menu-item");
      if (target) target.focus();
    } else if (wasOpen && menu.contains(document.activeElement)) {
      btn.focus();
    }
  }

  function populatePicker() {
    var list = pickerMenuList();
    var btn = pickerBtn();
    if (!list || !btn) return;
    list.innerHTML = "";
    var key = adapter.currentKey(app);
    adapter.pickerCandidates(app).forEach(function (candidate) {
      var item = document.createElement("button");
      item.type = "button";
      item.className = "picker-menu-item";
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", candidate === key ? "true" : "false");
      item.setAttribute("title", candidate);
      var avatar = document.createElement("span");
      avatar.className = "picker-avatar sm";
      avatar.textContent = adapter.pickerInitials(app, candidate);
      var text = document.createElement("span");
      text.className = "picker-menu-item-text";
      var name = document.createElement("span");
      name.className = "picker-menu-item-name";
      name.textContent = adapter.pickerLabel(app, candidate);
      var meta = document.createElement("span");
      meta.className = "picker-menu-item-meta";
      meta.textContent = adapter.pickerMeta(app, candidate);
      text.appendChild(name);
      if (meta.textContent) text.appendChild(meta);
      var check = document.createElement("span");
      check.className = "picker-menu-item-check";
      check.textContent = "✓";
      check.setAttribute("aria-hidden", "true");
      item.appendChild(avatar);
      item.appendChild(text);
      item.appendChild(check);
      item.addEventListener("click", function () { switchKey(candidate); });
      list.appendChild(item);
    });
    updatePickerChip();
  }

  function switchKey(key) {
    var currentKey = adapter.currentKey(app);
    if (key === currentKey) {
      setPickerMenuOpen(false);
      return;
    }
    setPickerMenuOpen(false);
    clearTimeout(app.swipeTimer);
    app.swipeTimer = null;
    app.animating = false;
    adapter.setKey(app, key);
    try { window.localStorage.setItem(adapter.storageKey, key); } catch (e) { /* ignore */ }
    app.lastOverCard = null;
    app.cache.clear();
    loadData().then(function () {
      hidePanels();
      render();
    }).catch(function (err) {
      showErrorOverlay(strings.overlayTitle, err.message);
    });
  }

  /* Tabs (mtg): switch the feature (cards / commanders) */
  function switchFeature(feature) {
    if (feature === app.feature) return;
    clearTimeout(app.swipeTimer);
    app.swipeTimer = null;
    app.animating = false;
    app.feature = feature;
    app.lastOverCard = null;
    app.cache.clear();
    loadData().then(function () {
      hidePanels();
      render();
    }).catch(function (err) {
      showErrorOverlay(strings.overlayTitle, err.message);
    });
  }

  function hidePanelsAndOverlay() {
    hidePanels();
    hideOverlay();
  }

  /* Picker button + outside click + Escape + menu-owned keys */
  var pickerBtnEl = pickerBtn();
  if (pickerBtnEl) {
    pickerBtnEl.addEventListener("click", function () { setPickerMenuOpen(!isPickerMenuOpen()); });
  }
  document.addEventListener("pointerdown", function (event) {
    if (!isPickerMenuOpen()) return;
    var wrap = document.querySelector(".picker-wrap");
    if (wrap && !wrap.contains(event.target)) setPickerMenuOpen(false);
  });
  window.addEventListener("keydown", function (event) {
    if (!isPickerMenuOpen()) return;
    var list = pickerMenuList();
    var items = list ? Array.prototype.slice.call(list.querySelectorAll(".picker-menu-item")) : [];
    if (!items.length) return;
    var currentIndex = items.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      setPickerMenuOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1 + items.length) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1].focus();
    }
  });

  var tabButtons = document.querySelectorAll(".tab");
  for (var i = 0; i < tabButtons.length; i++) {
    tabButtons[i].addEventListener("click", function () {
      if (currentMode !== "mtg") return;
      switchFeature(this.getAttribute("data-tab"));
    });
  }

  /* ─────────────────────────────────────────────────────────────
   * Mode switcher
   * ──────────────────────────────────────────────────────────── */
  function applyModeStrings(mode) {
    var s = STRINGS[mode];
    var de = mode === "geschenke";
    // static strings
    $("badge-like").textContent = s.badgeLike;
    $("badge-nope").textContent = s.badgeNope;
    $("hint").textContent = s.hint;
    $("empty-hint").innerHTML = s.emptyHint;
    $("panel-title-liked").textContent = s.panelLikedTitle;
    $("panel-title-suggested").textContent = s.panelSuggestedTitle;
    $("btn-copy").textContent = s.copyButton;
    $("btn-copy-suggested").textContent = s.copyButton;
    $("btn-copy-close").textContent = s.closeButton;
    $("btn-close-suggested").textContent = s.closeButton;
    $("picker-menu-label").textContent = s.pickerLabel;
    $("picker-menu").setAttribute("aria-label", s.pickerAria);
    $("picker-btn").title = s.pickerTitle;
    $("btn-suggested").title = s.btnSuggestedTitle;
    $("btn-suggested").setAttribute("aria-label", s.btnSuggestedTitle);
    $("btn-matches").title = s.btnMatchesTitle;
    $("btn-matches").setAttribute("aria-label", s.btnMatchesTitle);
    $("btn-like").title = s.btnLikeTitle;
    $("btn-nope").title = s.btnNopeTitle;
    $("btn-undo").title = s.btnUndoTitle;
    // empty title (kept in sync with showEmpty)
    $("empty-title").textContent = s.emptyTitle;
    // logo + title + favicon + lang
    var glyph = $("logo-glyph");
    if (glyph) glyph.textContent = s.emoji;
    var logoText = $("logo-text");
    if (logoText) logoText.innerHTML = s.logoText;
    document.documentElement.lang = s.lang;
    document.title = s.title;
    var link = document.querySelector('link[rel="icon"]');
    if (link) link.href = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>" + s.emoji + "</text></svg>";
    // mode buttons
    var mtgBtn = $("mode-btn-mtg");
    var geschenkeBtn = $("mode-btn-geschenke");
    if (mtgBtn) mtgBtn.setAttribute("aria-pressed", mode === "mtg" ? "true" : "false");
    if (geschenkeBtn) geschenkeBtn.setAttribute("aria-pressed", mode === "geschenke" ? "true" : "false");
    // background palette
    if (typeof window.applyModeColors === "function") {
      try { window.applyModeColors(mode); } catch (e) { /* ignore */ }
    }
  }

  function switchMode(mode) {
    if (mode !== "mtg" && mode !== "geschenke") mode = "mtg";
    if (mode === currentMode) return;
    try { window.localStorage.setItem("tinder-mode", mode); } catch (e) { /* ignore */ }
    currentMode = mode;
    strings = STRINGS[mode];
    adapter = ADAPTERS[mode];
    document.body.dataset.mode = mode;
    // restart the mode-switch entrance animation
    document.body.classList.remove("mode-switching");
    void document.body.offsetWidth;
    document.body.classList.add("mode-switching");
    setTimeout(function () { document.body.classList.remove("mode-switching"); }, 520);
    // reset transient state
    clearTimeout(app.swipeTimer);
    app.swipeTimer = null;
    app.animating = false;
    app.zoomed = false;
    app.wasZoomed = false;
    app.lastOverCard = null;
    app.cache.clear();
    app.undoStack = [];
    app.archLink = null;
    app.personKey = null;
    app.decks = [];
    app.people = [];
    app.meta = {};
    app.deckMeta = {};
    app.currentMap = {};
    app.suggestedMap = {};
    app.currentCards = [];
    app.deckCards = [];
    app.givenCards = [];
    app.suggested = [];
    app.liked = [];
    app.feature = "cards";
    app.session = null;
    // close zoom/panels/overlay
    $("zoom").hidden = true;
    hidePanels();
    hideOverlay();
    applyModeStrings(mode);
    // reload everything fresh
    loadData().then(function () {
      render();
    }).catch(function (err) {
      showErrorOverlay(strings.overlayTitle, err.message);
    });
  }

  var modeBtnMtg = $("mode-btn-mtg");
  var modeBtnGeschenke = $("mode-btn-geschenke");
  if (modeBtnMtg) modeBtnMtg.addEventListener("click", function () { switchMode("mtg"); });
  if (modeBtnGeschenke) modeBtnGeschenke.addEventListener("click", function () { switchMode("geschenke"); });

  /* ─────────────────────────────────────────────────────────────
   * Boot
   * ──────────────────────────────────────────────────────────── */
  function init() {
    applyModeStrings(currentMode);
    loadData().then(function () {
      render();
    }).catch(function (err) {
      showErrorOverlay(strings.overlayTitle, err.message);
    });
  }

  init();
})();
