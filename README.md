# MTG Tinder 🃏

An interactive "Tinder" for card suggestions for your Commander decks. Cards are shown one at a time — like or reject them. Swiped cards land in the block-list (already suggested); when liked, they also land in the saved list. Both lists are persisted in files next to the app.

The app is **deck-independent** — it works with any deck you provide, keyed by **Archidekt link**. It also has a separate **Commander tinder** tab for suggesting new commanders.

## Start

```bash
node serve.mjs        # → http://localhost:4173
```

Then open in the browser: **http://localhost:4173**

> The app must be opened via the local server — so it can write the state to `dist/*.json`. Opening the HTML file directly (file://) shows an error message.

## Provide deck data

The app keeps per-deck data keyed by Archidekt link. All files live in `dist/` (gitignored):

| File | Content |
| --- | --- |
| `dist/suggestions.json` | Card suggestions — `{ version, current: { archLink: [cards] }, deck: { archLink: [cards] }, meta: { archLink: { name, commander, colors, colorIdentity } } }` |
| `dist/suggested.json` | Block-list (already suggested) — `{ version, suggested: { archLink: [cards] } }` |
| `dist/liked.json` | Saved favorites — `{ version, liked: { archLink: [cards] } }` |
| `dist/commander-suggestions.json` | Commander suggestions — `{ version, current: { archLink: [commanders] } }` |
| `dist/commander-suggested.json` | Suggested commanders — `{ version, suggested: { archLink: [commanders] } }` |
| `dist/commander-liked.json` | Liked commanders — `{ version, liked: { archLink: [commanders] } }` |

The deck list is derived from Archidekt — see `scripts/load-deck.mjs`. No `data/*.json` deck files are needed.

### Workflow

```bash
# 1. Load a deck from an Archidekt URL (writes deck + meta into dist/suggestions.json)
node scripts/load-deck.mjs "https://archidekt.com/decks/<id>/<name>"

# 2. Build the Scryfall snapshot (build-time pool data, for the LLM skill)
node scripts/build-pool.mjs

# 3. Fill the suggestions — an LLM agent writes the new suggestions into
#    dist/suggestions.json (see the mtg-tinder-suggestions skill). A convenience
#    script also exists: node scripts/start-collection.mjs

# 4. Build + start the app
node build.js
node serve.mjs
```

To manage a second deck: run step 1 with a different Archidekt URL, then step 3 (the LLM agent fills the file for that deck). All decks coexist in the same files.

## Build & test

```bash
node build.js         # Builds dist/mtg-tinder.html (single-file app)
node --test           # Unit tests for the core logic (28 tests)
node scripts/build-pool.mjs   # Scryfall snapshot (build time; data/pool-snapshot.json)
node scripts/start-collection.mjs   # Optional: fill the start-collection in dist/suggestions.json
node scripts/load-deck.mjs <archidekt-url>   # Load a deck's card list
```

## Architecture

```
mtg-tinder/
├── logic.js            # Pure core logic (UMD: Node + browser) — the only unit-tested seam
├── app.js              # UI logic (DOM, swipe, tabs, panels, rendering, copy)
├── template.html       # Single-file app template (CSS + HTML + Three.js background)
├── build.js            # Build step: builds dist/mtg-tinder.html
├── serve.mjs           # Local server: serves the app + persists the state
├── scripts/
│   ├── load-deck.mjs         # Archidekt URL → deck + meta in dist/suggestions.json
│   ├── build-pool.mjs        # Scryfall snapshot for the suggestion pool (build time)
│   └── start-collection.mjs  # Optional convenience: builds the start-collection (N cards)
├── test/               # node --test (unit tests)
├── .agents/skills/     # Skills: how an LLM fills the app
└── dist/               # Build output + runtime data (gitignored)
    ├── mtg-tinder.html          # The built single-file app
    ├── suggestions.json         # Card suggestions (current) + deck + meta
    ├── suggested.json           # Block-list (already suggested)
    ├── liked.json               # Saved favorites
    ├── commander-suggestions.json
    ├── commander-suggested.json
    └── commander-liked.json
```

## Data flow

1. **Deck** comes from the Archidekt URL (via `scripts/load-deck.mjs`): all cards of the deck (including "Removed" and "To Be Removed") are stored as `deck[archLink]`, plus a `meta[archLink]` (name, commander, colors, colorIdentity).
2. **Suggestions** come from `current[archLink]` in `dist/suggestions.json` (or `commander-suggestions.json`). An LLM agent fills the file — see the skill `.agents/skills/mtg-tinder-suggestions/SKILL.md`.
3. **Block-list**: `suggested[archLink]` in `dist/suggested.json` (already-made suggestions).
4. **Pool**: `current − deck − suggested`.
5. **Swipe** (Like/Nope): the card is removed from `current`, added to `suggested` — when liked, additionally to `liked`. All files are rewritten immediately via the server.
6. **Undo**: the card is transferred back into `current` and removed from `suggested` (and `liked`).
7. **Card data** (images, prices, EDHREC rank) is loaded lazily from Scryfall via the local server proxy (`/card`), with an in-memory cache, English cards. The next 2 card images are preloaded in advance.
8. **Copy**: at the end (or anytime via the panel), the button copies the liked cards as `1x <card name>` per line — directly paste-able into the Archidekt import text area.

## Development

- Changes to the core logic → `logic.js` (with tests in `test/`).
- Changes to the UI → `template.html` + `app.js`, then `node build.js`.
- Changes to the optional start-collection script → `node scripts/start-collection.mjs`.
- The LLM-fill skill (the planned way to fill the suggestions) → `.agents/skills/mtg-tinder-suggestions/SKILL.md`.
