# MTG Tinder 🃏

An interactive "Tinder" for card suggestions for your Commander deck. Cards are shown one at a time — like or reject them. Swiped cards land in the block-list (already suggested); when liked, they also land in the saved list. Both lists are persisted in a file next to the HTML file.

The app is **deck-independent** — it works with any deck you provide as data.

## Start

```bash
node serve.mjs        # → http://localhost:4173
```

Then open in the browser: **http://localhost:4173**

> The app must be opened via the local server — so it can write the state to `dist/mtg-tinder-state.json`. Opening the HTML file directly (file://) shows an error message.

## Provide deck data

The app needs three files (not in the repository — gitignored):

| File | Content |
| --- | --- |
| `data/deck-list.json` | Your deck — `{ deckUrl, commander, colorIdentity, cards: [{ name, qty, section }] }` |
| `data/suggested-list.json` | Seed list — cards that were already suggested — `{ cards: [{ name }] }` |
| `dist/suggestions.json` | Suggestion file (LLM-filled) — `{ version, source, generatedAt, cards: [names…] }` |

For the Nethroi deck (or any other deck), `scripts/start-collection.mjs` generates the suggestion file automatically — the deck list must exist as `data/deck-list.json`.

### Workflow

```bash
# 1. Provide deck data (data/deck-list.json + data/suggested-list.json)
#    — e.g. extracted from Archidekt (see scripts/build-pool.mjs)

# 2. Generate the start-collection (100 deck-fitting suggestions)
node scripts/start-collection.mjs

# 3. Build + start the app
node build.js
node serve.mjs
```

## Build & test

```bash
node build.js         # Builds dist/mtg-tinder.html (single-file app)
node --test           # 28 unit tests against the core logic
node scripts/build-pool.mjs   # Scryfall snapshot for the suggestion pool (snapshot updates only)
node scripts/start-collection.mjs   # New start-collection (100 suggestions) in dist/suggestions.json
```

## Architecture

```
mtg-tinder/
├── logic.js            # Pure core logic (UMD: Node + browser) — the only tested seam
├── app.js              # UI logic (DOM, swipe, rendering, panel, copy)
├── template.html       # Single-file app template (CSS + HTML + markers + Three.js background)
├── build.js            # Build step: builds dist/mtg-tinder.html
├── serve.mjs           # Local server: serves the app + persists the state
├── scripts/
│   ├── build-pool.mjs       # Scryfall snapshot for the suggestion pool (build time)
│   └── start-collection.mjs # Builds the start-collection (100 cards)
├── data/               # Deck-specific data (gitignored)
├── test/               # node --test (28 tests)
├── .agents/skills/     # Skill: how an LLM fills the app
└── dist/               # Build output (gitignored)
    ├── mtg-tinder.html      # The built single-file app
    ├── suggestions.json     # LLM-filled suggestion file
    └── mtg-tinder-state.json # State file (always updated, on every swipe)
```

## Data flow

1. **Suggestions** come from `dist/suggestions.json` (`{ version, source, generatedAt, cards: [names…] }`). An LLM (or a script) fills the file — see the skill `.agents/skills/mtg-tinder-suggestions/SKILL.md`.
2. **Deck filter**: the app loads `data/deck-list.json` and filters out all deck cards (including Removed/To Be Removed).
3. **Block-list**: the app loads the state (`dist/mtg-tinder-state.json`, `{ version, suggested: [...], liked: [...] }`). On startup, the state is initialized with the seed list if the file is missing.
4. **Pool**: `suggestions − deck − suggested`.
5. **Swipe** (Like/Nope): the card is removed from the suggestion file, added to the block-list (`suggested`) — when liked, additionally to the saved list (`liked`). Both files are rewritten immediately.
6. **Undo**: the card is transferred back into the suggestion file and removed from the block-list (and the saved list).
7. **Card data** (images, prices, mana cost, oracle text, EDHREC rank) is loaded lazily from the Scryfall API (per shown card, with an in-memory cache, English cards). The next 2 card images are preloaded in advance.
8. **Copy**: at the end (or anytime via the panel), the button copies the liked cards as `1x <card name>` per line — directly paste-able into the Archidekt import text area.

## Development

- Changes to the core logic → `logic.js` (with tests in `test/`).
- Changes to the UI → `template.html` + `app.js`, then `node build.js`.
- Changes to the start-collection → `node scripts/start-collection.mjs`.
- The LLM-fill skill → `.agents/skills/mtg-tinder-suggestions/SKILL.md`.
