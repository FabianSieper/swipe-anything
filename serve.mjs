/* Local server for the unified Swipe app (MTG + Geschenke modes).
 * Serves the built app (dist/index.html) and persists the per-mode data
 * files in dist/<mode>/ (keyed by Archidekt link for MTG, by person slug
 * for Geschenke).
 *
 * Usage: node serve.mjs  →  http://localhost:4173
 */
import { createServer } from "node:http";
import { readFile, writeFile, mkdir, cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
/* Runtime data lives in data/ (not dist/, which `ng build` wipes). */
const dataDir = join(root, "data");

const PORT = Number(process.env.PORT || 4173);

const MTG_DIR = join(dataDir, "mtg");
const GESCHENKE_DIR = join(dataDir, "geschenke");

const FILES = {
  "mtg-suggestions": join(MTG_DIR, "suggestions.json"),
  "mtg-suggested": join(MTG_DIR, "suggested.json"),
  "mtg-liked": join(MTG_DIR, "liked.json"),
  "mtg-commander-suggestions": join(MTG_DIR, "commander-suggestions.json"),
  "mtg-commander-suggested": join(MTG_DIR, "commander-suggested.json"),
  "mtg-commander-liked": join(MTG_DIR, "commander-liked.json"),
  "geschenke-suggestions": join(GESCHENKE_DIR, "suggestions.json"),
  "geschenke-suggested": join(GESCHENKE_DIR, "suggested.json"),
  "geschenke-liked": join(GESCHENKE_DIR, "liked.json"),
};

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function html(res, body) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(body);
}

