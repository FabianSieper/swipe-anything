/* Build-time pool generator.
 * Fetches candidate cards from the Scryfall API (color identity from the deck's
 * commander) and writes a compact snapshot (data/pool-snapshot.json), keyed by
 * Archidekt link. The snapshot is used by the LLM/skill to fill the
 * suggestion file — the app itself does not read it.
 *
 * Usage: node scripts/build-pool.mjs [--arch-link <url>]
 *        (default: all decks present in data/mtg/suggestions.json)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_URL = "https://api.scryfall.com/cards/search";
const HEADERS = { "User-Agent": "swipe-anything-build (local project; contact: local)" };

function uniqueNames(cards) {
  const seen = new Set();
  for (const card of cards) {
    const name = String(card.name || "").trim();
    if (name) seen.add(name);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, "en"));
}

/* Maps a deck's color identity (["White","Black","Green"]) to a Scryfall
 * identity query (id<=bgw). Falls back to a permissive identity. */
const COLOR_LETTER = { White: "W", Blue: "U", Black: "B", Red: "R", Green: "G" };
function identityQuery(colorIdentity) {
  const letters = (colorIdentity || []).map((c) => COLOR_LETTER[c]).filter(Boolean);
  if (!letters.length) return "id<=wubgr";
  const uniq = [...new Set(letters.map((l) => l.toLowerCase()))].sort();
  return "id<=" + uniq.join("");
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--arch-link" && argv[i + 1]) { out.archLink = argv[i + 1]; i++; }
    else if (argv[i] === "--color-identity" && argv[i + 1]) { out.colorIdentity = argv[i + 1]; i++; }
  }
  return out;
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

async function fetchAllCandidates(query) {
  const candidates = [];
  let url = `${PAGE_URL}?q=${encodeURIComponent(query)}&unique=cards&order=name`;
  while (url) {
    const response = await fetch(url, { headers: HEADERS });
    if (!response.ok) throw new Error(`Scryfall request failed: ${response.status} ${response.statusText} (${url})`);
    const data = await response.json();
    for (const card of data.data || []) {
      candidates.push({
        name: card.name,
        manaCost: card.mana_cost || "",
        typeLine: card.type_line || "",
        oracleText: card.oracle_text || "",
        edhrecRank: typeof card.edhrec_rank === "number" ? card.edhrec_rank : null,
        image: (card.image_uris && (card.image_uris.art_crop || card.image_uris.normal || card.image_uris.large)) || null,
      });
    }
    url = data.has_more ? data.next_page : null;
  }
  return candidates;
}

const snapshot = { version: 1, source: null, generatedAt: new Date().toISOString(), decks: {} };

for (const archLink of archLinks) {
  const deckNames = uniqueNames((decks[archLink] || []).map((name) => ({ name })));
  const suggestedNames = uniqueNames(((suggestedFile.suggested || {})[archLink] || []).map((name) => ({ name })));
  const identity = args.colorIdentity || identityQuery((metas[archLink] || {}).colorIdentity);
  const query = `${identity} f:commander edhrecrank<=300 -t:basic`;
  console.log(`Deck ${archLink}:`);
  console.log(`  color identity: ${identity} (query: "${query}")`);
  console.log(`  deck: ${deckNames.length} cards, suggested: ${suggestedNames.length} cards`);

  const candidates = await fetchAllCandidates(query);
  console.log(`  candidates from Scryfall: ${candidates.length}`);

  const blocked = new Set([...deckNames, ...suggestedNames].map((n) => n.toLowerCase()));
  const filtered = candidates.filter((c) => !blocked.has(String(c.name).toLowerCase()));
  console.log(`  after deck/suggestion filter: ${filtered.length}`);

  snapshot.decks[archLink] = {
    deck: deckNames,
    suggested: suggestedNames,
    candidates: filtered,
  };
}

snapshot.source = "Scryfall API (deck color identity; f:commander edhrecrank<=300 -t:basic)";

const outPath = join(root, "data", "pool-snapshot.json");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
console.log(`Snapshot written: ${outPath}`);
console.log(`Decks: ${Object.keys(snapshot.decks).length}, candidates: ${Object.values(snapshot.decks).reduce((sum, d) => sum + d.candidates.length, 0)}`);
