/* Local server for the unified Swipe app (MTG + Geschenke categories).
 * Serves the built app (dist/index.html) and persists the per-family data
 * files in data/<family>/ (keyed by Archidekt link for MTG, by person slug
 * for Geschenke).
 *
 * Usage: node serve.mjs  →  http://localhost:4173
 */
import { createServer } from "node:http";
import { readFile, writeFile, mkdir, cp, rm, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname, resolve, sep } from "node:path";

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
    case ".md":
      return "text/markdown; charset=utf-8";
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
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return fallback; // missing file — first run, never an error
  }
  // A leading BOM would make JSON.parse fail on an otherwise valid file.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  try {
    return JSON.parse(text);
  } catch {
    // Corrupt file: preserve the bytes instead of silently serving the
    // fallback — the next write would otherwise destroy the real content
    // forever. The app keeps running on the fallback; the agent can inspect
    // (and repair) the .corrupt copy. A second corruption overwrites the
    // previous .corrupt copy.
    const aside = `${path}.corrupt`;
    console.warn(`swipe-anything: ${path} is not valid JSON — moving it to ${aside}`);
    try {
      await rename(path, aside);
    } catch {
      /* two readers raced — one already moved it */
    }
    return fallback;
  }
}

/**
 * Writes JSON atomically: write to a temp file, then rename over the target.
 * A crash mid-write can never leave a half-written (and thus corrupt) data
 * file behind — rename is atomic on POSIX.
 */
async function writeJson(path, data) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, path);
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {});
    throw error;
  }
}

/**
 * Per-file write queue — serializes read-modify-write cycles so two
 * concurrent POSTs to the same file cannot interleave and lose an update.
 */
const writeQueues = new Map();
function withFileLock(file, fn) {
  const prev = writeQueues.get(file) || Promise.resolve();
  const run = prev.then(fn, fn); // run even if the previous write failed
  writeQueues.set(file, run.then(() => {}, () => {}));
  return run;
}

/** Body cap for JSON POSTs — mirrors the image handler's limit (memory-DoS). */
const JSON_MAX_BYTES = 5 * 1024 * 1024;

/** Returned (after answering) when a body is invalid/too large — distinct
 *  from any parsed value, so a valid falsy JSON body (`null`, `0`, `false`,
 *  `""`) can never be mistaken for "already answered". */
const INVALID_BODY = Symbol("invalid-body");

async function readJsonBody(req, res) {
  // Cap before buffering: a declared huge body must not be read at all.
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > JSON_MAX_BYTES) {
    json(res, 413, { error: `body too large (max ${JSON_MAX_BYTES / 1024 / 1024} MB)` });
    return INVALID_BODY;
  }
  let body = "";
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > JSON_MAX_BYTES) {
      json(res, 413, { error: `body too large (max ${JSON_MAX_BYTES / 1024 / 1024} MB)` });
      return INVALID_BODY;
    }
    body += chunk;
  }
  try {
    return JSON.parse(body);
  } catch {
    json(res, 400, { error: "invalid JSON" });
    return INVALID_BODY;
  }
}

/**
 * JSON-object body for the data POSTs: answers 400 for invalid JSON AND for
 * a non-object body (a bare `null`/`0`/`false`/`""` is valid JSON but
 * meaningless here — `if (!parsed) return;` used to answer nothing and the
 * request hung until client timeout). Returns INVALID_BODY once answered.
 */
async function readJsonObjectBody(req, res) {
  const parsed = await readJsonBody(req, res);
  if (parsed === INVALID_BODY) return INVALID_BODY;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    json(res, 400, { error: "body must be a JSON object" });
    return INVALID_BODY;
  }
  return parsed;
}

/* ---------- MTG helpers ---------- */

function normalizeArchLink(raw) {
  const s = String(raw || "").trim();
  // __proto__ is reserved: assigning it would hit the prototype setter —
  // nothing persists while the response claims ok (silent data loss).
  if (!s || s === "__proto__") return null;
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

/**
 * MTG pools are plain strings (rich items are geschenke-only, §6.3): an
 * object would stringify to "[object Object]" and every such card would
 * then dedup-collide. Answers 400 when the list is not all strings.
 */
function mtgStringsOnly(list, field, res) {
  if (list.every((entry) => typeof entry === "string")) return true;
  json(res, 400, { error: `${field} must contain plain strings — MTG has no rich items (geschenke does)` });
  return false;
}

/* Server-side cache for Scryfall responses (avoids rate limits + CORS issues).
 * Bounded (max entries, oldest evicted first) and time-limited so a long-running
 * server cannot grow without limit or serve stale data forever. */
const CARD_CACHE_MAX = 500;
const CARD_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const cardCache = new Map(); // key → { payload, at }

function cacheGet(key) {
  const hit = cardCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CARD_CACHE_TTL_MS) {
    cardCache.delete(key);
    return null;
  }
  return hit.payload;
}

