# swipe-anything 🃏 — MTG + Geschenke

An interactive "Tinder" for **card suggestions** and **gift ideas**, in one app. Cards/gifts are shown one at a time — like or reject them. Swiped items land in the block-list (already suggested); when liked, they also land in the saved list. Both lists are persisted in files next to the app.

The app has **two modes**, switchable in the topbar (remembered in the browser):

- **🃏 MTG** — card suggestions for your Commander decks (keyed by Archidekt link), plus a separate **Commander** tab for suggesting new commanders.
- **🎁 Geschenke** — gift ideas for a person (keyed by person slug), German UI, with a disjoint liked/suggested model.

The mode is pluggable: `logic.js` carries a `MODES` registry (one entry per mode: normalization, swipe bookkeeping, copy format) and `app.js` an `ADAPTERS` table (endpoints, picker labels, saves). Adding a future mode means adding one registry entry, one adapter, one template/CSS theme and one data directory — the swipe mechanics, drag/zoom/tilt, panels, picker and background are shared.

## Start

```bash
node serve.mjs        # → http://localhost:4173
```

Then open in the browser: **http://localhost:4173**

> The app must be opened via the local server — so it can write the state to `dist/<mode>/*.json`. Opening the HTML file directly (file://) shows an error message.

## Data files

All files live in `dist/<mode>/` (gitignored).

### MTG (keyed by Archidekt link)

| File | Content |
| --- | --- |
| `dist/mtg/suggestions.json` | Card suggestions — `{ version, current: { archLink: [cards] }, deck: { archLink: [cards] }, meta: { archLink: { name, commander, colors, colorIdentity } } }` |
| `dist/mtg/suggested.json` | Block-list (already suggested) — `{ version, suggested: { archLink: [cards] } }` |
| `dist/mtg/liked.json` | Saved favorites — `{ version, liked: { archLink: [cards] } }` |
| `dist/mtg/commander-suggestions.json` | Commander suggestions — `{ version, current: { archLink: [commanders] } }` |
| `dist/mtg/commander-suggested.json` | Suggested commanders — `{ version, suggested: { archLink: [commanders] } }` |
| `dist/mtg/commander-liked.json` | Liked commanders — `{ version, liked: { archLink: [commanders] } }` |

### Geschenke (keyed by person slug)

| File | Content |
| --- | --- |
| `dist/geschenke/suggestions.json` | Gift suggestions — `{ version, current: { personKey: [gifts] }, given: { personKey: [gifts] }, meta: { personKey: { name, occasion?, age?, interests?, budget?, notes? } } }` |
| `dist/geschenke/suggested.json` | Block-list (already suggested, disjoint from liked) — `{ version, suggested: { personKey: [gifts] } }` |
| `dist/geschenke/liked.json` | Saved favorites — `{ version, liked: { personKey: [gifts] } }` |

A gift is `{ name, description? }` — plain strings are tolerated by the app, but always write objects.

## MTG workflow

```bash
# 1. Load a deck from an Archidekt URL (writes deck + meta into dist/mtg/suggestions.json)
node scripts/load-deck.mjs "https://archidekt.com/decks/<id>/<name>"

# 2. Build the Scryfall snapshot (build-time pool data, for the LLM skill)
node scripts/build-pool.mjs

# 3. Fill the suggestions — an LLM agent writes the new suggestions into
#    dist/mtg/suggestions.json (see the mtg-tinder-suggestions skill). A convenience
#    script also exists: node scripts/start-collection.mjs

# 4. Build + start the app
node build.js
node serve.mjs
```

To manage a second deck: run step 1 with a different Archidekt URL, then step 3 (the LLM agent fills the file for that deck). All decks coexist in the same files.

## Geschenke workflow

```bash
# 1. Create a person (writes meta + given into dist/geschenke/suggestions.json)
node scripts/add-person.mjs --name "Oma Erika" --occasion "Geburtstag" --budget 60 --interests "Garten, Lesen" --given "Blumenstrauß"

# 2. Fill the suggestions — an LLM agent writes the new suggestions into
#    dist/geschenke/suggestions.json (see the geschenke-tinder-suggestions skill)

# 3. Build + start the app
node build.js
node serve.mjs
```

## Build & test

```bash
node build.js         # Builds dist/index.html (single-file app)
node --test           # Unit tests for the core logic (56 tests)
node scripts/build-pool.mjs   # Scryfall snapshot (build time; data/pool-snapshot.json)
node scripts/start-collection.mjs   # Optional: fill the start-collection in dist/mtg/suggestions.json
node scripts/load-deck.mjs <archidekt-url>   # Load a deck's card list
node scripts/add-person.mjs --name "..."     # Create/update a person
```

## Architecture

```
swipe-anything/
├── logic.js            # Pure core logic (UMD: Node + browser) — the only unit-tested seam
│                       #   (shared helpers + MODES registry: mtg, geschenke)
├── app.js              # UI logic (DOM, swipe, tabs, panels, rendering, copy, mode switch)
├── template.html       # Single-file app template (CSS + HTML + Three.js background)
├── build.js            # Build step: builds dist/index.html
├── serve.mjs           # Local server: serves the app + persists the per-mode state
├── scripts/
│   ├── load-deck.mjs         # Archidekt URL → deck + meta in dist/mtg/suggestions.json
│   ├── build-pool.mjs        # Scryfall snapshot for the MTG suggestion pool (build time)
│   ├── start-collection.mjs  # Optional convenience: builds the MTG start-collection (N cards)
│   └── add-person.mjs        # Creates/updates a person in dist/geschenke/suggestions.json
├── test/               # node --test (unit tests)
├── .agents/skills/     # Skills: how an LLM fills the app
└── dist/               # Build output + runtime data (gitignored)
    ├── index.html            # The built single-file app
    ├── mtg/                  # MTG data (suggestions, suggested, liked + commanders)
    └── geschenke/            # Geschenke data (suggestions, suggested, liked)
```

## Data flow

1. **Deck** (MTG) comes from the Archidekt URL (via `scripts/load-deck.mjs`): all cards of the deck (including "Removed" and "To Be Removed") are stored as `deck[archLink]`, plus a `meta[archLink]` (name, commander, colors, colorIdentity).
2. **Person** (Geschenke) comes from `scripts/add-person.mjs`: `meta[personKey]` (name, occasion, age, interests, budget, notes) plus `given[personKey]` (gifts already received — excluded from the pool).
3. **Suggestions** come from `current[key]` in `dist/<mode>/suggestions.json`. An LLM agent fills the file — see the matching skill (`.agents/skills/mtg-tinder-suggestions/` or `.agents/skills/geschenke-tinder-suggestions/`).
4. **Block-list**: `suggested[key]` in `dist/<mode>/suggested.json` (already-made suggestions).
5. **Pool**: `current − deck/given − suggested`.
6. **Swipe** (Like/Nope): the item is removed from `current`, added to `suggested` — when liked, additionally to `liked`. All files are rewritten immediately via the server.
7. **Undo**: the item is transferred back into `current` and removed from `suggested` (and `liked`).
8. **Card data** (MTG: images, prices, EDHREC rank) is loaded lazily from Scryfall via the local server proxy (`/mtg/card`), with an in-memory cache, English cards. The next 2 card images are preloaded in advance. (Geschenke shows no card art — gifts are text + emoji.)
9. **Copy**: at the end (or anytime via the panel), the button copies the liked items — MTG as `1x <card name>` per line (paste-able into the Archidekt import text area), Geschenke as `- <gift name>` markdown bullets.

## Development

- Changes to the core logic → `logic.js` (with tests in `test/`).
- Changes to the UI → `template.html` + `app.js`, then `node build.js`.
- Changes to the optional MTG start-collection script → `scripts/start-collection.mjs`.
- The LLM-fill skills (the planned way to fill the suggestions) → `.agents/skills/`.
