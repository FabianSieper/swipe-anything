/* MTG Tinder — UI.
 * Runs inside the inlined HTML (after logic.js). Reads data from the local server.
 *
 * Data model (all files keyed by Archidekt link):
 *   /suggestions.json        → { version, current: {archLink: [cards]}, deck: {archLink: [cards]} }
 *   /suggested.json          → { version, suggested: {archLink: [cards]} }
 *   /liked.json              → { version, liked: {archLink: [cards]} }
 *   /commander-suggestions.json → { version, current: {archLink: [commanders]} }
 *   /commander-suggested.json   → { version, suggested: {archLink: [commanders]} }
 *   /commander-liked.json       → { version, liked: {archLink: [commanders]} }
 */
(function () {
  "use strict";

  var buildPool = MtgTinder.buildPool;
  var createSession = MtgTinder.createSession;
  var applySwipe = MtgTinder.applySwipe;
  var formatCopyText = MtgTinder.formatCopyText;

  var app = {
    feature: "cards", // "cards" | "commanders"
    archLink: null, // active Archidekt link
    decks: [], // available Archidekt links (from the deck section)
    currentCards: [], // current suggestions for the active deck
    deckCards: [], // deck cards for the active deck
    suggested: [], // already-made (block-list) for the active deck
    liked: [], // favorites for the active deck
    currentMap: {}, // { archLink: [names] } — current suggestions per deck (this feature)
    suggestedMap: {}, // { archLink: [names] } — already-made list per deck (this feature)
    swipeTimer: null, // pending end-of-swipe render (cleared on deck/feature switch)
    session: null,
    undoStack: [], // [{ name, index }] — position of each swiped card in currentCards
    cache: new Map(),
    animating: false,
    zoomed: false,
    wasZoomed: false,
    mouse: null,
    lastOverCard: null,
  };

  function $(id) { return document.getElementById(id); }

  function endpoints(feature) {
    var prefix = feature === "commanders" ? "/commander-" : "/";
    return {
      suggestions: prefix + "suggestions.json",
      suggested: prefix + "suggested.json",
      liked: prefix + "liked.json",
      postSuggestions: prefix + "suggestions",
      postSuggested: prefix + "suggested",
      postLiked: prefix + "liked",
    };
  }

  function uniqueNames(cards) {
    var seen = new Set();
    (cards || []).forEach(function (c) {
      if (c && c.name) seen.add(String(c.name).trim());
    });
    return Array.from(seen);
  }

  function normalizeArchLink(s) {
    return String(s || "").trim().replace(/\/+$/, "");
  }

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

  /* Fetches card data via the local server (which proxies + caches Scryfall).
   * Falls back to a direct Scryfall fetch when the local server is unreachable
   * (e.g. offline sandbox), so cards still load live. */
  async function fetchCardData(name) {
    if (app.cache.has(name)) return app.cache.get(name);
    var result = await fetchCardDataViaServer(name);
    if (!result) result = await fetchCardDataFromScryfall(name);
    if (result) app.cache.set(name, result);
    return result;
  }

  /* Server-proxied card data — returns null when the server is unreachable. */
  async function fetchCardDataViaServer(name) {
    try {
      var res = await fetch("/card?name=" + encodeURIComponent(name), { cache: "no-store" });
      if (!res.ok) return null;
      var result = await res.json();
      if (!result || !result.name) return null;
      return result;
    } catch (error) {
      return null;
    }
  }

  /* Direct Scryfall fetch (browser → Scryfall, CORS-enabled). Same shape as the
   * server proxy payload. Returns null when the card can't be resolved. */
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

  /* ---------- loading + session ---------- */

  async function loadData() {
    var ep = endpoints(app.feature);
    var [suggestionsFile, suggestedFile, likedFile, deckFile] = await Promise.all([
      fetchJSON(ep.suggestions),
      fetchJSON(ep.suggested),
      fetchJSON(ep.liked),
      fetchJSON("/suggestions.json"), // shared deck list (always)
    ]);
    var deckSection = (deckFile && deckFile.deck) || {};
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
      try { stored = window.localStorage.getItem("mtg-tinder-deck"); } catch (e) { /* ignore */ }
      // prefer the stored deck; otherwise the first deck that has suggestions
      // or a list in the already-made suggestions (the decks the picker offers)
      var candidates = app.decks.filter(function (link) {
        var current = app.currentMap[link] || [];
        var suggested = app.suggestedMap[link] || [];
        return current.length > 0 || suggested.length > 0;
      });
      var fallback = candidates[0] || app.decks[0];
      app.archLink = stored && app.decks.indexOf(stored) !== -1 ? stored : fallback;
    }
    app.currentCards = Array.isArray(current[app.archLink]) ? current[app.archLink].slice() : [];
    app.suggested = Array.isArray(suggested[app.archLink]) ? suggested[app.archLink].slice() : [];
    app.liked = Array.isArray(liked[app.archLink]) ? liked[app.archLink].slice() : [];
    app.deckCards = Array.isArray(deckSection[app.archLink]) ? deckSection[app.archLink].slice() : [];
    buildSession();
    populateDeckPicker();
    updateTabButtons();
  }

  function buildSession() {
    app.undoStack = [];
    var pool = buildPool(
      app.currentCards.map(function (n) { return { name: n }; }),
      { deck: app.deckCards, suggested: app.suggested }
    );
    app.session = createSession(pool);
  }

  function saveCurrentCards() {
    var ep = endpoints(app.feature);
    return fetch(ep.postSuggestions, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archLink: app.archLink, cards: app.currentCards }),
    }).then(function (res) {
      if (!res.ok) throw new Error("/suggestions: " + res.status);
      return res.json();
    });
  }

  function saveSuggested() {
    var ep = endpoints(app.feature);
    return fetch(ep.postSuggested, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archLink: app.archLink, suggested: app.suggested }),
    }).then(function (res) {
      if (!res.ok) throw new Error("/suggested: " + res.status);
      return res.json();
    });
  }

  function saveLiked() {
    var ep = endpoints(app.feature);
    return fetch(ep.postLiked, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archLink: app.archLink, liked: app.liked }),
    }).then(function (res) {
      if (!res.ok) throw new Error("/liked: " + res.status);
      return res.json();
    });
  }

  /* ---------- rendering ---------- */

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
    $("progress-label").textContent = done + " / " + total + " cards";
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

  function showEmpty() {
    $("empty").hidden = false;
    $("empty-title").textContent = "All done";
    // hide the card stack + action buttons so nothing overlaps the overlay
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

  /* Loads the current card and the next 3 cards, in order, every time a card
   * is not yet loaded. Cached cards are skipped; images of the upcoming cards
   * are preloaded so they are ready when they reach the top of the stack. */
  function loadAhead(onCurrent) {
    if (!app.session) return;
    var names = [];
    for (var i = 0; i <= 3; i++) {
      var next = app.session.peek(i);
      if (!next) break;
      names.push(next.name);
    }
    (async function () {
      for (var i = 0; i < names.length; i++) {
        var name = names[i];
        var isCurrent = i === 0;
        if (!isCurrent && app.cache.has(name)) continue; // already loaded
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

    var name = card.name;
    $("card-price").hidden = true;
    $("card-price").textContent = "";

    var img = $("card-img");
    img.hidden = true;
    img.removeAttribute("src");
    img.alt = name;
    $("art-loading").hidden = false;
    $("art-fallback").hidden = true;

    updateProgress();
    updateMatchCount();
    updateSuggestedCount();

    loadAhead(function (data) {
      if (!app.session || !app.session.current() || app.session.current().name !== name) return;
      if (data) {
        var price = formatPrice(data.priceEur, data.priceUsd);
        if (price) {
          $("card-price").textContent = price;
          $("card-price").hidden = false;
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
  }

  function hideOverlay() {
    $("overlay").classList.remove("show");
    $("overlay").setAttribute("aria-hidden", "true");
  }

  function showOverlay(title, sub) {
    $("overlay-title").textContent = title;
    $("overlay-sub").textContent = sub;
    $("overlay").classList.add("show");
    $("overlay").setAttribute("aria-hidden", "false");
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

  /* ---------- swipe ---------- */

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
    // record where the card was in the current suggestions file (for undo)
    var originalIndex = app.currentCards.indexOf(result.card);
    app.undoStack.push({ name: result.card, index: originalIndex });
    // update the current suggestions file (remove the swiped card)
    app.currentCards = app.currentCards.filter(function (n) { return n !== result.card; });
    // update the already-made list (add the card) and the liked list (if liked)
    var next = applySwipe({ version: 1, suggested: app.suggested, liked: app.liked }, result.card, decision);
    app.suggested = next.suggested;
    app.liked = next.liked;
    // persist
    saveCurrentCards().catch(function (err) { showToast("Save failed: " + err.message); });
    saveSuggested().catch(function (err) { showToast("Save failed: " + err.message); });
    saveLiked().catch(function (err) { showToast("Save failed: " + err.message); });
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
      showToast("Nothing to undo");
      return;
    }
    // restore the card to the current suggestions file (at its original position)
    var entry = app.undoStack.pop();
    var insertIndex = entry && entry.name === card.name ? Math.min(entry.index, app.currentCards.length) : app.currentCards.length;
    app.currentCards.splice(insertIndex, 0, card.name);
    // remove it from the already-made list and the liked list
    app.suggested = app.suggested.filter(function (n) { return n !== card.name; });
    app.liked = app.liked.filter(function (n) { return n !== card.name; });
    // persist
    saveCurrentCards().catch(function (err) { showToast("Save failed: " + err.message); });
    saveSuggested().catch(function (err) { showToast("Save failed: " + err.message); });
    saveLiked().catch(function (err) { showToast("Save failed: " + err.message); });
    updateMatchCount();
    updateSuggestedCount();
    render();
    showToast("Undo: " + card.name);
  }

  /* ---------- zoom (Spacebar) ---------- */

  function toggleZoom() {
    var zoom = $("zoom");
    if (!zoom.hidden) {
      zoom.hidden = true;
      app.zoomed = false;
      return;
    }
    var card = app.session ? app.session.current() : null;
    if (!card) return;
    var data = app.cache.get(card.name);
    var price = data ? formatPrice(data.priceEur, data.priceUsd) : "";
    $("zoom-price").textContent = price;
    $("zoom-price").hidden = !price;
    var img = $("zoom-img");
    if (data && data.image) {
      img.src = data.image;
      img.hidden = false;
      img.alt = card.name;
    } else {
      img.hidden = true;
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

  /* drag + swipe */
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
    app.mouse = { x: event.clientX, y: event.clientY };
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

  /* matches panel (liked cards) */
  function openPanel() {
    renderPanel();
    $("panel").classList.add("open");
    $("panel").setAttribute("aria-hidden", "false");
  }

  function closePanel() {
    $("panel").classList.remove("open");
    $("panel").setAttribute("aria-hidden", "true");
  }

  function showPreview(name) {
    var data = app.cache.get(name);
    var img = $("preview-img");
    if (data && data.image) {
      img.src = data.image;
      img.alt = name;
      $("preview").hidden = false;
    } else {
      // load + then show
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

  async function copyCardName(name) {
    try {
      await navigator.clipboard.writeText(name);
      showToast("Copied: " + name);
    } catch (error) {
      try {
        var textarea = document.createElement("textarea");
        textarea.value = name;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        showToast("Copied: " + name);
      } catch (error2) {
        showToast("Copy failed — please copy manually");
      }
    }
  }

  async function renderPanel() {
    var body = $("panel-body");
    var liked = app.liked.slice();
    hidePreview();
    if (liked.length === 0) {
      body.innerHTML = '<div class="panel-empty">No liked cards yet.<br>Swipe right or tap ♥.</div>';
      $("btn-copy").disabled = true;
      return;
    }
    $("btn-copy").disabled = false;
    body.innerHTML = liked.map(function (name) {
      return '<div class="match-row" data-name="' + escapeHtml(name) + '"><img data-name="' + escapeHtml(name) + '" alt="" hidden><div class="info"><strong>' + escapeHtml(name) + '</strong><small>loading …</small></div></div>';
    }).join("");
    var rows = body.querySelectorAll(".match-row");
    // bind the interactions immediately — the preview must work even while the row is loading
    rows.forEach(function (row) {
      var name = row.getAttribute("data-name");
      // copy on click
      row.addEventListener("click", function () { copyCardName(name); });
      // hover preview
      row.addEventListener("mouseenter", function () { showPreview(name); });
      row.addEventListener("mouseleave", function () { hidePreview(); });
    });
    await Promise.all(Array.from(rows).map(async function (row) {
      var name = row.getAttribute("data-name");
      var data = await fetchCardData(name);
      if (data) {
        var img = row.querySelector("img");
        if (data.image) { img.src = data.image; img.hidden = false; }
        row.querySelector("small").textContent = data.typeLine || "";
      } else {
        row.querySelector("small").textContent = "(no data)";
      }
    }));
  }

  $("btn-matches").addEventListener("click", function () {
    if ($("panel").classList.contains("open")) closePanel();
    else openPanel();
  });
  $("panel-close").addEventListener("click", closePanel);
  $("btn-copy-close").addEventListener("click", closePanel);

  /* Already-suggested panel (left) */
  function openPanelLeft() {
    renderPanelLeft();
    $("panel-left").classList.add("open");
    $("panel-left").setAttribute("aria-hidden", "false");
  }

  function closePanelLeft() {
    $("panel-left").classList.remove("open");
    $("panel-left").setAttribute("aria-hidden", "true");
  }

  async function renderPanelLeft() {
    var body = $("panel-left-body");
    var suggested = app.suggested.slice();
    hidePreview();
    if (suggested.length === 0) {
      body.innerHTML = '<div class="panel-empty">No suggested cards yet.</div>';
      $("btn-copy-suggested").disabled = true;
      return;
    }
    $("btn-copy-suggested").disabled = false;
    body.innerHTML = suggested.map(function (name) {
      return '<div class="match-row" data-name="' + escapeHtml(name) + '"><img data-name="' + escapeHtml(name) + '" alt="" hidden><div class="info"><strong>' + escapeHtml(name) + '</strong><small>loading …</small></div></div>';
    }).join("");
    var rows = body.querySelectorAll(".match-row");
    // bind the interactions immediately — the preview must work even while the row is loading
    rows.forEach(function (row) {
      var name = row.getAttribute("data-name");
      // copy on click
      row.addEventListener("click", function () { copyCardName(name); });
      // hover preview
      row.addEventListener("mouseenter", function () { showPreview(name); });
      row.addEventListener("mouseleave", function () { hidePreview(); });
    });
    await Promise.all(Array.from(rows).map(async function (row) {
      var name = row.getAttribute("data-name");
      var data = await fetchCardData(name);
      if (data) {
        var img = row.querySelector("img");
        if (data.image) { img.src = data.image; img.hidden = false; }
        row.querySelector("small").textContent = data.typeLine || "";
      } else {
        row.querySelector("small").textContent = "(no data)";
      }
    }));
  }

  async function copySuggested() {
    var suggested = app.suggested.slice();
    if (suggested.length === 0) {
      showToast("No suggested cards");
      return;
    }
    var cards = suggested.map(function (name) { return { name: name }; });
    var text = formatCopyText(cards);
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied: " + suggested.length + " cards");
    } catch (error) {
      try {
        var textarea = document.createElement("textarea");
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        showToast("Copied: " + suggested.length + " cards");
      } catch (error2) {
        showToast("Copy failed — please copy manually");
      }
    }
  }

  $("btn-suggested").addEventListener("click", function () {
    if ($("panel-left").classList.contains("open")) closePanelLeft();
    else openPanelLeft();
  });
  $("panel-left-close").addEventListener("click", closePanelLeft);
  $("btn-close-suggested").addEventListener("click", closePanelLeft);
  $("btn-copy-suggested").addEventListener("click", copySuggested);

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* copy */
  async function copyLikes() {
    var liked = app.liked.slice();
    if (liked.length === 0) {
      showToast("No liked cards");
      return;
    }
    var cards = liked.map(function (name) { return { name: name }; });
    var text = formatCopyText(cards);
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied: " + liked.length + " cards");
    } catch (error) {
      try {
        var textarea = document.createElement("textarea");
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        showToast("Copied: " + liked.length + " cards");
      } catch (error2) {
        showToast("Copy failed — please copy manually");
      }
    }
  }

  $("btn-copy").addEventListener("click", copyLikes);

  /* ---------- tabs + deck picker ---------- */

  function updateTabButtons() {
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
      if (label) label.textContent = "💘 Liked cards";
      if (leftLabel) leftLabel.textContent = "🚫 Already suggested";
    }
  }

  function deckLabel(link) {
    var slug = String(link).replace(/\/+$/, "").split("/").pop() || String(link);
    return slug
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
      .map(function (word) { return word.charAt(0).toUpperCase() + word.slice(1); })
      .join(" ");
  }

  // Decks that are worth switching to: they have suggestions (current) or at
  // least a list in the already-made (block-list) suggestions. The active deck
  // always stays selectable, even if it has neither.
  function pickerDecks() {
    var out = app.decks.filter(function (link) {
      var current = app.currentMap[link] || [];
      var suggested = app.suggestedMap[link] || [];
      return current.length > 0 || suggested.length > 0;
    });
    if (app.archLink && out.indexOf(app.archLink) === -1) out.push(app.archLink);
    return out;
  }

  function populateDeckPicker() {
    var select = $("deck-picker");
    if (!select) return;
    select.innerHTML = "";
    pickerDecks().forEach(function (link) {
      var option = document.createElement("option");
      option.value = link;
      option.textContent = deckLabel(link);
      option.title = link;
      select.appendChild(option);
    });
    select.value = app.archLink;
  }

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
      showErrorOverlay("App unreachable", err.message);
    });
  }

  function switchDeck(archLink) {
    if (archLink === app.archLink) return;
    clearTimeout(app.swipeTimer);
    app.swipeTimer = null;
    app.animating = false;
    app.archLink = archLink;
    try { window.localStorage.setItem("mtg-tinder-deck", archLink); } catch (e) { /* ignore */ }
    app.lastOverCard = null;
    app.cache.clear();
    loadData().then(function () {
      hidePanels();
      render();
    }).catch(function (err) {
      showErrorOverlay("App unreachable", err.message);
    });
  }

  function hidePanels() {
    closePanel();
    closePanelLeft();
  }

  var tabButtons = document.querySelectorAll(".tab");
  for (var i = 0; i < tabButtons.length; i++) {
    tabButtons[i].addEventListener("click", function () { switchFeature(this.getAttribute("data-tab")); });
  }

  var deckPicker = $("deck-picker");
  if (deckPicker) {
    deckPicker.addEventListener("change", function () { switchDeck(this.value); });
  }

  /* ---------- boot ---------- */
  async function init() {
    try {
      await loadData();
      render();
    } catch (error) {
      showErrorOverlay("App unreachable", error.message);
    }
  }

  init();
})();