function contentType(filePath) {
  switch (extname(filePath)) {
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".html":
      return "text/html; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".ico":
      return "image/x-icon";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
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

async function readBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
}

async function readJsonBody(req, res) {
  const body = await readBody(req);
  try {
    return JSON.parse(body);
  } catch {
    json(res, 400, { error: "invalid JSON" });
    return null;
  }
}

/* ---------- MTG helpers ---------- */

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

async function handleCardProxy(url, res) {
  // proxy for the Scryfall API — the server caches responses so the browser
  // doesn't hammer the API directly (rate limit / CORS)
  const name = url.searchParams.get("name") || "";
  if (!name) return json(res, 400, { error: "name query param required" });
  const cacheKey = "card:" + name.toLowerCase();
  if (cardCache.has(cacheKey)) return json(res, 200, cardCache.get(cacheKey));
  try {
    const upstream = await fetch("https://api.scryfall.com/cards/search?q=" + encodeURIComponent("lang:en " + name), { headers: { "User-Agent": "swipe-anything (local project)" } });
    if (!upstream.ok) {
      // fallback: exact name search
      const upstream2 = await fetch("https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(name), { headers: { "User-Agent": "swipe-anything (local project)" } });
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

/* ---------- MTG JSON handlers ---------- */

async function handleMtgSuggestions(req, res, isCommanders) {
  const file = isCommanders ? FILES["mtg-commander-suggestions"] : FILES["mtg-suggestions"];
  const isShared = !isCommanders; // the shared file also carries the deck list + meta
  if (req.method === "GET") {
    const fallback = isShared ? { version: 1, current: {}, deck: {}, meta: {} } : { version: 1, current: {} };
    const data = await readJson(file, fallback);
    if (isShared) {
      return json(res, 200, { version: data.version || 1, current: data.current || {}, deck: data.deck || {}, meta: data.meta || {} });
    }
    return json(res, 200, { version: data.version || 1, current: data.current || {} });
  }
  // POST
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  const data = await readJson(file, isShared ? { version: 1, current: {}, deck: {}, meta: {} } : { version: 1, current: {} });
  const current = data.current || {};
  current[archLink] = normalizeList(parsed.cards);
  const next = isShared
    ? { version: data.version || 1, current, deck: data.deck || {}, meta: data.meta || {} }
    : { version: data.version || 1, current };
  await writeJson(file, next);
  return json(res, 200, { ok: true, cards: next.current[archLink].length });
}

async function handleMtgSuggested(req, res, isCommanders) {
  const file = isCommanders ? FILES["mtg-commander-suggested"] : FILES["mtg-suggested"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, suggested: {} });
    return json(res, 200, { version: data.version || 1, suggested: data.suggested || {} });
  }
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  const data = await readJson(file, { version: 1, suggested: {} });
  const suggested = data.suggested || {};
  suggested[archLink] = normalizeList(parsed.suggested);
  const next = { version: data.version || 1, suggested };
  await writeJson(file, next);
  return json(res, 200, { ok: true, suggested: next.suggested[archLink].length });
}

async function handleMtgLiked(req, res, isCommanders) {
  const file = isCommanders ? FILES["mtg-commander-liked"] : FILES["mtg-liked"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, liked: {} });
    return json(res, 200, { version: data.version || 1, liked: data.liked || {} });
  }
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  const data = await readJson(file, { version: 1, liked: {} });
  const liked = data.liked || {};
  liked[archLink] = normalizeList(parsed.liked);
  const next = { version: data.version || 1, liked };
  await writeJson(file, next);
  return json(res, 200, { ok: true, liked: next.liked[archLink].length });
}

async function handleMtgDeck(req, res) {
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  const data = await readJson(FILES["mtg-suggestions"], { version: 1, current: {}, deck: {}, meta: {} });
  const deck = data.deck || {};
  deck[archLink] = normalizeList(parsed.deck);
  const next = { version: data.version || 1, current: data.current || {}, deck, meta: data.meta || {} };
  await writeJson(FILES["mtg-suggestions"], next);
  return json(res, 200, { ok: true, deck: next.deck[archLink].length });
}

/* ---------- Geschenke helpers + handlers ---------- */

function normalizeKey(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

function normalizeGift(entry) {
  const obj = typeof entry === "string" ? { name: entry } : entry;
  const name = String((obj && obj.name) || "").trim();
  if (!name) return null;
  const gift = { name };
  const desc = String((obj && obj.description) || "").trim();
  if (desc) gift.description = desc;
  return gift;
}

function normalizeGifts(list) {
  const seen = new Set();
  const out = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const gift = normalizeGift(entry);
    if (!gift) continue;
    const key = gift.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(gift);
  }
  return out;
}

async function handleGeschenkeSuggestions(req, res) {
  const file = FILES["geschenke-suggestions"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, current: {}, given: {}, meta: {} });
    return json(res, 200, {
      version: data.version || 1,
      current: data.current || {},
      given: data.given || {},
      meta: data.meta || {},
    });
  }
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const key = normalizeKey(parsed.key);
  if (!key) return json(res, 400, { error: "key required" });
  const data = await readJson(file, { version: 1, current: {}, given: {}, meta: {} });
  const current = data.current || {};
  current[key] = normalizeGifts(parsed.cards);
  const next = { version: data.version || 1, current, given: data.given || {}, meta: data.meta || {} };
  await writeJson(file, next);
  return json(res, 200, { ok: true, cards: next.current[key].length });
}

async function handleGeschenkeSuggested(req, res) {
  const file = FILES["geschenke-suggested"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, suggested: {} });
    return json(res, 200, { version: data.version || 1, suggested: data.suggested || {} });
  }
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const key = normalizeKey(parsed.key);
  if (!key) return json(res, 400, { error: "key required" });
  const data = await readJson(file, { version: 1, suggested: {} });
  const suggested = data.suggested || {};
  // suggested.json holds only not-liked gifts (disjoint from liked.json):
  // drop any entry that is already in the liked list
  const likedFile = await readJson(FILES["geschenke-liked"], { version: 1, liked: {} });
  const likedNames = new Set(((likedFile.liked || {})[key] || []).map((g) => String(g.name || "").trim().toLowerCase()));
  suggested[key] = normalizeGifts(parsed.suggested).filter((g) => !likedNames.has(g.name.toLowerCase()));
  const next = { version: data.version || 1, suggested };
  await writeJson(file, next);
  return json(res, 200, { ok: true, suggested: next.suggested[key].length });
}

