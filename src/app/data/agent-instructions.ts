/**
 * GENERATED FILE — do not edit by hand.
 *
 * Source: agent.md at the repo root (the same file served as /agent.md).
 * Regenerate: node tools/gen-agent-instructions.mjs (runs before ng build).
 *
 * The full agent guide, embedded for the Agenten-Brief (R2b): the brief
 * carries the current swipe state plus these instructions, so an agent
 * that receives the brief needs neither this file nor the app.
 */
export const AGENT_INSTRUCTIONS = `# swipe-anything — agent guide

This is a local swipe app: Magic: The Gathering card suggestions, MTG
commanders and gift ideas. It runs entirely in the user's browser —
every pool and every swipe decision lives in the browser's database
(IndexedDB). **There is no server to talk to and nothing to reload**:
you fill the app by handing the user one JSON payload, and the user
pastes it into the app — when the app is still empty the start card
has a field to paste into directly; once a group exists, the paste
button in the top bar opens the dialog.

This file is the single source of truth for that payload — contract 3.
If the app rejects a payload because of the contract version, you are
following a stale guide: re-fetch this file and start over from it.

## Workflow

1. The user names a topic ("gifts for my aunt Erika", "my Modern
   deck").
2. You read this file and pick the family below.
3. You produce ONE payload (schema below) and show it to the user.
4. The user pastes it into the app — the import lands live, no reload.
5. Repeat with a fresh payload whenever the user wants more items.

## The payload (contract 3)

\`\`\`json
{
  "contract": 3,
  "family": "geschenke",
  "key": "oma-erika",
  "groupContext": "Oma Erika, birthday, likes puzzles and wool",
  "items": [
    { "id": "puzzle-landschaft", "name": "Landschaft Puzzle",
      "description": "1000 Teile", "tags": ["puzzle"], "price": "25 EUR" }
  ]
}
\`\`\`

Top-level fields:

| Field          | Required   | Meaning                                    |
| -------------- | ---------- | ------------------------------------------ |
| \`contract\`     | yes        | always \`3\`                                 |
| \`family\`       | yes        | \`"mtg"\` or \`"geschenke"\`                   |
| \`feature\`      | MTG only   | \`"cards"\` or \`"commanders"\`                |
| \`key\`          | yes        | the group's stable id (see "Keys")         |
| \`items\`        | yes        | array — an empty array is a legal no-op    |
| \`groupContext\` | no         | one-line group description (see below)     |

\`deck\`, \`given\` and \`meta\` are **forbidden**: a payload carrying them
is rejected outright (they are human-protected data the agent must not
touch).

Limits: the whole paste stays under ~1 MB and carries up to 500 items.
A paste over ~1 MB is rejected outright; items beyond the 500-item cap
are skipped, not fatal. The app's extractor tolerates markdown fences
and prose around the JSON, but clean JSON is best.

### Keys

\`key\` is the stable identity of the group you are filling: an Archidekt
deck URL for MTG decks, a person slug for gifts (\`oma-erika\`). Keys are
trimmed and trailing slashes are stripped. Filling an existing key
appends to that group — and an import that lands nothing never creates
a key: \`items: []\`, or a payload whose items all drop out, registers
nothing on a new key.

### MTG (\`family: "mtg"\`)

- \`feature\` is required: \`"cards"\` or \`"commanders"\`. One deck has two
  pools — send one payload per feature.
- \`key\`: a stable deck id; an Archidekt deck URL is the convention.
- Items are **plain strings** (card names). The app fetches no card art
  or prices itself (R7: the Scryfall lookup is gone) — never send them.

\`\`\`json
{
  "contract": 3,
  "family": "mtg",
  "feature": "cards",
  "key": "https://archidekt.com/decks/1234567",
  "items": ["Sol Ring", "Counterspell", "Lightning Bolt"]
}
\`\`\`

### Geschenke (\`family: "geschenke"\`)

- \`key\`: a person slug, e.g. \`oma-erika\`.
- \`groupContext\` (optional): a one-line description of the person or
  occasion. Omit it to keep the group's existing description — a
  missing or empty \`groupContext\` never overwrites.
- Items are **objects**:

| Field         | Required      | Rules                                        |
| ------------- | ------------- | -------------------------------------------- |
| \`id\`          | id or name    | dedup key; may equal the name                |
| \`name\`        | id or name    | display text; falls back to \`id\`             |
| \`description\` | no            | free text shown on the card                  |
| \`image\`       | no            | \`http(s)\` URL, ≤ 2 KB — see image caveats    |
| \`tags\`        | no            | up to 5 short strings                        |
| \`price\`       | no            | free-form string, e.g. \`"25 EUR"\`            |

There is no \`icon\` field, and unknown fields are stripped.

\`\`\`json
{
  "contract": 3,
  "family": "geschenke",
  "key": "oma-erika",
  "items": [
    { "id": "wolldecke", "name": "Wolldecke", "description": "Handgemacht, warm" },
    { "id": "gruener-tee", "name": "Grüner Tee", "tags": ["tee", "losser Blatttee"] }
  ]
}
\`\`\`

## Merge semantics — read before promising anything

- **Append-only.** Your items are appended to the group's not-yet-swiped
  list. Items the user already swiped are never touched, removed or
  reordered.
- **Dedup.** Within one payload the first copy of a dedup key wins;
  items whose key already exists in the list are skipped — the app
  reports how many were added and how many skipped. Gifts dedup by \`id\`
  (falling back to the name), MTG cards by name — both compared
  trim-and-lowercase, so casing never creates a second copy.
- **No deletes.** An import cannot remove anything; deletions belong to
  the user's own UI inside the app.

## Reading the state back — the brief

You cannot see the app's data. Whenever the current state matters, ask
the user for the **brief** before promising suggestions: the brief
button in the top bar (next to the paste button) copies a
self-contained JSON document to the clipboard, and the user hands it
to you in chat.

The brief carries \`contract: 3\` and the same self-identifying fields as
your payloads (\`family\`, \`feature\`, \`key\`), plus:

- \`groupContext\` — the group's stored one-line note, \`null\` when unset.
- \`unswiped\`, \`swiped\`, \`liked\`, \`disliked\` — the four swipe lists of
  the active group, in contract-3 item shape (MTG: plain strings).
- \`deck\` (MTG) / \`given\` (geschenke) — the app's dedup basis. It is
  empty in a fresh browser: the app never receives the deck or the
  already-given gifts (payloads carrying them are forbidden —
  human-protected data). Fetch the deck yourself (the Archidekt URL
  is the key), ask the user what was already given, and exclude both
  from your suggestions yourself.
- \`instructions\` — this guide, byte for byte.

Exclude everything the brief lists: re-sending an \`unswiped\` item is
pointless (the app dedups it), and re-sending a \`swiped\` item revives
a card the user already decided. When the state does not matter (a
plain first fill), you can skip the brief.

## Images — caveats

- Only \`http(s)\` URLs survive; anything else drops the image field
  (never the whole item).
- The app runs on \`https\`: an \`http:\` image is blocked by the browser
  and shows a placeholder medallion instead. Prefer \`https:\`.
- Third-party image hosts can track the user (their IP reaches the host
  when a card renders). Only use image URLs the user would accept for
  tracking; when in doubt, omit \`image\`.

## Error handling

Fatal — the whole paste is rejected and nothing changes: a paste over
~1 MB, unreadable JSON, unknown contract version, unknown family,
missing or empty \`key\`, missing \`items\` array, a forbidden field, a
missing MTG \`feature\`. Per item — the item is dropped and the rest
imports: a malformed item, a duplicate within the payload, an item
beyond the 500-item cap. If the app reports it is busy, wait a moment
and paste again; a storage failure means the import rolled back — tell
the user and retry.

## Version history

Contract 1 described the old HTTP era (the agent POSTed to a local
server); contract 2 was an abandoned browser-automation sketch;
**contract 3 (current) is paste-in** — exactly what this file
describes. On a version mismatch: re-fetch this file and follow it.
`;
