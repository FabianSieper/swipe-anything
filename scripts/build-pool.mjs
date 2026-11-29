/* Build-time pool generator.
 * Fetches candidate cards from the Scryfall API and writes a compact snapshot
 * (data/pool-snapshot.json) for the app to embed.
 *
 * Usage: node scripts/build-pool.mjs
 * Requires network access to api.scryfall.com.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const QUERY = "id<=bgw f:commander edhrecrank<=300 -t:basic";
const PAGE_URL = "https://api.scryfall.com/cards/search";

function uniqueNames(cards) {
  const seen = new Set();
  for (const card of cards) {
    const name = String(card.name || "").trim();
    if (name) seen.add(name);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, "en"));
}

async function fetchAllCandidates() {
  const candidates = [];
  let url = `${PAGE_URL}?q=${encodeURIComponent(QUERY)}&unique=cards&order=name`;
  while (url) {
    const response = await fetch(url, { headers: { "User-Agent": "mtg-tinder-build (local project; contact: local)" } });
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

function requireJson(path, hint) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error("FEHLER: " + path + " nicht gefunden oder ungültig.");
    console.error(hint);
    process.exit(1);
  }
}

const deck = requireJson(join(root, "data", "deck-list.json"),
  "Bitte data/deck-list.json bereitstellen (siehe README: Deck-Daten bereitstellen).");
const suggested = requireJson(join(root, "data", "suggested-list.json"),
  "Bitte data/suggested-list.json bereitstellen (siehe README: Deck-Daten bereitstellen).");

const deckNames = uniqueNames(deck.cards || []);
const suggestedNames = uniqueNames(suggested.cards || []);

console.log(`Deck: ${deckNames.length} unique cards (${deck.cards.length} blocks)`);
console.log(`Suggested: ${suggestedNames.length} unique cards`);

const candidates = await fetchAllCandidates();
console.log(`Candidates from Scryfall: ${candidates.length}`);

const snapshot = {
  version: 1,
  source: `Scryfall API (${QUERY})`,
  generatedAt: new Date().toISOString(),
  deckNames,
  suggestedNames,
  candidates,
};

const outPath = join(root, "data", "pool-snapshot.json");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
console.log(`Snapshot written: ${outPath} (${candidates.length} candidates)`);
