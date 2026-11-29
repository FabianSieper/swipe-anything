/* Local server for the MTG Tinder app.
 * Serves the built app (dist/mtg-tinder.html) and persists the per-deck data
 * files in dist/ (keyed by Archidekt link).
 *
 * Usage: node serve.mjs  →  http://localhost:4173
 */
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");

const PORT = Number(process.env.PORT || 4173);

const FILES = {
  suggestions: join(dist, "suggestions.json"),
  suggested: join(dist, "suggested.json"),
  liked: join(dist, "liked.json"),
  "commander-suggestions": join(dist, "commander-suggestions.json"),
  "commander-suggested": join(dist, "commander-suggested.json"),
  "commander-liked": join(dist, "commander-liked.json"),
};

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

async function writeJson(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2));
}

function normalizeArchLink(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  return s.replace(/\/+$/, "");
}

function normalizeList(value) {
  const seen = new Set();
  const out = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const name = String(entry || "").trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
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

    // ---- per-deck JSON files (keyed by Archidekt link) ----

    if (req.method === "GET" && path === "/suggestions.json") {
      const data = await readJson(FILES.suggestions, { version: 1, current: {}, deck: {} });
      return json(res, 200, { version: data.version || 1, current: data.current || {}, deck: data.deck || {}, meta: data.meta || {} });
    }

    if (req.method === "POST" && path === "/suggestions") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES.suggestions, { version: 1, current: {}, deck: {} });
      const current = data.current || {};
      current[archLink] = normalizeList(parsed.cards);
      const next = { version: data.version || 1, current, deck: data.deck || {}, meta: data.meta || {} };
      await writeJson(FILES.suggestions, next);
      return json(res, 200, { ok: true, cards: next.current[archLink].length });
    }

    if (req.method === "POST" && path === "/deck") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES.suggestions, { version: 1, current: {}, deck: {} });
      const deck = data.deck || {};
      deck[archLink] = normalizeList(parsed.deck);
      const next = { version: data.version || 1, current: data.current || {}, deck, meta: data.meta || {} };
      await writeJson(FILES.suggestions, next);
      return json(res, 200, { ok: true, deck: next.deck[archLink].length });
    }

    if (req.method === "GET" && path === "/suggested.json") {
      const data = await readJson(FILES.suggested, { version: 1, suggested: {} });
      return json(res, 200, { version: data.version || 1, suggested: data.suggested || {} });
    }

    if (req.method === "POST" && path === "/suggested") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES.suggested, { version: 1, suggested: {} });
      const suggested = data.suggested || {};
      suggested[archLink] = normalizeList(parsed.suggested);
      const next = { version: data.version || 1, suggested };
      await writeJson(FILES.suggested, next);
      return json(res, 200, { ok: true, suggested: next.suggested[archLink].length });
    }

    if (req.method === "GET" && path === "/liked.json") {
      const data = await readJson(FILES.liked, { version: 1, liked: {} });
      return json(res, 200, { version: data.version || 1, liked: data.liked || {} });
    }

    if (req.method === "POST" && path === "/liked") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES.liked, { version: 1, liked: {} });
      const liked = data.liked || {};
      liked[archLink] = normalizeList(parsed.liked);
      const next = { version: data.version || 1, liked };
      await writeJson(FILES.liked, next);
      return json(res, 200, { ok: true, liked: next.liked[archLink].length });
    }

    // ---- commander tinder feature ----

    if (req.method === "GET" && path === "/commander-suggestions.json") {
      const data = await readJson(FILES["commander-suggestions"], { version: 1, current: {} });
      return json(res, 200, { version: data.version || 1, current: data.current || {} });
    }

    if (req.method === "POST" && path === "/commander-suggestions") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES["commander-suggestions"], { version: 1, current: {} });
      const current = data.current || {};
      current[archLink] = normalizeList(parsed.cards);
      const next = { version: data.version || 1, current };
      await writeJson(FILES["commander-suggestions"], next);
      return json(res, 200, { ok: true, cards: next.current[archLink].length });
    }

    if (req.method === "GET" && path === "/commander-suggested.json") {
      const data = await readJson(FILES["commander-suggested"], { version: 1, suggested: {} });
      return json(res, 200, { version: data.version || 1, suggested: data.suggested || {} });
    }

    if (req.method === "POST" && path === "/commander-suggested") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES["commander-suggested"], { version: 1, suggested: {} });
      const suggested = data.suggested || {};
      suggested[archLink] = normalizeList(parsed.suggested);
      const next = { version: data.version || 1, suggested };
      await writeJson(FILES["commander-suggested"], next);
      return json(res, 200, { ok: true, suggested: next.suggested[archLink].length });
    }

    if (req.method === "GET" && path === "/commander-liked.json") {
      const data = await readJson(FILES["commander-liked"], { version: 1, liked: {} });
      return json(res, 200, { version: data.version || 1, liked: data.liked || {} });
    }

    if (req.method === "POST" && path === "/commander-liked") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let parsed;
      try { parsed = JSON.parse(body); } catch { return json(res, 400, { error: "invalid JSON" }); }
      const archLink = normalizeArchLink(parsed && parsed.archLink);
      if (!archLink) return json(res, 400, { error: "archLink required" });
      const data = await readJson(FILES["commander-liked"], { version: 1, liked: {} });
      const liked = data.liked || {};
      liked[archLink] = normalizeList(parsed.liked);
      const next = { version: data.version || 1, liked };
      await writeJson(FILES["commander-liked"], next);
      return json(res, 200, { ok: true, liked: next.liked[archLink].length });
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
  console.log(`Files: ${Object.keys(FILES).map((k) => k + ".json").join(", ")}`);
});
