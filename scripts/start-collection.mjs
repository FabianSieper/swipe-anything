/* Baut die Start-Collection: 100 deck-passende Vorschläge für das Nethroi-Deck.
 * Holt Kandidaten von Scryfall, bewertet sie nach Deck-Themen (Graveyard, Draw,
 * Mill, Ramp, Copy, Revive, Protection, Removal, Haste) und schreibt
 * dist/suggestions.json.
 *
 * Usage: node scripts/start-collection.mjs
 */
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const QUERY = "id<=bgw f:commander edhrecrank<=300 -t:basic";
const HEADERS = { "User-Agent": "mtg-tinder-build (local project)" };

async function fetchAll() {
  const cards = [];
  let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(QUERY)}&unique=cards&order=name`;
  while (url) {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`Scryfall ${res.status}`);
    const data = await res.json();
    for (const card of data.data || []) cards.push(card);
    url = data.has_more ? data.next_page : null;
  }
  return cards;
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

const candidates = await fetchAll();
async function requireJson(path, hint) {
  const fs = await import("node:fs");
  try {
    return JSON.parse(await fs.promises.readFile(path, "utf8"));
  } catch (error) {
    console.error("FEHLER: " + path + " nicht gefunden oder ungültig.");
    console.error(hint);
    process.exit(1);
  }
}

const deck = await requireJson(join(root, "data", "deck-list.json"),
  "Bitte data/deck-list.json bereitstellen (siehe README: Deck-Daten bereitstellen).");
const suggested = await requireJson(join(root, "data", "suggested-list.json"),
  "Bitte data/suggested-list.json bereitstellen (siehe README: Deck-Daten bereitstellen).");
const deckNames = new Set(deck.cards.map(c => c.name.trim().toLowerCase()));
const suggestedNames = new Set(suggested.cards.map(c => c.name.trim().toLowerCase()));

const filtered = candidates.filter(c => !deckNames.has(c.name.trim().toLowerCase()) && !suggestedNames.has(c.name.trim().toLowerCase()));
console.log(`Kandidaten: ${candidates.length} → nach Deck/Vorschlags-Filter: ${filtered.length}`);

const scored = filtered.map(c => ({ ...c, score: score(c) }));
scored.sort((a, b) => (b.score - a.score) || ((a.edhrec_rank || 999) - (b.edhrec_rank || 999)) || a.name.localeCompare(b.name));

const top = scored.slice(0, 100);
console.log(`Top-100 nach Score:`);
for (const c of top.slice(0, 12)) console.log(`  ${c.score.toFixed(1).padStart(5)}  #${c.edhrec_rank}  ${c.name}`);

const out = {
  version: 1,
  source: "LLM-packed suggestions (Start-Collection — generiert aus dem Scryfall-Pool)",
  generatedAt: new Date().toISOString(),
  cards: top.map(c => c.name),
};
writeFileSync(join(root, "dist", "suggestions.json"), JSON.stringify(out, null, 2));
console.log(`dist/suggestions.json geschrieben: ${out.cards.length} Karten`);