function cacheSet(key, payload) {
  if (cardCache.size >= CARD_CACHE_MAX) {
    const oldest = cardCache.keys().next().value;
    if (oldest !== undefined) cardCache.delete(oldest);
  }
  cardCache.set(key, { payload, at: Date.now() });
}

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
  const name = (url.searchParams.get("name") || "").trim();
  if (!name) return json(res, 400, { error: "name query param required" });
  const cacheKey = "card:" + name.toLowerCase();
  const hit = cacheGet(cacheKey);
  if (hit) return json(res, 200, hit);

  const headers = { "User-Agent": "swipe-anything (local project)" };

  /** Exact-name lookup via the /cards/named endpoint. */
  async function fetchExact() {
    const res2 = await fetch("https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(name), { headers });
    if (!res2.ok) return null;
    return res2.json();
  }

  try {
    let card = null;
    const upstream = await fetch("https://api.scryfall.com/cards/search?q=" + encodeURIComponent("lang:en " + name), { headers });
    if (upstream.ok) {
      const data = await upstream.json();
      const found = (data && data.data && data.data[0]) || null;
      // The search endpoint is fuzzy — only accept the hit when it really is
      // the requested card, otherwise fall back to the exact lookup.
      if (found && String(found.name || "").trim().toLowerCase() === name.toLowerCase()) {
        card = found;
      }
    }
    if (!card) {
      card = await fetchExact();
      if (!card) {
        const status = upstream.ok ? 404 : 502;
        return json(res, status, { error: upstream.ok ? "card not found" : "scryfall upstream error", status: upstream.status });
      }
    }
    const payload = mapCard(card, name);
    cacheSet(cacheKey, payload);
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
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  if (!Array.isArray(parsed.cards)) return json(res, 400, { error: "cards must be an array" });
  if (!mtgStringsOnly(parsed.cards, "cards", res)) return;
  return withFileLock(file, async () => {
    const data = await readJson(file, isShared ? { version: 1, current: {}, deck: {}, meta: {} } : { version: 1, current: {} });
    const current = data.current || {};
    current[archLink] = normalizeList(parsed.cards);
    const deck = data.deck || {};
    // Auto-register the key (REQUIREMENTS.md §6.2): the deck section of the
    // SHARED file is the MTG candidate list for both features, so a key POSTed
    // here (even for commanders) must appear there — the picker never needs a
    // script run. An existing deck list is never touched.
    if (!Object.hasOwn(deck, archLink)) deck[archLink] = [];
    const next = isShared
      ? { version: data.version || 1, current, deck, meta: data.meta || {} }
      : { version: data.version || 1, current };
    await writeJson(file, next);
    if (!isShared) {
      // Commander pools live in their own file, but the picker's deck list is
      // the shared one — mirror the auto-registration there too.
      await withFileLock(FILES["mtg-suggestions"], async () => {
        const shared = await readJson(FILES["mtg-suggestions"], { version: 1, current: {}, deck: {}, meta: {} });
        const sharedDeck = shared.deck || {};
        if (!Object.hasOwn(sharedDeck, archLink)) {
          sharedDeck[archLink] = [];
          await writeJson(FILES["mtg-suggestions"], { version: shared.version || 1, current: shared.current || {}, deck: sharedDeck, meta: shared.meta || {} });
        }
      });
    }
    return json(res, 200, { ok: true, cards: next.current[archLink].length });
  });
}

async function handleMtgSuggested(req, res, isCommanders) {
  const file = isCommanders ? FILES["mtg-commander-suggested"] : FILES["mtg-suggested"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, suggested: {} });
    return json(res, 200, { version: data.version || 1, suggested: data.suggested || {} });
  }
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  if (!Array.isArray(parsed.suggested)) return json(res, 400, { error: "suggested must be an array" });
  if (!mtgStringsOnly(parsed.suggested, "suggested", res)) return;
  return withFileLock(file, async () => {
    const data = await readJson(file, { version: 1, suggested: {} });
    const suggested = data.suggested || {};
    suggested[archLink] = normalizeList(parsed.suggested);
    const next = { version: data.version || 1, suggested };
    await writeJson(file, next);
    return json(res, 200, { ok: true, suggested: next.suggested[archLink].length });
  });
}

async function handleMtgLiked(req, res, isCommanders) {
  const file = isCommanders ? FILES["mtg-commander-liked"] : FILES["mtg-liked"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, liked: {} });
    return json(res, 200, { version: data.version || 1, liked: data.liked || {} });
  }
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  if (!Array.isArray(parsed.liked)) return json(res, 400, { error: "liked must be an array" });
  if (!mtgStringsOnly(parsed.liked, "liked", res)) return;
  return withFileLock(file, async () => {
    const data = await readJson(file, { version: 1, liked: {} });
    const liked = data.liked || {};
    liked[archLink] = normalizeList(parsed.liked);
    const next = { version: data.version || 1, liked };
    await writeJson(file, next);
    return json(res, 200, { ok: true, liked: next.liked[archLink].length });
  });
}

async function handleMtgDeck(req, res) {
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const archLink = normalizeArchLink(parsed && parsed.archLink);
  if (!archLink) return json(res, 400, { error: "archLink required" });
  if (!Array.isArray(parsed.deck)) return json(res, 400, { error: "deck must be an array" });
  if (!mtgStringsOnly(parsed.deck, "deck", res)) return;
  const file = FILES["mtg-suggestions"];
  return withFileLock(file, async () => {
    const data = await readJson(file, { version: 1, current: {}, deck: {}, meta: {} });
    const deck = data.deck || {};
    deck[archLink] = normalizeList(parsed.deck);
    const next = { version: data.version || 1, current: data.current || {}, deck, meta: data.meta || {} };
    await writeJson(file, next);
    return json(res, 200, { ok: true, deck: next.deck[archLink].length });
  });
}

/* ---------- Geschenke helpers + handlers ---------- */

function normalizeKey(raw) {
  const s = String(raw || "").trim().replace(/\/+$/, "");
  // Reserved like in normalizeArchLink — `container["__proto__"] = …` would
  // hit the prototype setter and vanish.
  return s === "__proto__" ? "" : s;
}

