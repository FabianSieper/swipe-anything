# swipe-anything 🃏 — MTG + Geschenke

An interactive "Tinder" for **card suggestions** and **gift ideas**, in one app. Cards/gifts are shown one at a time — like or reject them. Swiped items land in the block-list (already suggested); when liked, they also land in the saved list. Both lists are persisted in files next to the app.

Built with **Angular 19 + TypeScript** (strict, standalone components, signals) and staged in the **unseen.co design language**: an architectural 3D world (arches, water with cursor-reactive ripples, sphere, grass, petals) rendered with Three.js behind a thin, floating UI layer.

The app has **two modes**, chosen on the start screen and switchable in the topbar (remembered in `localStorage` under `swipe-mode`):

- **🃏 MTG** — card suggestions for your Commander decks (keyed by Archidekt link), plus a separate **Commander** tab for suggesting new commanders. English UI.
- **🎁 Geschenke** — gift ideas for a person (keyed by person slug), German UI, with a disjoint liked/suggested model.

Modes are distinguished by **emoji + name**, never by separate color palettes. The mode is pluggable: `src/app/core/modes/` carries a `MODES` registry (normalization, swipe bookkeeping, copy format) and `src/app/data/` an adapter table (endpoints, picker labels, saves). Adding a future mode means one registry entry, one adapter, one i18n entry and one data directory — the swipe mechanics, drag/zoom/tilt, panels, picker and 3D stage are shared.

## Start

```bash
npm install
npm run build           # ng build → dist/
node serve.mjs          # → http://localhost:4173
```

Then open in the browser: **http://localhost:4173**

