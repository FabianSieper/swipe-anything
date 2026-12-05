/* Builds the start-collection: N deck-fitting suggestions for a deck.
 * Fetches candidates from Scryfall (color identity from the deck's commander),
 * scores them by the deck's themes and writes them into the current-suggestions
 * section of data/mtg/suggestions.json (keyed by Archidekt link).
 *
 * Usage: node scripts/start-collection.mjs [--arch-link <url>] [--count 100]
 *        (default: all decks present in data/mtg/suggestions.json)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_URL = "https://api.scryfall.com/cards/search";
const HEADERS = { "User-Agent": "swipe-anything-build (local project)" };

const COLOR_LETTER = { White: "W", Blue: "U", Black: "B", Red: "R", Green: "G" };
function identityQuery(colorIdentity) {
  const letters = (colorIdentity || []).map((c) => COLOR_LETTER[c]).filter(Boolean);
  if (!letters.length) return "id<=wubgr";
  const uniq = [...new Set(letters.map((l) => l.toLowerCase()))].sort();
  return "id<=" + uniq.join("");
}

function uniqueNames(cards) {
  const seen = new Set();
  for (const card of cards) {
    const name = String(card.name || "").trim();
    if (name) seen.add(name);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, "en"));
}

function parseArgs(argv) {
  const out = { count: 100 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--arch-link" && argv[i + 1]) { out.archLink = argv[i + 1]; i++; }
    else if (argv[i] === "--count" && argv[i + 1]) { out.count = Number(argv[i + 1]) || 100; i++; }
    else if (argv[i] === "--color-identity" && argv[i + 1]) { out.colorIdentity = argv[i + 1]; i++; }
  }
  return out;
}

function score(card) {
  const text = (card.oracle_text || "").toLowerCase();
  const type = (card.type_line || "").toLowerCase();
  let s = 0;
  if (text.includes("graveyard")) s += 3;
  if (text.includes("draw")) s += 3;
  if (text.includes("mill")) s += 2.5;
  if (/add\s*\{?[a-z0-9]/i.test(text) || text.includes("add ")) s += 2;
  if (text.includes("copy")) s += 2;
  if (/return.*graveyard|revive|back to the battlefield/.test(text)) s += 2.5;
  if (text.includes("protection") || text.includes("indestructible") || text.includes("ward")) s += 1.5;
  if (/destroy|exile|counter|remove/.test(text)) s += 1.5;
  if (text.includes("haste")) s += 1.5;
  if (text.includes("tokens") || text.includes("token")) s += 1;
  if (type.includes("creature")) s += 1;
  if (type.includes("legendary")) s += 0.5;
  return s;
}

async function fetchAllCandidates(query) {
  const cards = [];
  let url = `${PAGE_URL}?q=${encodeURIComponent(query)}&unique=cards&order=name`;
  while (url) {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`Scryfall ${res.status} (${url})`);
    const data = await res.json();
    for (const card of data.data || []) cards.push(card);
    url = data.has_more ? data.next_page : null;
  }
  return cards;
}

function readJson(path, hint) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error("ERROR: " + path + " not found or invalid.");
    console.error(hint);
    process.exit(1);
  }
}

const args = parseArgs(process.argv.slice(2));

const suggestionsPath = join(root, "data", "mtg", "suggestions.json");
const suggestions = readJson(suggestionsPath,
  "Please provide the deck in data/mtg/suggestions.json (see README §Data files) — run scripts/load-deck.mjs first.");

const decks = suggestions.deck || {};
const metas = suggestions.meta || {};
let archLinks = Object.keys(decks).sort();
if (args.archLink) {
  const normalized = args.archLink.trim().replace(/\/+$/, "");
  archLinks = archLinks.filter((link) => link === normalized);
  if (!archLinks.length) {
    console.error(`ERROR: no deck with arch link "${normalized}" in ${suggestionsPath}`);
    process.exit(1);
  }
}
if (!archLinks.length) {
  console.error("ERROR: no decks in data/mtg/suggestions.json — run scripts/load-deck.mjs <archidekt-url> first.");
  process.exit(1);
}

const suggestedFile = readJson(join(root, "data", "mtg", "suggested.json"),
  "Please provide data/mtg/suggested.json (see README §Data files).");

const current = suggestions.current || {};

for (const archLink of archLinks) {
  const deckNames = uniqueNames((decks[archLink] || []).map((name) => ({ name })));
  const suggestedNames = uniqueNames(((suggestedFile.suggested || {})[archLink] || []).map((name) => ({ name })));
  const identity = args.colorIdentity || identityQuery((metas[archLink] || {}).colorIdentity);
  const query = `${identity} f:commander edhrecrank<=300 -t:basic`;
  console.log(`Deck ${archLink}:`);
  console.log(`  color identity: ${identity} (query: "${query}")`);
  console.log(`  deck: ${deckNames.length} cards, already-suggested: ${suggestedNames.length} cards`);

  const candidates = await fetchAllCandidates(query);
  console.log(`  candidates from Scryfall: ${candidates.length}`);

  const blocked = new Set([...deckNames, ...suggestedNames].map((n) => n.toLowerCase()));
  const filtered = candidates.filter((c) => !blocked.has(String(c.name).trim().toLowerCase()));
  console.log(`  after deck/suggestion filter: ${filtered.length}`);

  const scored = filtered.map((c) => ({ ...c, score: score(c) }));
  scored.sort((a, b) => (b.score - a.score) || ((a.edhrec_rank || 999) - (b.edhrec_rank || 999)) || a.name.localeCompare(b.name));

  const top = scored.slice(0, args.count);
  console.log(`  top ${top.length} by score:`);
  for (const c of top.slice(0, 12)) console.log(`  ${c.score.toFixed(1).padStart(5)}  #${c.edhrec_rank}  ${c.name}`);

  current[archLink] = top.map((c) => c.name);
}

const out = { ...suggestions, version: 1, current };
writeFileSync(suggestionsPath, JSON.stringify(out, null, 2));
for (const archLink of archLinks) {
  console.log(`${archLink}: current suggestions written: ${current[archLink].length}`);
}