function normalizeGift(entry) {
  const obj = typeof entry === "string" ? { name: entry } : entry;
  const name = String((obj && obj.name) || "").trim();
  if (!name) return null;
  const gift = { name };
  const desc = String((obj && obj.description) || "").trim();
  if (desc) gift.description = desc;
  // Optional rich fields (REQUIREMENTS.md §6): tags/image/icon/price survive
  // normalisation so agent-attached data rides through swipes into liked.
  if (Array.isArray(obj.tags)) {
    const tags = obj.tags.map((t) => String(t).trim()).filter(Boolean);
    if (tags.length) gift.tags = tags;
  }
  for (const key of ["image", "icon", "price"]) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) gift[key] = value.trim();
  }
  return gift;
}

/** Keeps only JSON-safe scalar values (and string arrays) from an agent meta object. */
function sanitizeMeta(value) {
  const out = {};
  if (!value || typeof value !== "object") return out;
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === "string" || typeof raw === "number") out[key] = raw;
    else if (Array.isArray(raw)) {
      const list = raw.map((x) => String(x).trim()).filter(Boolean);
      if (list.length) out[key] = list;
    }
  }
  return out;
}

/* ---------- Agent image uploads ---------- */

const ASSETS_DIR = join(dataDir, "assets");
const IMAGE_EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};
const IMAGE_ASSET_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/**
 * POST /__agent/image — raw image bytes, the content-type picks the extension.
 * Stored under data/assets so item payloads stay small (the item only
 * references the returned URL).
 */
async function handleAgentImage(req, res) {
  // Content-type first: an unsupported type must 415 without buffering the body.
  const type = String(req.headers["content-type"] || "").split(";")[0].trim();
  const ext = IMAGE_EXTENSIONS[type];
  if (!ext) return json(res, 415, { error: "unsupported content-type; use image/png|jpeg|webp|gif|svg+xml" });

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > IMAGE_MAX_BYTES) return json(res, 413, { error: "image too large (max 4 MB)" });
    chunks.push(chunk);
  }
  // A zero-byte body is not an image — storing it would just create a dead asset.
  if (!size) return json(res, 400, { error: "empty image body" });

  const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  await mkdir(ASSETS_DIR, { recursive: true });
  await writeFile(join(ASSETS_DIR, name), Buffer.concat(chunks));
  return json(res, 200, { ok: true, url: `/__agent/image/${name}` });
}

/** GET /__agent/image/<file> — serves an uploaded asset (traversal-safe). */
async function serveAgentImage(name, res) {
  const match = /^([a-z0-9-]+)\.(png|jpg|webp|gif|svg)$/i.exec(name);
  if (!match) {
    res.writeHead(404);
    return res.end("Not found");
  }
  try {
    const content = await readFile(join(ASSETS_DIR, name));
    const ext = match[2].toLowerCase();
    const headers = { "Content-Type": IMAGE_ASSET_TYPES[ext], "Cache-Control": "no-store" };
    // SVGs can carry scripts; served inert so opening the URL directly never
    // executes anything in the app's origin.
    if (ext === "svg") headers["Content-Security-Policy"] = "default-src 'none'";
    res.writeHead(200, headers);
    return res.end(content);
  } catch {
    res.writeHead(404);
    return res.end("Not found");
  }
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
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const key = normalizeKey(parsed.key);
  if (!key) return json(res, 400, { error: "key required" });
  if (!Array.isArray(parsed.cards)) return json(res, 400, { error: "cards must be an array" });
  return withFileLock(file, async () => {
    const data = await readJson(file, { version: 1, current: {}, given: {}, meta: {} });
    const current = data.current || {};
    current[key] = normalizeGifts(parsed.cards);
    const meta = data.meta || {};
    // Auto-register the person (REQUIREMENTS.md §6.2): the meta section is the
    // Geschenke candidate list; an HTTP-only agent must be able to surface a
    // new person without scripts/add-person.mjs. Existing meta stays untouched.
    if (!Object.hasOwn(meta, key)) meta[key] = {};
    // Optional meta merge (name/occasion/budget/…) — HTTP-only agents can set
    // it on the same call that fills the pool (REQUIREMENTS.md §6.3).
    if (parsed.meta) meta[key] = { ...meta[key], ...sanitizeMeta(parsed.meta) };
    const next = { version: data.version || 1, current, given: data.given || {}, meta };
    await writeJson(file, next);
    return json(res, 200, { ok: true, cards: next.current[key].length });
  });
}

async function handleGeschenkeSuggested(req, res) {
  const file = FILES["geschenke-suggested"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, suggested: {} });
    return json(res, 200, { version: data.version || 1, suggested: data.suggested || {} });
  }
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const key = normalizeKey(parsed.key);
  if (!key) return json(res, 400, { error: "key required" });
  if (!Array.isArray(parsed.suggested)) return json(res, 400, { error: "suggested must be an array" });
  // Lock BOTH files in a fixed order (suggested → liked, same as the liked
  // handler) so the disjointness check reads the sibling under its lock —
  // undo + immediate re-like racing two in-flight saves can no longer
  // interleave and drop an item.
  return withFileLock(file, () =>
    withFileLock(FILES["geschenke-liked"], async () => {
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
    })
  );
}

