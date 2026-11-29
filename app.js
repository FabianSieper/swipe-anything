/* MTG Tinder — UI.
 * Runs inside the inlined HTML (after logic.js). Reads data from the local server. */
(function () {
  "use strict";

  var buildPool = MtgTinder.buildPool;
  var createSession = MtgTinder.createSession;
  var applySwipe = MtgTinder.applySwipe;
  var formatCopyText = MtgTinder.formatCopyText;

  var app = {
    suggestions: [],
    deckNames: [],
    seedNames: [],
    stateFile: { version: 1, suggested: [], liked: [] },
    session: null,
    cache: new Map(),
    animating: false,
    zoomed: false,
    wasZoomed: false,
  };

  function $(id) { return document.getElementById(id); }

  function uniqueNames(cards) {
    var seen = new Set();
    (cards || []).forEach(function (c) {
      if (c && c.name) seen.add(c.name.trim());
    });
    return Array.from(seen);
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

  async function fetchState() {
    try {
      var res = await fetch("/state", { cache: "no-store" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("/state: " + res.status);
      return await res.json();
    } catch (error) {
      if (error && String(error.message).indexOf("404") !== -1) return null;
      throw error;
    }
  }

  async function saveState(state) {
    var res = await fetch("/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    if (!res.ok) throw new Error("/state: " + res.status);
    return await res.json();
  }

  async function saveSuggestions(cards) {
    var res = await fetch("/suggestions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        version: 1,
        source: "LLM-packed suggestions (Start-Collection)",
        generatedAt: new Date().toISOString(),
        cards: cards,
      }),
    });
    if (!res.ok) throw new Error("/suggestions: " + res.status);
    return await res.json();
  }

  /* Loads the card including text from Scryfall (English cards). */
  async function fetchCardData(name) {
    if (app.cache.has(name)) return app.cache.get(name);
    try {
      var url = "https://api.scryfall.com/cards/search?q=" + encodeURIComponent("lang:en " + name);
      var res = await fetch(url, { headers: { "User-Agent": "mtg-tinder (local project)" } });
      if (!res.ok) throw new Error(String(res.status));
      var data = await res.json();
      var card = (data && data.data && data.data[0]) || null;
      if (!card) {
        // fallback: exact name search
        var url2 = "https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(name);
        var res2 = await fetch(url2, { headers: { "User-Agent": "mtg-tinder (local project)" } });
        if (res2.ok) card = await res2.json();
      }
      if (!card) { app.cache.set(name, null); return null; }
      var result = {
        name: card.name || name,
        manaCost: card.mana_cost || "",
        typeLine: card.type_line || "",
        oracleText: card.oracle_text || "",
        edhrecRank: typeof card.edhrec_rank === "number" ? card.edhrec_rank : null,
        image: (card.image_uris && (card.image_uris.normal || card.image_uris.large || card.image_uris.art_crop)) || null,
        priceEur: card.prices && card.prices.eur ? card.prices.eur : null,
        priceUsd: card.prices && card.prices.usd ? card.prices.usd : null,
      };
      app.cache.set(name, result);
      return result;
    } catch (error) {
      app.cache.set(name, null);
      return null;
    }
  }

  /* ---------- rendering ---------- */

  var cardTop = $("card-top");

  function formatPrice(eur, usd) {
    if (eur) return "€" + eur;
    if (usd) return "$" + usd;
    return "";
  }

  function renderMeta(data) {
    var pills = [];
    if (data.edhrecRank !== null && data.edhrecRank !== undefined) {
      pills.push('<span class="meta-pill">EDHREC <b>#' + data.edhrecRank + "</b></span>");
    }
    var price = formatPrice(data.priceEur, data.priceUsd);
    if (price) {
      pills.push('<span class="meta-pill price">' + price + "</span>");
    }
    return pills.join("");
  }

  function updateProgress() {
    var total = app.session ? app.session.total() : 0;
    var remaining = app.session ? app.session.remaining() : 0;
    var done = total - remaining;
    $("progress-label").textContent = done + " / " + total + " cards";
    $("progress-fill").style.width = total > 0 ? Math.round((done / total) * 100) + "%" : "0%";
  }

  function updateMatchCount() {
    var liked = app.stateFile.liked.length;
    var badge = $("match-count");
    badge.textContent = liked;
    badge.hidden = liked === 0;
  }

  function showEmpty() {
    $("empty").hidden = false;
    var liked = app.stateFile.liked.length;
    var nope = Math.max(0, app.stateFile.suggested.length - app.seedNames.length - liked);
    var blocked = app.stateFile.suggested.length;
    $("empty-liked").textContent = liked;
    $("empty-nope").textContent = nope;
    $("empty-blocked").textContent = blocked;
    $("btn-copy-empty").textContent = "Copy liked (" + liked + ")";
  }

  function hideEmpty() {
    $("empty").hidden = true;
  }

  /* Preloads the images of the next 2 cards in advance. */
  function preloadNext() {
    if (!app.session) return;
    for (var i = 1; i <= 2; i++) {
      var next = app.session.peek(i);
      if (!next) break;
      fetchCardData(next.name).then(function (data) {
        if (data && data.image) {
          var preload = new Image();
          preload.src = data.image;
        }
      });
    }
  }

  function render() {
    var card = app.session ? app.session.current() : null;
    cardTop.style.transition = "none";
    cardTop.style.transform = "";
    $("badge-like").style.opacity = 0;
    $("badge-nope").style.opacity = 0;

    if (card === null) {
      hideOverlay();
      showEmpty();
      updateProgress();
      updateMatchCount();
      return;
    }

    hideEmpty();
    hideOverlay();
    cardTop.classList.remove("pop", "floating");
    void cardTop.offsetWidth; /* restart animation */
    cardTop.classList.add("pop", "floating");

    var name = card.name;
    $("card-name").textContent = name;
    $("card-type").textContent = "";
    $("card-meta").innerHTML = "";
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
    preloadNext();

    fetchCardData(name).then(function (data) {
      if (!app.session || !app.session.current() || app.session.current().name !== name) return;
      if (data) {
        $("card-name").textContent = data.name || name;
        $("card-type").textContent = data.typeLine || "";
        $("card-meta").innerHTML = renderMeta(data);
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
    // fly the card off
    cardTop.style.transition = "transform 0.28s cubic-bezier(0.2, 0.8, 0.3, 1)";
    cardTop.style.transform = "translateX(" + (decision === "like" ? 180 : -180) + "%) rotate(" + (decision === "like" ? 22 : -22) + "deg)";
    var result = app.session.swipe(decision);
    app.stateFile = applySwipe(app.stateFile, result.card, decision);
    saveState(app.stateFile).catch(function (err) {
      showToast("Save failed: " + err.message);
    });
    // transfer the swiped card out of the suggestions file
    app.suggestions = app.suggestions.filter(function (n) { return n !== result.card; });
    saveSuggestions(app.suggestions).catch(function (err) {
      showToast("Save failed: " + err.message);
    });
    updateMatchCount();
    setTimeout(function () {
      app.animating = false;
      render();
      if (wasZoomed && app.session && !app.session.isEmpty()) {
        toggleZoom();
      }
    }, 270);
  }

  function undo() {
    if (app.animating) return;
    if (!app.session) return;
    var card = app.session.undo();
    if (!card) {
      showToast("Nothing to undo");
      return;
    }
    app.stateFile = {
      version: app.stateFile.version || 1,
      suggested: app.stateFile.suggested.filter(function (n) { return n !== card.name; }),
      liked: app.session.likes().map(function (c) { return c.name; }),
    };
    saveState(app.stateFile).catch(function (err) {
      showToast("Save failed: " + err.message);
    });
    // transfer the card back into the suggestions file
    if (app.suggestions.indexOf(card.name) === -1) {
      app.suggestions = app.suggestions.concat([card.name]);
      saveSuggestions(app.suggestions).catch(function (err) {
        showToast("Save failed: " + err.message);
      });
    }
    updateMatchCount();
    render();
    showToast("Undo: " + card.name);
  }

  function reset() {
    if (!window.confirm("Reset the saved list? All dynamically blocked cards go back to the pool.")) return;
    var dynamic = app.stateFile.suggested.filter(function (n) { return app.seedNames.indexOf(n) === -1; });
    app.stateFile = { version: 1, suggested: [...app.seedNames], liked: [] };
    saveState(app.stateFile).catch(function (err) { showToast("Save failed: " + err.message); });
    // restore the dynamic cards into the suggestions file
    var restored = app.suggestions.concat(dynamic.filter(function (n) { return app.suggestions.indexOf(n) === -1; }));
    app.suggestions = restored;
    saveSuggestions(app.suggestions).catch(function (err) {
      showToast("Save failed: " + err.message);
    });
    var pool = buildPool(app.suggestions.map(function (n) { return { name: n }; }), {
      deck: app.deckNames,
      suggested: app.stateFile.suggested,
    });
    app.session = createSession(pool);
    render();
    showToast("Restarted");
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
    $("zoom-name").textContent = data ? data.name : card.name;
    $("zoom-type").textContent = data ? data.typeLine : "";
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
    cardTop.style.transform = "translateX(" + drag.dx + "px) rotate(" + (drag.dx / 18) + "deg)";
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
      cardTop.style.transform = "";
      $("badge-like").style.opacity = 0;
      $("badge-nope").style.opacity = 0;
    }
    drag = null;
  }

  cardTop.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);

  /* buttons + keyboard */
  $("btn-like").addEventListener("click", function () { decide("like"); });
  $("btn-nope").addEventListener("click", function () { decide("nope"); });
  $("btn-reset").addEventListener("click", reset);
  $("btn-undo").addEventListener("click", undo);
  $("btn-copy-empty").addEventListener("click", copyLikes);
  $("btn-restart").addEventListener("click", reset);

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
    else if (event.key === "Escape") { closePanel(); hideOverlay(); }
  });

  $("zoom").addEventListener("click", function () { closeZoom(); });

  /* matches panel */
  function openPanel() {
    renderPanel();
    $("panel").classList.add("open");
    $("panel").setAttribute("aria-hidden", "false");
  }

  function closePanel() {
    $("panel").classList.remove("open");
    $("panel").setAttribute("aria-hidden", "true");
  }

  async function renderPanel() {
    var body = $("panel-body");
    var liked = app.stateFile.liked.slice();
    if (liked.length === 0) {
      body.innerHTML = '<div class="panel-empty">No liked cards yet.<br>Swipe right or tap ♥.</div>';
      $("btn-copy").disabled = true;
      return;
    }
    $("btn-copy").disabled = false;
    body.innerHTML = liked.map(function (name) {
      return '<div class="match-row"><img data-name="' + escapeHtml(name) + '" alt="" hidden><div class="info"><strong>' + escapeHtml(name) + '</strong><small>loading …</small></div></div>';
    }).join("");
    var rows = body.querySelectorAll(".match-row");
    await Promise.all(Array.from(rows).map(async function (row) {
      var name = row.querySelector("img").getAttribute("data-name");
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

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* copy */
  async function copyLikes() {
    var liked = app.stateFile.liked.slice();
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

  /* ---------- boot ---------- */
  async function init() {
    try {
      var results = await Promise.all([
        fetchJSON("/suggestions.json"),
        fetchJSON("/deck-list.json"),
        fetchJSON("/seed-list.json"),
        fetchState(),
      ]);
      var suggestions = results[0];
      var deck = results[1];
      var seed = results[2];
      var stateFile = results[3];

      app.suggestions = (suggestions && suggestions.cards) || [];
      app.deckNames = uniqueNames(deck && deck.cards);
      app.seedNames = uniqueNames(seed && seed.cards);

      if (stateFile === null || !Array.isArray(stateFile.suggested)) {
        app.stateFile = { version: 1, suggested: app.seedNames.slice(), liked: [] };
        await saveState(app.stateFile);
      } else {
        app.stateFile = {
          version: stateFile.version || 1,
          suggested: (Array.isArray(stateFile.suggested) ? stateFile.suggested : app.seedNames.slice()),
          liked: Array.isArray(stateFile.liked) ? stateFile.liked : [],
        };
      }

      var pool = buildPool(
        app.suggestions.map(function (n) { return { name: n }; }),
        { deck: app.deckNames, suggested: app.stateFile.suggested }
      );
      app.session = createSession(pool);
      render();
    } catch (error) {
      var isDataError = error && /deck-list|suggested-list/.test(error.message);
      showErrorOverlay(
        isDataError ? "Deck data missing" : "App unreachable",
        isDataError
          ? "The app needs the deck data.\n\nPlease provide data/deck-list.json and data/suggested-list.json (see README).\n\n(" + error.message + ")"
          : "The app could not load its data.\n\nPlease open via the local server:\nnode serve.mjs\n\n(" + error.message + ")"
      );
    }
  }

  init();
})();
