/* Loads a deck's card list for an Archidekt URL and writes it into the deck
 * section of dist/mtg/suggestions.json (keyed by Archidekt link).
 *
 * The deck section is the block-list for suggestions: every card in the deck
 * (including the Removed and To Be Removed sections) must not be suggested.
 *
 * The deck section also stores small metadata (commander name + colors) so the
 * pool/collection scripts can derive the Scryfall color-identity query.
 *
 * Usage: node scripts/load-deck.mjs <archidekt-url>
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function normalizeArchLink(raw) {
  return String(raw || "").trim().replace(/\/+$/, "");
}

const archLink = normalizeArchLink(process.argv[2]);
if (!archLink) {
  console.error("Usage: node scripts/load-deck.mjs <archidekt-url>");
  process.exit(1);
}

const res = await fetch(archLink, { headers: { "User-Agent": "swipe-anything (local project)" } });
if (!res.ok) {
  console.error(`ERROR: Archidekt page returned ${res.status} for ${archLink}`);
  process.exit(1);
}
const html = await res.text();
const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
if (!match) {
  console.error("ERROR: no __NEXT_DATA__ found on the page — is this a valid Archidekt deck URL?");
  process.exit(1);
}

let data;
try {
  data = JSON.parse(match[1]);
} catch (error) {
  console.error("ERROR: __NEXT_DATA__ is not valid JSON: " + error.message);
  process.exit(1);
}

const deck = data && data.props && data.props.pageProps && data.props.pageProps.redux && data.props.pageProps.redux.deck;
if (!deck || !deck.cardMap) {
  console.error("ERROR: no redux deck data found on the page — is this a valid Archidekt deck URL?");
  process.exit(1);
}

// unique card names — the block-list (all cards incl. Removed / To Be Removed)
const seen = new Set();
const cards = [];
for (const card of Object.values(deck.cardMap)) {
  const name = String((card && card.name) || "").trim();
  if (name && !seen.has(name.toLowerCase())) {
    seen.add(name.toLowerCase());
    cards.push(name);
  }
}

// the commander — the card whose categories include "Commander"
const commander = Object.values(deck.cardMap).find(
  (card) => card && Array.isArray(card.categories) && card.categories.includes("Commander")
) || null;

const outPath = join(root, "dist", "mtg", "suggestions.json");
let file = { version: 1, current: {}, deck: {}, meta: {} };
try {
  file = JSON.parse(await readFile(outPath, "utf8"));
} catch {
  /* fresh file */
}
file.version = 1;
file.current = file.current || {};
file.deck = file.deck || {};
file.meta = file.meta || {};

file.deck[archLink] = cards;
file.meta[archLink] = {
  name: deck.name || null,
  commander: commander ? commander.name : null,
  colors: commander && Array.isArray(commander.colors) ? commander.colors : [],
  colorIdentity: commander && Array.isArray(commander.colorIdentity) ? commander.colorIdentity : [],
};

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, JSON.stringify(file, null, 2));

console.log(`Deck "${file.meta[archLink].name || "?"}" (${archLink})`);
if (commander) {
  console.log(`Commander: ${commander.name}`);
  console.log(`  colors:        ${(file.meta[archLink].colors || []).join(", ") || "—"}`);
  console.log(`  colorIdentity: ${(file.meta[archLink].colorIdentity || []).join(", ") || "—"}`);
} else {
  console.log("Commander: NOT FOUND (no card with the 'Commander' category)");
}
console.log(`Deck cards written: ${cards.length} (incl. Removed / To Be Removed)`);
console.log(`-> ${outPath}`);
