/* Creates (or updates) a person in data/geschenke/suggestions.json — the metadata the app
 * and the LLM skill use to craft gift ideas. Analogous to swipe-anything's
 * load-deck.mjs (which writes deck + meta directly into the file).
 *
 * Usage:
 *   node scripts/add-person.mjs --name "Oma Erika" --occasion "Geburtstag" --age 63 --budget 60 --interests "Garten, Lesen" --notes "…" --given "Blumenstrauß, Wolldecke"
 *
 * The person key is a slug derived from the name ("Oma Erika" → "oma-erika").
 * Re-running with the same name updates the metadata and the given list —
 * the current suggestions and the suggested/liked files are left untouched.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function slugify(name) {
  const s = String(name || "").trim().toLowerCase();
  if (!s) return null;
  const slug = s
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || null;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--name" && next) { out.name = next; i++; }
    else if (arg === "--occasion" && next) { out.occasion = next; i++; }
    else if (arg === "--age" && next) { out.age = Number(next); i++; }
    else if (arg === "--budget" && next) { out.budget = String(next).trim(); i++; }
    else if (arg === "--interests" && next) {
      out.interests = String(next).split(",").map((s) => s.trim()).filter(Boolean);
      i++;
    }
    else if (arg === "--notes" && next) { out.notes = String(next).trim(); i++; }
    else if (arg === "--given" && next) {
      out.given = String(next).split(",").map((s) => s.trim()).filter(Boolean);
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const key = slugify(args.name);
if (!key) {
  console.error('Usage: node scripts/add-person.mjs --name "<person name>" [--occasion "…"] [--age 63] [--budget 60] [--interests "…, …"] [--notes "…"] [--given "…, …"]');
  process.exit(1);
}

const outPath = join(root, "data", "geschenke", "suggestions.json");
let file = { version: 1, current: {}, given: {}, meta: {} };
try {
  file = JSON.parse(await readFile(outPath, "utf8"));
} catch {
  /* fresh file */
}
file.version = 1;
file.current = file.current || {};
file.given = file.given || {};
file.meta = file.meta || {};

// keep the existing metadata/given when the person already exists — the caller
// (or the LLM skill) may update only some fields. Actually the script is meant
// to be re-runnable, so we replace the given list only when --given is given.
const existing = file.meta[key] || {};
const meta = {
  name: args.name,
  occasion: args.occasion !== undefined ? args.occasion : (existing.occasion || undefined),
  age: Number.isFinite(args.age) ? args.age : (existing.age || undefined),
  interests: args.interests !== undefined ? args.interests : (existing.interests || []),
  budget: args.budget !== undefined ? args.budget : (existing.budget || undefined),
  notes: args.notes !== undefined ? args.notes : (existing.notes || undefined),
};
// drop undefined fields so the file stays clean
for (const k of Object.keys(meta)) {
  if (meta[k] === undefined) delete meta[k];
  if (Array.isArray(meta[k]) && meta[k].length === 0) delete meta[k];
}
file.meta[key] = meta;

if (args.given !== undefined) {
  file.given[key] = args.given.map((name) => ({ name }));
}

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, JSON.stringify(file, null, 2));

console.log(`Person "${meta.name}" (key: ${key})`);
if (meta.occasion) console.log(`  occasion:  ${meta.occasion}`);
if (meta.age) console.log(`  age:       ${meta.age}`);
if (meta.budget) console.log(`  budget:    ${meta.budget} €`);
if (meta.interests && meta.interests.length) console.log(`  interests: ${meta.interests.join(", ")}`);
if (meta.notes) console.log(`  notes:     ${meta.notes}`);
console.log(`  given:     ${(file.given[key] || []).length} gift(s) (excluded from suggestions)`);
console.log(`-> ${outPath}`);
