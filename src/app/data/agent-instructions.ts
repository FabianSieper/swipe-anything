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

This is a local swipe app: generic suggestion lists — anything you can
name (gifts, cards, recipes, games, places...). It runs entirely in the
user's browser — every pool and every swipe decision lives in the
browser's database (IndexedDB). **There is no server to talk to and
nothing to reload**: you fill the app by handing the user one JSON
payload, and the user pastes it into the app — when the app is still
empty the start card has a field to paste into directly; once a group
exists, the paste button in the top bar opens the dialog.

This file is the single source of truth for that payload — contract 4.
If the app rejects a payload because of the contract version, you are
following a stale guide: re-fetch this file and start over from it.

## Workflow

1. The user names a topic ("gifts for my aunt Erika", "movie nights").
2. You produce ONE payload (schema below) and show it to the user.
3. The user pastes it into the app — the import lands live, no reload.
4. Repeat with a fresh payload whenever the user wants more items.

## The payload (contract 4)

\`\`\`json
{
  "contract": 4,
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
| \`contract\`     | yes        | always \`4\`                                 |
| \`key\`          | yes        | the group's stable id (see "Keys")         |
| \`items\`        | yes        | array — an empty array is a legal no-op    |
| \`groupContext\` | no         | one-line group description (see below)     |

\`family\`, \`feature\`, \`deck\`, \`given\` and \`meta\` are **forbidden**: a
payload carrying any of them is rejected outright (they are relics of
older contracts and human-protected data the agent must not touch).

Limits: the whole paste stays under ~1 MB and carries up to 500 items.
A paste over ~1 MB is rejected outright; items beyond the 500-item cap
are skipped, not fatal. The app's extractor tolerates markdown fences
and prose around the JSON, but clean JSON is best.

### Keys

\`key\` is the stable identity of the group you are filling: a person
slug (\`oma-erika\`), a topic (\`movie-nights\`), a URL — whatever fits.
Keys are trimmed and trailing slashes are stripped. Filling an existing
key appends to that group — and an import that lands nothing never
creates a key: \`items: []\`, or a payload whose items all drop out,
registers nothing on a new key.

### Items

Items are **objects** — one generic shape for every topic:

| Field         | Required | Rules                                        |
| ------------- | -------- | -------------------------------------------- |
| \`name\`        | yes      | display text; the item's identity fallback   |
| \`id\`          | no       | dedup key; when set, it is the identity      |
| \`description\` | no       | free text shown on the card                  |
| \`image\`       | no       | \`http(s)\` URL, ≤ 2 KB — see image caveats    |
| \`tags\`        | no       | up to 5 short strings                        |
| \`price\`       | no       | free-form string, e.g. \`"25 EUR"\`            |

\`name\` is required: an item without one has nothing to display. The
field whitelist above is exhaustive — unknown fields are stripped.

\`\`\`json
{
  "contract": 4,
  "key": "oma-erika",
  "items": [
    { "name": "Wolldecke", "description": "Handgemacht, warm" },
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
  reports how many were added and how many skipped. Dedup runs on the
  item's \`id\` when set, its \`name\` otherwise — both compared
  trim-and-lowercase, so casing never creates a second copy. Items with
  distinct ids stay distinct even when they share a name.
- **No deletes.** An import cannot remove anything; deletions belong to
  the user's own UI inside the app.

## Reading the state back — the brief

You cannot see the app's data. Whenever the current state matters, ask
the user for the **brief** before promising suggestions: the brief
button in the top bar (next to the paste button) copies a
self-contained JSON document to the clipboard, and the user hands it
to you in chat.

The brief carries \`contract: 4\`, the group's \`key\` and \`groupContext\`
(\`null\` when unset), plus:

- \`unswiped\`, \`swiped\`, \`liked\`, \`disliked\` — the four swipe lists of
  the active group, in contract-4 item shape.
- \`instructions\` — this guide, byte for byte.

You track exclusions yourself from these lists: exclude everything the
brief lists. Re-sending an \`unswiped\` item is pointless (the app dedups
it), and re-sending a \`swiped\` item does NOT revive it — the app keeps
swiped items out of the pool and the import result names them. \`liked\`
and \`disliked\` tell you what the user enjoys and what to avoid — steer
new suggestions accordingly. When the state does not matter (a plain
first fill), you can skip the brief.

## Images — caveats

- Only \`http(s)\` URLs survive; anything else drops the image field
  (never the whole item).
- The app runs on \`https\`: an \`http:\` image is blocked by the browser
  and shows a placeholder medallion instead. Prefer \`https:\`.
- Third-party image hosts can track the user (their IP reaches the host
  when an item renders). Only use image URLs the user would accept for
  tracking; when in doubt, omit \`image\`.

## Error handling

Fatal — the whole paste is rejected and nothing changes: a paste over
~1 MB, unreadable JSON, unknown contract version, missing or empty
\`key\`, missing \`items\` array, a forbidden field. Per item — the item is
dropped and the rest imports: a malformed item (e.g. no \`name\`), a
duplicate within the payload, an item beyond the 500-item cap. If the
app reports it is busy, wait a moment and paste again; a storage
failure means the import rolled back — tell the user and retry.

## Version history

Contract 1 described the old HTTP era (the agent POSTed to a local
server); contract 2 was an abandoned browser-automation sketch;
contract 3 was the family-shaped paste-in (MTG/geschenke); **contract 4
(current) is the generic paste-in** — one item model for every topic,
exactly what this file describes. On a version mismatch: re-fetch this
file and follow it.`;