async function handleGeschenkeLiked(req, res) {
  const file = FILES["geschenke-liked"];
  if (req.method === "GET") {
    const data = await readJson(file, { version: 1, liked: {} });
    return json(res, 200, { version: data.version || 1, liked: data.liked || {} });
  }
  const parsed = await readJsonObjectBody(req, res);
  if (parsed === INVALID_BODY) return;
  const key = normalizeKey(parsed.key);
  if (!key) return json(res, 400, { error: "key required" });
  if (!Array.isArray(parsed.liked)) return json(res, 400, { error: "liked must be an array" });
  // Same fixed lock order as the suggested handler (suggested → liked).
  return withFileLock(FILES["geschenke-suggested"], () =>
    withFileLock(file, async () => {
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
    })
  );
}

/* ---------- List export (REQUIREMENTS.md §6) ---------- */

const EXPORT_LISTS = ["unswiped", "swiped", "liked", "disliked"];
const EXPORT_CSV_COLUMNS = ["name", "description", "tags", "image", "icon", "price"];

/** The comparable name of an item (string or object form), trimmed+lowercased. */
function entryName(entry) {
  const name = typeof entry === "string" ? entry : String((entry && entry.name) || "");
  return name.trim().toLowerCase();
}

/**
 * Hand-edited data files can carry wrong types; the export reads defensively
 * (like the client loaders) and never throws.
 */
function readList(container, key) {
  const value = container && typeof container === "object" ? container[key] : undefined;
  return Array.isArray(value) ? value : [];
}

function hasKey(container, key) {
  // Object.hasOwn, not `in`: prototype-chain names (__proto__, toString, …)
  // are not data keys.
  return !!container && typeof container === "object" && Object.hasOwn(container, key);
}

/** The set of normalized names of a list (for exclusion/dedup). */
function normalizedNames(list) {
  const out = new Set();
  for (const entry of Array.isArray(list) ? list : []) {
    const n = entryName(entry);
    if (n) out.add(n);
  }
  return out;
}