async function handleGeschenkeLiked(req, res) {
  const file = FILES["geschenke-liked"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, liked: {} });
    return json(res, 200, { version: data.version || 1, liked: data.liked || {} });
  }
  const parsed = await readJsonBody(req, res);
  if (!parsed) return;
  const key = normalizeKey(parsed.key);
  if (!key) return json(res, 400, { error: "key required" });
  const data = await readJson(file, { version: 1, liked: {} });
  const liked = data.liked || {};
  // liked.json holds only liked gifts (disjoint from suggested.json):
  // drop any entry that is already in the not-liked list
  const suggestedFile = await readJson(FILES["geschenke-suggested"], { version: 1, suggested: {} });
  const notLikedNames = new Set(((suggestedFile.suggested || {})[key] || []).map((g) => String(g.name || "").trim().toLowerCase()));
  liked[key] = normalizeGifts(parsed.liked).filter((g) => !notLikedNames.has(g.name.toLowerCase()));
  const next = { version: data.version || 1, liked };
  await writeJson(file, next);
  return json(res, 200, { ok: true, liked: next.liked[key].length });
}

/* ---------- Test helper: restore the seed snapshots ---------- */

/**
 * E2E tests mutate the data files (swipes persist liked/suggested lists).
 * This restores data/mtg + data/geschenke from the immutable data/seed/
 * snapshots so every test starts from a known state.
 */
async function handleTestReset(res) {
  await cp(join(dataDir, "seed", "mtg"), MTG_DIR, { recursive: true });
  await cp(join(dataDir, "seed", "geschenke"), GESCHENKE_DIR, { recursive: true });
  return json(res, 200, { ok: true });
}

/* ---------- Router ---------- */

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = url.pathname;

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      const body = await readFile(join(dist, "index.html"), "utf8");
      return html(res, body);
    }

    if (req.method === "GET" && path === "/mtg/card") {
      return await handleCardProxy(url, res);
    }

    if (req.method === "POST" && path === "/__test/reset") {
      return await handleTestReset(res);
    }

    if (req.method === "POST" && path === "/mtg/deck") {
      return await handleMtgDeck(req, res);
    }

    if (path === "/mtg/suggestions" || path === "/mtg/suggestions.json") {
      return await handleMtgSuggestions(req, res, false);
    }
    if (path === "/mtg/commander-suggestions" || path === "/mtg/commander-suggestions.json") {
      return await handleMtgSuggestions(req, res, true);
    }
    if (path === "/mtg/suggested" || path === "/mtg/suggested.json") {
      return await handleMtgSuggested(req, res, false);
    }
    if (path === "/mtg/commander-suggested" || path === "/mtg/commander-suggested.json") {
      return await handleMtgSuggested(req, res, true);
    }
    if (path === "/mtg/liked" || path === "/mtg/liked.json") {
      return await handleMtgLiked(req, res, false);
    }
    if (path === "/mtg/commander-liked" || path === "/mtg/commander-liked.json") {
      return await handleMtgLiked(req, res, true);
    }

    if (path === "/geschenke/suggestions" || path === "/geschenke/suggestions.json") {
      return await handleGeschenkeSuggestions(req, res);
    }
    if (path === "/geschenke/suggested" || path === "/geschenke/suggested.json") {
      return await handleGeschenkeSuggested(req, res);
    }
    if (path === "/geschenke/liked" || path === "/geschenke/liked.json") {
      return await handleGeschenkeLiked(req, res);
    }

    // Static assets from dist/ (the built Angular app: main.js, styles.css, …).
    if (req.method === "GET") {
      const safePath = normalize(path).replace(/^([/\\])+/, "");
      const filePath = join(dist, safePath);
      if (filePath.startsWith(dist)) {
        try {
          const content = await readFile(filePath);
          res.writeHead(200, { "Content-Type": contentType(filePath), "Cache-Control": "no-cache" });
          return res.end(content);
        } catch {
          /* not a file — fall through to 404 */
        }
      }
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (error) {
    console.error("Server error:", error);
    json(res, 500, { error: String(error && error.message || error) });
  }
});

server.listen(PORT, () => {
  console.log(`Swipe (MTG + Geschenke) running: http://localhost:${PORT}`);
  console.log(`Files: mtg/${Object.keys(FILES).filter((k) => k.startsWith("mtg-")).map((k) => k.replace("mtg-", "") + ".json").join(", ")} · geschenke/${Object.keys(FILES).filter((k) => k.startsWith("geschenke-")).map((k) => k.replace("geschenke-", "") + ".json").join(", ")}`);
});
