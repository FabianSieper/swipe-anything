/* Local server for the MTG Tinder app.
 * Serves dist/mtg-tinder.html and persists the state in a file
 * next to the HTML file (dist/mtg-tinder-state.json).
 *
 * Usage: node serve.mjs  →  http://localhost:4173
 */
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const statePath = join(dist, "mtg-tinder-state.json");
const suggestionsPath = join(dist, "suggestions.json");
const deckPath = join(root, "data", "deck-list.json");
const seedPath = join(root, "data", "suggested-list.json");

const PORT = Number(process.env.PORT || 4173);

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function html(res, body) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(body);
}

async function readJson(path, fallback) {
  try {
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/* Server-side cache for Scryfall responses (avoids rate limits + CORS issues). */
const cardCache = new Map();

function mapCard(card, name) {
  return {
    name: (card && card.name) || name,
    manaCost: (card && card.mana_cost) || "",
    typeLine: (card && card.type_line) || "",
    oracleText: (card && card.oracle_text) || "",
    edhrecRank: typeof (card && card.edhrec_rank) === "number" ? card.edhrec_rank : null,
    image: (card && card.image_uris && (card.image_uris.normal || card.image_uris.large || card.image_uris.art_crop)) || null,
    priceEur: (card && card.prices && card.prices.eur) || null,
    priceUsd: (card && card.prices && card.prices.usd) || null,
  };
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = url.pathname;

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      const body = await readFile(join(dist, "mtg-tinder.html"), "utf8");
      return html(res, body);
    }

    if (req.method === "GET" && path === "/suggestions.json") {
      return json(res, 200, await readJson(suggestionsPath, { version: 1, cards: [] }));
    }

    if (req.method === "GET" && path === "/card") {
      // proxy for the Scryfall API — the server caches responses so the browser
      // doesn't hammer the API directly (rate limit / CORS)
      const name = url.searchParams.get("name") || "";
      if (!name) return json(res, 400, { error: "name query param required" });
      const cacheKey = "card:" + name.toLowerCase();
      if (cardCache.has(cacheKey)) return json(res, 200, cardCache.get(cacheKey));
      try {
        const upstream = await fetch("https://api.scryfall.com/cards/search?q=" + encodeURIComponent("lang:en " + name), { headers: { "User-Agent": "mtg-tinder (local project)" } });
        if (!upstream.ok) {
          // fallback: exact name search
          const upstream2 = await fetch("https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(name), { headers: { "User-Agent": "mtg-tinder (local project)" } });
          if (!upstream2.ok) return json(res, 502, { error: "scryfall upstream error", status: upstream.status });
          const card = await upstream2.json();
          const payload = mapCard(card, name);
          cardCache.set(cacheKey, payload);
          return json(res, 200, payload);
        }
        const data = await upstream.json();
        const card = (data && data.data && data.data[0]) || null;
        if (!card) return json(res, 404, { error: "card not found" });
        const payload = mapCard(card, name);
        cardCache.set(cacheKey, payload);
        return json(res, 200, payload);
      } catch (error) {
        return json(res, 502, { error: "scryfall unreachable: " + String(error && error.message || error) });
      }
    }

    if (req.method === "GET" && path === "/deck-list.json") {
      const deck = await readJson(deckPath, null);
      if (deck === null) return json(res, 404, { error: "deck-list.json missing — please provide data/deck-list.json (see README)" });
      return json(res, 200, deck);
    }

    if (req.method === "GET" && path === "/seed-list.json") {
      const seed = await readJson(seedPath, null);
      if (seed === null) return json(res, 404, { error: "suggested-list.json missing — please provide data/suggested-list.json (see README)" });
      return json(res, 200, seed);
    }

    if (req.method === "GET" && path === "/state") {
      const state = await readJson(statePath, null);
      if (state === null) {
        return json(res, 404, { error: "no state yet" });
      }
      return json(res, 200, state);
    }

    if (req.method === "POST" && path === "/suggestions") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let suggestions;
      try {
        suggestions = JSON.parse(body);
      } catch {
        return json(res, 400, { error: "invalid JSON" });
      }
      if (!suggestions || !Array.isArray(suggestions.cards)) {
        return json(res, 400, { error: "suggestions.cards must be an array" });
      }
      await mkdir(dist, { recursive: true });
      await writeFile(suggestionsPath, JSON.stringify({
        version: suggestions.version || 1,
        source: suggestions.source || "",
        generatedAt: suggestions.generatedAt || new Date().toISOString(),
        cards: suggestions.cards,
      }, null, 2));
      return json(res, 200, { ok: true, cards: suggestions.cards.length });
    }

    if (req.method === "POST" && path === "/state") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let state;
      try {
        state = JSON.parse(body);
      } catch {
        return json(res, 400, { error: "invalid JSON" });
      }
      if (!state || !Array.isArray(state.suggested) || !Array.isArray(state.liked)) {
        return json(res, 400, { error: "state must have suggested[] and liked[]" });
      }
      await mkdir(dist, { recursive: true });
      await writeFile(statePath, JSON.stringify({ version: state.version || 1, suggested: state.suggested, liked: state.liked }, null, 2));
      return json(res, 200, { ok: true, suggested: state.suggested.length, liked: state.liked.length });
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (error) {
    console.error("Server error:", error);
    json(res, 500, { error: String(error && error.message || error) });
  }
});

server.listen(PORT, () => {
  console.log(`MTG Tinder running: http://localhost:${PORT}`);
  console.log(`State file: ${statePath}`);
});