/** RFC 4180 cell escaping (quote only when needed, double inner quotes). */
function csvCell(value) {
  const s = String(value == null ? "" : value);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** CSV with a UTF-8 BOM (Excel reads umlauts correctly) + rich-item columns. */
function toCsv(items) {
  const lines = [EXPORT_CSV_COLUMNS.join(",")];
  for (const item of items) {
    // Defensive (the readList promise): hand-edited files can carry null or
    // primitive ENTRIES — `obj.name` on null used to throw AFTER writeHead,
    // and the 500 fallback then killed the server (ERR_HTTP_HEADERS_SENT).
    const obj = typeof item === "string" ? { name: item } : item && typeof item === "object" ? item : { name: "" };
    lines.push(
      [
        obj.name ?? "",
        obj.description ?? "",
        Array.isArray(obj.tags) ? obj.tags.join("; ") : "",
        obj.image ?? "",
        obj.icon ?? "",
        obj.price ?? "",
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Same filename logic as the client's exportFileName (keep in sync). */
function exportFileName(category, key, list, format) {
  const slug =
    String(key)
      .normalize("NFD")
      .replace(/\p{M}+/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "") || "list";
  return `swipe-${category}-${slug}-${list}.${format}`;
}

/**
 * GET /__agent/export?category&key&list&format — the four swipe lists
 * (REQUIREMENTS.md §6): unswiped = current − deck/given − suggested − liked,
 * swiped = suggested ∪ liked, liked = liked, disliked = suggested − liked.
 */
async function handleAgentExport(url, res) {
  const category = url.searchParams.get("category") || "";
  const key = (url.searchParams.get("key") || "").trim();
  // An empty value (list=) is bad input, not "absent" — only a missing
  // parameter falls back to the default.
  const rawList = url.searchParams.get("list");
  const list = rawList === null ? "unswiped" : rawList;
  const rawFormat = url.searchParams.get("format");
  const format = rawFormat === null ? "json" : rawFormat;

  if (!EXPORT_LISTS.includes(list)) {
    return json(res, 400, { error: `list must be one of: ${EXPORT_LISTS.join(", ")}` });
  }
  if (format !== "json" && format !== "csv") {
    return json(res, 400, { error: "format must be json or csv" });
  }
  if (!key) {
    return json(res, 400, { error: "key required" });
  }

  let current;
  let suggested;
  let liked;
  let excluded;
  let known = false;

  if (category === "mtg-cards" || category === "mtg-commanders") {
    const isCommanders = category === "mtg-commanders";
    const suggFile = await readJson(
      isCommanders ? FILES["mtg-commander-suggestions"] : FILES["mtg-suggestions"],
      { version: 1, current: {} }
    );
    // The deck exclusion list always lives in the SHARED file — the client
    // reads it for both features (data.service loadMtg).
    const shared = await readJson(FILES["mtg-suggestions"], { version: 1, current: {}, deck: {} });
    const sugg = await readJson(isCommanders ? FILES["mtg-commander-suggested"] : FILES["mtg-suggested"], { version: 1, suggested: {} });
    const lkd = await readJson(isCommanders ? FILES["mtg-commander-liked"] : FILES["mtg-liked"], { version: 1, liked: {} });
    current = readList(suggFile.current, key);
    suggested = readList(sugg.suggested, key);
    liked = readList(lkd.liked, key);
    excluded = readList(shared.deck, key);
    known =
      hasKey(suggFile.current, key) ||
      hasKey(sugg.suggested, key) ||
      hasKey(lkd.liked, key) ||
      hasKey(shared.deck, key);
  } else if (category === "geschenke") {
    const suggFile = await readJson(FILES["geschenke-suggestions"], { version: 1, current: {}, given: {}, meta: {} });
    const sugg = await readJson(FILES["geschenke-suggested"], { version: 1, suggested: {} });
    const lkd = await readJson(FILES["geschenke-liked"], { version: 1, liked: {} });
    current = readList(suggFile.current, key);
    suggested = readList(sugg.suggested, key);
    liked = readList(lkd.liked, key);
    excluded = readList(suggFile.given, key);
    known =
      hasKey(suggFile.current, key) ||
      hasKey(suggFile.meta, key) ||
      hasKey(sugg.suggested, key) ||
      hasKey(lkd.liked, key);
  } else {
    return json(res, 400, { error: "unknown category" });
  }

  if (!known) {
    return json(res, 404, { error: `unknown key for ${category}` });
  }

  const suggestedNames = normalizedNames(suggested);
  const likedNames = normalizedNames(liked);
  const excludedNames = normalizedNames(excluded);
  // The app's pool excludes everything swiped: geschenke files are disjoint
  // (the client posts suggested minus liked, and merges liked back at load),
  // MTG keeps the full block-list — excluding suggested ∪ liked matches both.
  const swipedNames = new Set([...suggestedNames, ...likedNames]);

  let items;
  if (list === "unswiped") {
    items = current.filter((entry) => {
      const n = entryName(entry);
      return n && !excludedNames.has(n) && !swipedNames.has(n);
    });
  } else if (list === "swiped") {
    const seen = new Set();
    items = [];
    for (const entry of suggested.concat(liked)) {
      const n = entryName(entry);
      if (!n || seen.has(n)) continue;
      seen.add(n);
      items.push(entry);
    }
  } else if (list === "liked") {
    items = liked;
  } else {
    // disliked — swiped but not liked
    items = suggested.filter((entry) => !likedNames.has(entryName(entry)));
  }

  const filename = exportFileName(category, key, list, format);
  // Node rejects non-latin1/control characters in header values — a CJK key
  // made writeHead throw ERR_INVALID_CHAR. RFC 6266: ASCII fallback for old
  // clients, percent-encoded filename* carries the real UTF-8 name. (The
  // slug only ever yields letters/digits/hyphens, so encodeURIComponent's
  // output stays within RFC 6266 attr-chars.)
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, "-");
  const headers = {
    "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  };
  // Compute the body BEFORE writeHead: a serialization failure must not
  // leave headers already sent (the 500 fallback would then double-send).
  const body = format === "csv" ? toCsv(items) : JSON.stringify(items, null, 2);
  if (format === "csv") {
    res.writeHead(200, { ...headers, "Content-Type": "text/csv; charset=utf-8" });
    return res.end(body);
  }
  res.writeHead(200, { ...headers, "Content-Type": "application/json; charset=utf-8" });
  return res.end(body);
}

/* ---------- Agent management: delete / clear / reset (REQUIREMENTS.md §6.7) ---------- */

/** Category → family. The two MTG categories share one data layer. */
const CATEGORY_FAMILY = {
  "mtg-cards": "mtg",
  "mtg-commanders": "mtg",
  geschenke: "geschenke",
};

/**
 * Per-family file plan: which file carries which keyed containers. One plan
 * drives key-delete, category-wipe and wipe-all, so the three can never
 * drift apart.
 */
const FAMILY_PLANS = {
  mtg: [
    { file: "mtg-suggestions", sections: ["current", "deck", "meta"] },
    { file: "mtg-suggested", sections: ["suggested"] },
    { file: "mtg-liked", sections: ["liked"] },
    { file: "mtg-commander-suggestions", sections: ["current"] },
    { file: "mtg-commander-suggested", sections: ["suggested"] },
    { file: "mtg-commander-liked", sections: ["liked"] },
  ],
  geschenke: [
    { file: "geschenke-suggestions", sections: ["current", "given", "meta"] },
    { file: "geschenke-suggested", sections: ["suggested"] },
    { file: "geschenke-liked", sections: ["liked"] },
  ],
};

/** Sections carrying swipe progress — a progress reset clears exactly these. */
const PROGRESS_SECTIONS = ["suggested", "liked"];

/**
 * Progress pairs: the current-file a reset refills and the progress files
 * whose items return to it. decide() prunes swiped items from current and
 * persists them (data.service), so clearing suggested/liked alone would NOT
 * make the items swipable again — the reset moves them back first
 * (REQUIREMENTS §6.7). Keep in sync with FAMILY_PLANS.
 */
const PROGRESS_PAIRS = {
  mtg: [
    { current: "mtg-suggestions", progress: [["mtg-suggested", "suggested"], ["mtg-liked", "liked"]] },
    { current: "mtg-commander-suggestions", progress: [["mtg-commander-suggested", "suggested"], ["mtg-commander-liked", "liked"]] },
  ],
  geschenke: [
    { current: "geschenke-suggestions", progress: [["geschenke-suggested", "suggested"], ["geschenke-liked", "liked"]] },
  ],
};

/**
 * Moves swiped items (scoped key or every key) back into the current pool of
 * each pair — BEFORE the progress files are cleared. Dedup by name: items
 * the client already restored (undo) are not added twice. Restored items
 * append to the pool; the original pre-swipe order is not recoverable.
 */
async function restoreProgress(family, key) {
  let restored = 0;
  for (const { current: currentFile, progress } of PROGRESS_PAIRS[family]) {
    // Gather first (outside the lock): the progress files are only read
    // here, cleared afterwards by wipeFamily under their own locks.
    const byKey = new Map();
    for (const [pFile, section] of progress) {
      const data = await readJson(FILES[pFile], {});
      const container = data[section];
      if (!container || typeof container !== "object") continue;
      const keys = key === null ? Object.keys(container) : Object.hasOwn(container, key) ? [key] : [];
      for (const k of keys) {
        const bucket = byKey.get(k) || [];
        if (Array.isArray(container[k])) bucket.push(...container[k]);
        byKey.set(k, bucket);
      }
    }
    if (!byKey.size) continue;
    await withFileLock(FILES[currentFile], async () => {
      const currentData = await readJson(FILES[currentFile], { version: 1, current: {} });
      const current = currentData.current || {};
      let touched = false;
      for (const [k, list] of byKey) {
        const have = new Set(readList(current, k).map(entryName));
        const additions = [];
        for (const item of list) {
          const n = entryName(item);
          if (!n || have.has(n)) continue;
          have.add(n);
          additions.push(item);
        }
        if (!additions.length) continue;
        current[k] = readList(current, k).concat(additions);
        restored += additions.length;
        touched = true;
      }
      if (touched) await writeJson(FILES[currentFile], currentData);
    });
  }
  return restored;
}

/**
 * Deletes `key` (or every key when key === null) from the given sections of
 * every planned file of the family. Files without a match are never touched
 * (a missing file is never created). Returns pool-item counts per section
 * plus the number of distinct keys hit.
 */
async function wipeFamily(family, sections, key) {
  const removed = { current: 0, suggested: 0, liked: 0 };
  const keysHit = new Set();
  for (const { file, sections: fileSections } of FAMILY_PLANS[family]) {
    const used = sections === null ? fileSections : fileSections.filter((s) => sections.includes(s));
    if (!used.length) continue;
    let touched = false;
    await withFileLock(FILES[file], async () => {
      const data = await readJson(FILES[file], {});
      for (const section of used) {
        const container = data[section];
        if (!container || typeof container !== "object") continue;
        const targets = key === null ? Object.keys(container) : Object.hasOwn(container, key) ? [key] : [];
        for (const k of targets) {
          const value = container[k];
          delete container[k];
          touched = true;
          keysHit.add(k);
          if (removed[section] !== undefined && Array.isArray(value)) removed[section] += value.length;
        }
      }
      if (touched) await writeJson(FILES[file], data);
    });
  }
  return { removed, keysRemoved: keysHit.size };
}

/**
 * DELETE /__agent/key|category|progress|all — the management operations
 * (REQUIREMENTS.md §6.7): delete one key, wipe one category, reset swipe
 * progress, or wipe everything. Destructive by design and agent-only — no UI
 * surface. Idempotent: an unknown key returns 200 with zero removed; a bad
 * scope (missing/unknown category, missing/empty key) returns 400.
 */
async function handleAgentManagement(url, path, res) {
  const isAll = path === "/__agent/all";
  const category = url.searchParams.get("category") || "";
  const rawKey = url.searchParams.get("key");
  const key = rawKey === null ? null : rawKey.trim();

  if (!isAll) {
    if (!category) return json(res, 400, { error: "category required", categories: Object.keys(CATEGORY_FAMILY) });
    if (!CATEGORY_FAMILY[category]) {
      return json(res, 400, { error: "unknown category: " + category, categories: Object.keys(CATEGORY_FAMILY) });
    }
  }
  if (path === "/__agent/key" && !key) return json(res, 400, { error: "key required" });
  // An explicitly empty key on /progress is bad input too — only an omitted
  // parameter means "the whole category".
  if (path === "/__agent/progress" && rawKey !== null && !key) return json(res, 400, { error: "key required (omit it to reset the whole category)" });

  if (path === "/__agent/key") {
    const { removed, keysRemoved } = await wipeFamily(CATEGORY_FAMILY[category], null, key);
    // keysRemoved distinguishes "deleted" from "never existed" — a key that
    // only carried the auto-registered deck/meta entry has zero pool items.
    return json(res, 200, { ok: true, category, key, removed, keysRemoved });
  }

  if (path === "/__agent/category") {
    const { keysRemoved } = await wipeFamily(CATEGORY_FAMILY[category], null, null);
    return json(res, 200, { ok: true, category, keysRemoved });
  }

  if (path === "/__agent/progress") {
    const family = CATEGORY_FAMILY[category];
    // Restore first, then clear: swiped items return to the pool so the
    // whole category is swipable again (REQUIREMENTS §6.7).
    const restored = await restoreProgress(family, key);
    const { removed } = await wipeFamily(family, PROGRESS_SECTIONS, key);
    return json(res, 200, {
      ok: true,
      category,
      key,
      restored,
      cleared: { suggested: removed.suggested, liked: removed.liked },
    });
  }

  // /__agent/all — every family; the app returns to its first-visit state.
  let keysRemoved = 0;
  for (const family of new Set(Object.values(CATEGORY_FAMILY))) {
    keysRemoved += (await wipeFamily(family, null, null)).keysRemoved;
  }
  return json(res, 200, { ok: true, keysRemoved });
}

/* ---------- Agent interface ---------- */

/**
 * The agent's discovery entry point (REQUIREMENTS.md §6): a machine-readable
 * manifest so a locally running agent can fill the app with zero user
 * involvement. Legacy HTTP-era contract — inert for the app since R1b
 * (its data lives in the browser) and removed at R5; the served HTML has
 * linked the static agent guide (`/agent.md`, contract 3) since R2a-4.
 * The category list mirrors src/app/data/categories.ts (the UI registry)
 * — keep both in sync.
 */
function handleAgentManifest(res) {
  json(res, 200, {
    name: 'swipe-anything',
    version: 1,
    summary:
      'Local swipe app (MTG cards, MTG commanders, gifts). A local AI agent fills the suggestion pools over plain HTTP; the user only names the topic. Pools persist as JSON files under data/<family>/ and survive browser sessions and server restarts.',
    baseUrl: '/',
    discovery: {
      manifest: 'GET /__agent',
      htmlMarker: 'meta[name="swipe-agent"]',
    },
    categories: [
      {
        id: 'mtg-cards',
        family: 'mtg',
        emoji: '🃏',
        keyField: 'archLink',
        keyHint: 'stable deck id, e.g. an Archidekt deck URL',
        itemForm: 'string (card name); art/prices resolve lazily via /mtg/card',
        endpoints: {
          suggestions: { get: 'GET /mtg/suggestions', post: 'POST /mtg/suggestions', body: '{ archLink, cards: string[] }' },
          suggested: { get: 'GET /mtg/suggested', post: 'POST /mtg/suggested', body: '{ archLink, suggested: string[] }' },
          liked: { get: 'GET /mtg/liked', post: 'POST /mtg/liked', body: '{ archLink, liked: string[] }' },
        },
      },
      {
        id: 'mtg-commanders',
        family: 'mtg',
        emoji: '👑',
        keyField: 'archLink',
        keyHint: 'stable deck id, e.g. an Archidekt deck URL',
        itemForm: 'string (card name); art/prices resolve lazily via /mtg/card',
        endpoints: {
          suggestions: { get: 'GET /mtg/commander-suggestions', post: 'POST /mtg/commander-suggestions', body: '{ archLink, cards: string[] }' },
          suggested: { get: 'GET /mtg/commander-suggested', post: 'POST /mtg/commander-suggested', body: '{ archLink, suggested: string[] }' },
          liked: { get: 'GET /mtg/commander-liked', post: 'POST /mtg/commander-liked', body: '{ archLink, liked: string[] }' },
        },
      },
      {
        id: 'geschenke',
        family: 'geschenke',
        emoji: '🎁',
        keyField: 'key',
        keyHint: 'person slug, e.g. "anna"',
        itemForm: 'string or object (the object form carries description, tags, image, icon and price — all optional)',
        endpoints: {
          suggestions: { get: 'GET /geschenke/suggestions', post: 'POST /geschenke/suggestions', body: '{ key, cards: (string|object)[] }' },
          suggested: { get: 'GET /geschenke/suggested', post: 'POST /geschenke/suggested', body: '{ key, suggested: (string|object)[] }' },
          liked: { get: 'GET /geschenke/liked', post: 'POST /geschenke/liked', body: '{ key, liked: (string|object)[] }' },
        },
      },
    ],
    itemSchema: {
      note: 'An item is a plain string (the name) or an object. Only name is required; every other field is optional and survives swipes (suggested/liked). Items without a name are dropped silently — the response count reflects the survivors. The object form applies to geschenke; MTG items are plain names (art/prices resolve via /mtg/card).',
      fields: {
        name: { type: 'string', required: true },
        description: { type: 'string', optional: true },
        tags: { type: 'string[]', optional: true },
        image: { type: 'string', optional: true, note: 'URL, data URL, or the url returned by POST /__agent/image' },
        icon: { type: 'string', optional: true, note: 'emoji shown instead of the category fallback' },
        price: { type: 'string', optional: true },
      },
    },
    imageUpload: {
      post: 'POST /__agent/image',
      body: 'raw image bytes; content-type image/png|jpeg|webp|gif|svg+xml (max 4 MB)',
      returns: '{ url } — reference it from item.image to keep payloads small',
    },
    keyMeta: {
      note: 'geschenke suggestions POSTs accept an optional meta object (name/occasion/budget/…) merged into the person meta; MTG deck meta stays script-driven.',
    },
    export: {
      get: 'GET /__agent/export',
      query: {
        category: 'one of the category ids above',
        key: 'the deck archLink (MTG) or person slug (Geschenke)',
        list: 'unswiped | swiped | liked | disliked (default unswiped)',
        format: 'json | csv (default json)',
      },
      note: 'Lists mirror the swipe state: unswiped = the remaining pool (current minus deck/given minus suggested minus liked), swiped = suggested + liked, liked = liked, disliked = suggested minus liked. CSV columns: name,description,tags,image,icon,price (tags joined with "; "), UTF-8 BOM for Excel.',
    },
    management: {
      note: 'Clear/delete/reset operations. Destructive, agent-only — there is no UI for them. Idempotent: an unknown key returns 200 with zero removed; a missing/unknown category or an empty key is a 400. Keys with special characters (MTG archLinks contain : and /) must be URL-encoded in the query. After any of these the app picks the change up on the next page load.',
      endpoints: {
        deleteKey: {
          delete: 'DELETE /__agent/key?category=<id>&key=<k>',
          note: 'Removes one deck/person from every file of its family: current, suggested, liked and the auto-registered deck/meta/given entries. MTG keys live in both features — one delete covers both.',
          returns: '{ ok, category, key, removed: { current, suggested, liked }, keysRemoved } — pool-item counts; keysRemoved (0/1) tells "deleted" from "never existed"',
        },
        deleteCategory: {
          delete: 'DELETE /__agent/category?category=<id>',
          note: 'Removes every key of the category. The two MTG categories share one data layer — wiping either wipes the data of both views.',
          returns: '{ ok, category, keysRemoved }',
        },
        resetProgress: {
          delete: 'DELETE /__agent/progress?category=<id>&key=<k>',
          note: 'Clears suggested+liked for the key — or for the whole category when key is omitted — so every item can be swiped again; current/deck/given/meta are untouched. Swiped items are moved BACK into current first (the app prunes them from the pool on swipe), then the progress files are cleared — restored items append to the pool, the original pre-swipe order is not recoverable.',
          returns: '{ ok, category, key, restored, cleared: { suggested, liked } } — restored = items returned to the pool',
        },
        deleteAll: {
          delete: 'DELETE /__agent/all',
          note: 'Wipes every pool of every category — the app returns to its first-visit how-to state (§2.5) on next load. Uploaded images are kept.',
          returns: '{ ok, keysRemoved }',
        },
      },
    },
    pool: 'swipe pool = current[key] minus deck[key] (MTG, exclusion list) / given[key] (Geschenke) / minus suggested[key].',
    workflow: [
      '1. GET /__agent (this manifest) — or read meta[name="swipe-agent"] from the served HTML.',
      '2. POST /<family>/suggestions with the category\'s keyField and a cards array (itemSchema).',
      '3. A brand-new key auto-registers itself (MTG: empty deck entry in the shared suggestions file; Geschenke: empty meta entry) and appears in the app picker; existing deck lists/meta are never touched.',
      '4. Reload the page (the next load picks the pool up); swipes write back to suggested/liked automatically and persist.',
      '5. Export any list as JSON or CSV: GET /__agent/export?category=…&key=…&list=…&format=… — the app\'s topbar export menu downloads the same lists for the user.',
      '6. Manage state: DELETE /__agent/key (one deck/person), /__agent/category (every key), /__agent/progress (swipe state only — everything becomes swipable again) or /__agent/all (everything; the app returns to its how-to state) — see management.',
    ],
    persistence: 'data/<family>/*.json on the server, atomic writes, shared by browser and agent.',
  });
}

/* ---------- Test helper: restore the seed snapshots ---------- */

/**
 * E2E tests mutate the data files (swipes persist liked/suggested lists).
 * This restores data/mtg + data/geschenke from the immutable data/seed/
 * snapshots so every test starts from a known state. The directories are
 * removed first, so files that exist at runtime but not in the seed are
 * really gone (a plain `cp` would only merge and leave stale files behind).
 */
async function handleTestReset(res) {
  await rm(MTG_DIR, { recursive: true, force: true });
  await rm(GESCHENKE_DIR, { recursive: true, force: true });
  // Uploaded agent images belong to a test run too — never let them pile up.
  await rm(ASSETS_DIR, { recursive: true, force: true });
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
      try {
        const body = await readFile(join(dist, "index.html"), "utf8");
        return html(res, body);
      } catch {
        res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
        return res.end("<h1>swipe-anything</h1><p>No build found — run <code>npm run build</code> first.</p>");
      }
    }

    if (req.method === "GET" && path === "/mtg/card") {
      return await handleCardProxy(url, res);
    }

    if (req.method === "POST" && path === "/__test/reset") {
      return await handleTestReset(res);
    }

    if (req.method === "GET" && path === "/__agent") {
      return handleAgentManifest(res);
    }

    if (req.method === "POST" && path === "/__agent/image") {
      return await handleAgentImage(req, res);
    }

    if (req.method === "GET" && path.startsWith("/__agent/image/")) {
      return await serveAgentImage(path.slice("/__agent/image/".length), res);
    }

    if (req.method === "GET" && path === "/__agent/export") {
      return await handleAgentExport(url, res);
    }

    if (
      req.method === "DELETE" &&
      (path === "/__agent/key" || path === "/__agent/category" || path === "/__agent/progress" || path === "/__agent/all")
    ) {
      return await handleAgentManagement(url, path, res);
    }

    // Data routes speak GET/POST only — PUT/DELETE etc. must not mutate
    // data through a method-agnostic handler (they used to fall into the
    // POST branch).
    if (/^\/(mtg|geschenke)\//.test(path) && req.method !== "GET" && req.method !== "POST") {
      return json(res, 405, { error: "method not allowed; data routes take GET or POST" });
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
      let decoded = path;
      try {
        decoded = decodeURIComponent(path);
      } catch {
        /* keep the raw path — it will simply 404 */
      }
      const safePath = normalize(decoded).replace(/^([/\\])+/, "");
      const filePath = resolve(dist, safePath);
      // Strict containment: the resolved path must be dist/ itself or below.
      if (filePath.startsWith(dist + sep)) {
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
    // A handler may fail AFTER writeHead already went out — a second
    // writeHead here would throw ERR_HTTP_HEADERS_SENT unhandled and kill
    // the whole process (this is how one bad export once took the server
    // down). Never double-send; close the response instead.
    if (!res.headersSent) {
      json(res, 500, { error: String(error && error.message || error) });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(`Swipe (MTG + Geschenke) running: http://localhost:${PORT}`);
  console.log(`Files: mtg/${Object.keys(FILES).filter((k) => k.startsWith("mtg-")).map((k) => k.replace("mtg-", "") + ".json").join(", ")} · geschenke/${Object.keys(FILES).filter((k) => k.startsWith("geschenke-")).map((k) => k.replace("geschenke-", "") + ".json").join(", ")}`);
});