> The app must be opened via the local server — it reads and writes the state files in `data/<mode>/*.json` through the server API. Opening the built HTML directly (file://) shows an error overlay.

For development with hot reload, run the server **and** `npm start` in parallel — the dev server proxies `/mtg` and `/geschenke` to port 4173 (see `proxy.conf.json`).

## Data files

All runtime files live in `data/<mode>/` (the seed copies in `data/seed/` are the immutable starting point; `serve.mjs` can reset `data/` back to the seed via `POST /__test/reset`).

### MTG (keyed by Archidekt link)

| File | Content |
| --- | --- |
| `data/mtg/suggestions.json` | Card suggestions — `{ version, current: { archLink: [cards] }, deck: { archLink: [cards] }, meta: { archLink: { name, commander, colors, colorIdentity } } }` |
| `data/mtg/suggested.json` | Block-list (already suggested) — `{ version, suggested: { archLink: [cards] } }` |
| `data/mtg/liked.json` | Saved favorites — `{ version, liked: { archLink: [cards] } }` |
| `data/mtg/commander-suggestions.json` | Commander suggestions — `{ version, current: { archLink: [commanders] } }` |
| `data/mtg/commander-suggested.json` | Suggested commanders — `{ version, suggested: { archLink: [commanders] } }` |
| `data/mtg/commander-liked.json` | Liked commanders — `{ version, liked: { archLink: [commanders] } }` |

### Geschenke (keyed by person slug)

| File | Content |
| --- | --- |
| `data/geschenke/suggestions.json` | Gift suggestions — `{ version, current: { personKey: [gifts] }, given: { personKey: [gifts] }, meta: { personKey: { name, occasion?, age?, interests?, budget?, notes? } } }` |
| `data/geschenke/suggested.json` | Block-list (already suggested, disjoint from liked) — `{ version, suggested: { personKey: [gifts] } }` |
| `data/geschenke/liked.json` | Saved favorites — `{ version, liked: { personKey: [gifts] } }` |

A gift is `{ name, description? }` — plain strings are tolerated by the app, but always write objects.

## MTG workflow

```bash
# 1. Load a deck from an Archidekt URL (writes deck + meta into data/mtg/suggestions.json)
node scripts/load-deck.mjs "https://archidekt.com/decks/<id>/<name>"

# 2. Build the Scryfall snapshot (build-time pool data, for the LLM skill)
node scripts/build-pool.mjs

# 3. Fill the suggestions — an LLM agent writes the new suggestions into
#    data/mtg/suggestions.json (see the mtg-tinder-suggestions skill). A convenience
#    script also exists: node scripts/start-collection.mjs

# 4. Build + start the app
npm run build && node serve.mjs
```

To manage a second deck: run step 1 with a different Archidekt URL, then step 3 (the LLM agent fills the file for that deck). All decks coexist in the same files.

## Geschenke workflow

```bash
# 1. Create a person (writes meta + given into data/geschenke/suggestions.json)
node scripts/add-person.mjs --name "Oma Erika" --occasion "Geburtstag" --budget 60 --interests "Garten, Lesen" --given "Blumenstrauß"

# 2. Fill the suggestions — an LLM agent writes the new suggestions into
#    data/geschenke/suggestions.json (see the geschenke-tinder-suggestions skill)

# 3. Build + start the app
npm run build && node serve.mjs
```

## Build & test

```bash
npm run build                    # Angular production build → dist/
npm test                         # Vitest unit tests (core + data layers)
npm run test:e2e                 # Playwright e2e (builds, serves, runs the suite)
node scripts/build-pool.mjs      # Scryfall snapshot (build time; data/pool-snapshot.json)
node scripts/start-collection.mjs  # Optional: fill the start-collection in data/mtg/suggestions.json
node scripts/load-deck.mjs <archidekt-url>   # Load a deck's card list
node scripts/add-person.mjs --name "..."     # Create/update a person
```

## Architecture

```
swipe-anything/
├── src/app/
│   ├── core/              # Pure logic (no DOM, no fetch) — the unit-tested seam
│   │   ├── model/         #   SwipeItem / SwipeSession types
│   │   ├── modes/         #   MODES registry: mtg, geschenke (normalize, bookkeeping, copy format)
│   │   ├── pool.ts        #   Pool construction (current − deck/given − suggested)
│   │   └── session.ts     #   Swipe session (current/undo, decision bookkeeping)
│   ├── data/              # Adapters (endpoints, saves), storage keys, fetch, DataService (signals)
│   ├── scene/             # Three.js stage: arches, water ripples, sphere, grass, sky, petals,
│   │                      #   post-processing (EffectComposer: grain, aberration, vignette),
│   │                      #   typography, SceneService (rAF loop, pointer, lifecycle)
│   ├── ui/                # Standalone components: topbar, stage, panels, picker, preview, zoom,
│   │                      #   mode-select + UiService (panels/preview/pointer state)
│   ├── i18n/              # Per-mode strings (mtg: en, geschenke: de)
│   └── app.component.ts   # Root shell: canvas binding, custom cursor, keyboard, toast/hint/error
├── serve.mjs              # Local server: serves dist/ + the data API (GET/POST data/<mode>/*.json)
├── scripts/               # Data tooling (load-deck, build-pool, start-collection, add-person)
├── test/                  # Vitest unit tests (core/, data/)
├── e2e/                   # Playwright specs + page objects
├── data/                  # Runtime data + seed/ (gitignored except seed)
└── .agents/skills/        # Skills: how an LLM fills the suggestions
```

## Data flow

1. **Deck** (MTG) comes from the Archidekt URL (via `scripts/load-deck.mjs`): all cards of the deck (including "Removed" and "To Be Removed") are stored as `deck[archLink]`, plus a `meta[archLink]` (name, commander, colors, colorIdentity).
2. **Person** (Geschenke) comes from `scripts/add-person.mjs`: `meta[personKey]` (name, occasion, age, interests, budget, notes) plus `given[personKey]` (gifts already received — excluded from the pool).
3. **Suggestions** come from `current[key]` in `data/<mode>/suggestions.json`. An LLM agent fills the file — see the matching skill (`.agents/skills/mtg-tinder-suggestions/` or `.agents/skills/geschenke-tinder-suggestions/`).
4. **Block-list**: `suggested[key]` in `data/<mode>/suggested.json` (already-made suggestions).
5. **Pool**: `current − deck/given − suggested`.
6. **Swipe** (Like/Nope): the item is removed from `current`, added to `suggested` — when liked, additionally to `liked`. All files are rewritten immediately via the server.
7. **Undo**: the item is transferred back into `current` and removed from `suggested` (and `liked`).
8. **Card data** (MTG: images, prices, EDHREC rank) is loaded lazily from the server proxy (`/mtg/card?name=`) with a Scryfall fallback and an in-memory cache; the next 2 card images are preloaded. (Geschenke shows no card art — gifts are text + emoji.)
9. **Copy**: at the end (or anytime via the panel), the button copies the liked items — MTG as `1x <card name>` per line (paste-able into the Archidekt import text area), Geschenke as `- <gift name>` markdown bullets. With an `execCommand` fallback for non-secure contexts.

## Keyboard

| Key | Action |
| --- | --- |
| `←` / `→` | decide (nope / like) |
| `Space` | zoom the current card |
| `←` / `→` (while zoomed) | decide while zoomed |
| `Escape` | close zoom / panels / picker / error overlay |

## Development

- Changes to the core logic → `src/app/core/` (with tests in `test/core/`).
- Changes to data/state → `src/app/data/` (with tests in `test/data/`).
- Changes to the 3D stage → `src/app/scene/`.
- Changes to the UI → `src/app/ui/` + `src/styles.scss`.
- The LLM-fill skills (the planned way to fill the suggestions) → `.agents/skills/`.