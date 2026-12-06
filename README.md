# swipe-anything

An interactive "Tinder" for suggestions — Magic cards, commanders and gift
ideas — in one app. One item at a time: like or reject. Swiped items land in
the block-list (already suggested); liked items additionally land in the saved
list. Both lists are persisted in the browser's IndexedDB — browser-only; the
server is static **for the app** during the transition (the legacy HTTP data
API stays until R5 but the app no longer uses it).

Built with **Angular 19 + TypeScript** (strict, standalone components, signals)
and a **Three.js** stage: a calm stone-and-copper card-gallery world —
monoliths standing in cursor-reactive water, horizon mountains, a copper sun —
rendered behind a thin, floating UI with themed line icons.

The app is **category-driven**: a registry (`src/app/data/categories.ts`)
defines what can be swiped. Three categories ship today:

- **🃏 MTG Cards** — card suggestions for your Commander decks (keyed by
  Archidekt link). English UI.
- **👑 MTG Commanders** — commander suggestions, same data layer. English UI.
- **🎁 Geschenke** — gift ideas for a person (keyed by person slug). German UI.

Modes are distinguished by emoji + name, never by separate colour schemes.
Adding a category means one registry entry plus an adapter/strings family —
swipe mechanics, drag/zoom/tilt, panels, picker and the 3D stage are shared.

**Behavioral ground truth:** [`REQUIREMENTS.md`](REQUIREMENTS.md) documents
every user flow and functional requirement. Agents working in this repo follow
[`.agents/skills/repo-work`](.agents/skills/repo-work/SKILL.md).

## Start

```bash
npm install
npm run build           # ng build → dist/
node serve.mjs          # → http://localhost:4173
```

Then open **http://localhost:4173**.

> The app must be opened via the local server — it fetches its seed assets
> (`/seed/`) and card data through it. State itself lives in the browser's
> IndexedDB (browser-only transition — the `data/` files are legacy until
> R5, REQUIREMENTS §4.1). Opening the built HTML directly (file://) shows
> an error overlay.

For development with hot reload, run the server **and** `npm start` in
parallel — the dev server proxies `/mtg` and `/geschenke` to port 4173 (see
`proxy.conf.json`).

## Data files

> **Transition note (R1b):** the app's runtime data lives in the browser's
> IndexedDB (REQUIREMENTS §4.1). The files below are the legacy server
> contract and the seed source until R5; their schemas double as the shape
> of the browser database records.

The legacy runtime files live in `data/<family>/` (seed copies in
`data/seed/` are the immutable starting point; `serve.mjs` can reset `data/`
back to the seed via `POST /__test/reset`).

### MTG (keyed by Archidekt link)

| File | Content |
| --- | --- |
| `data/mtg/suggestions.json` | Card suggestions — `{ version, current: { archLink: [cards] }, deck: { archLink: [cards] }, meta: { archLink: { name, commander, colors, colorIdentity } } }` |
| `data/mtg/suggested.json` | Block-list (already suggested) — `{ version, suggested: { archLink: [cards] } }` |
| `data/mtg/liked.json` | Saved favorites — `{ version, liked: { archLink: [cards] } }` |
| `data/mtg/commander-suggestions.json` | Commander suggestions — `{ version, current: { archLink: [commanders] }, deck: { archLink: [commanders] }, meta: { archLink: { name, commander, colors } } }` |
| `data/mtg/commander-suggested.json` | Suggested commanders — `{ version, suggested: { archLink: [commanders] } }` |
| `data/mtg/commander-liked.json` | Liked commanders — `{ version, liked: { archLink: [commanders] } }` |

### Geschenke (keyed by person slug)

| File | Content |
| --- | --- |
| `data/geschenke/suggestions.json` | Gift suggestions — `{ version, current: { personKey: [gifts] }, given: { personKey: [gifts] }, meta: { personKey: { name, occasion?, age?, interests?, budget?, notes? } } }` |
| `data/geschenke/suggested.json` | Block-list (already suggested, disjoint from liked) — `{ version, suggested: { personKey: [gifts] } }` |
| `data/geschenke/liked.json` | Saved favorites — `{ version, liked: { personKey: [gifts] } }` |

A gift is `{ name, description?, tags?, image?, icon?, price? }` (everything
besides `name` optional) — plain strings are tolerated by the app, but
always write objects.

## MTG workflow

```bash
# 1. Load a deck from an Archidekt URL (writes deck + meta into data/mtg/suggestions.json)
node scripts/load-deck.mjs "https://archidekt.com/decks/<id>/<name>"

# 2. Build the Scryfall snapshot (build-time pool data, for the LLM skill)
node scripts/build-pool.mjs

# 3. Fill the suggestions — an LLM agent writes the new suggestions into
#    data/mtg/suggestions.json (see the mtg-tinder-suggestions skill). A
#    convenience script also exists: node scripts/start-collection.mjs

# 4. Build + start the app
npm run build && node serve.mjs
```

To manage a second deck: run step 1 with a different Archidekt URL, then step
3 (the LLM agent fills the file for that deck). All decks coexist in the same
files.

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
npm run typecheck                # tsc strict
npm test                         # Vitest unit tests (core + data layers)
npm run test:e2e                 # Playwright e2e — Chromium AND WebKit/Safari
node scripts/build-pool.mjs      # Scryfall snapshot (build time; data/pool-snapshot.json)
node scripts/start-collection.mjs  # Optional: fill the start-collection in data/mtg/suggestions.json
node scripts/load-deck.mjs <archidekt-url>   # Load a deck's card list
node scripts/add-person.mjs --name "..."     # Create/update a person
```

## Browser support

**Safari (WebKit) and Chrome (Chromium).** The e2e suite runs the full flow
in both engines — including localStorage persistence across reloads. First
run on a new machine: `npx playwright install webkit chromium`.

## Architecture

```
swipe-anything/
├── src/app/
│   ├── core/              # Pure logic (no DOM, no fetch) — the unit-tested seam
│   │   ├── model/         #   SwipeItem / SwipeSession types
│   │   ├── modes/         #   Registry-driven category adapters (normalize, bookkeeping, copy format)
│   │   ├── pool.ts        #   Pool construction (current − deck/given − suggested)
│   │   └── session.ts     #   Swipe session (current/undo, decision bookkeeping)
│   ├── data/              # Adapters (seed imports, writes), storage keys, seed, db (IndexedDB), DataService (signals)
│   ├── scene/             # Three.js stage: gallery monoliths, cursor water + card mirror,
│   │                      #   horizon mountains, sun, sky, motes, post pipeline (grain/aberration/vignette),
│   │                      #   cursor ring, SceneService (rAF loop, pointer, lifecycle)
│   ├── ui/                # Standalone components: topbar, stage, panels, picker, preview, zoom,
│   │                      #   mode-select + UiService + SoundService (hover tick) + line-icon set
│   ├── i18n/              # Per-family strings (mtg: en, geschenke: de)
│   └── app.component.ts   # Root shell: canvas binding, custom cursor, keyboard, toast/hint/error
├── serve.mjs              # Local server: serves dist/ + the data API (GET/POST data/<family>/*.json)
├── scripts/               # Data tooling (load-deck, build-pool, start-collection, add-person)
├── test/                  # Vitest unit tests (core/, data/)
├── e2e/                   # Playwright specs + page objects
├── data/                  # Legacy runtime data + seed/ (gitignored except seed)
├── REQUIREMENTS.md        # Behavioral ground truth — keep it up to date!
└── .agents/skills/        # Repo skills: repo-work, codebase-architect, LLM-fill skills
```

## Data flow

1. **Deck** (MTG) comes from the Archidekt URL (via `scripts/load-deck.mjs`):
   all cards of the deck (including "Removed" and "To Be Removed") are stored
   as `deck[archLink]`, plus a `meta[archLink]` (name, commander, colors,
   colorIdentity).
2. **Person** (Geschenke) comes from `scripts/add-person.mjs`: `meta[personKey]`
   (name, occasion, age, interests, budget, notes) plus `given[personKey]`
   (gifts already received — excluded from the pool).
3. **Suggestions** come from `current[key]` in `data/<family>/suggestions.json`.
   An LLM agent fills the file — see the matching skill in `.agents/skills/`.
4. **Block-list**: `suggested[key]` in `data/<family>/suggested.json`.
5. **Pool**: `current − deck/given − suggested`.
6. **Swipe** (like/nope): the item is removed from `current`, added to
   `suggested` — when liked, additionally to `liked`. The three sections
   are persisted in one IndexedDB transaction (REQUIREMENTS §3.3).
7. **Undo**: the item is transferred back into `current` and removed from
   `suggested` (and `liked`).
8. **Card data** (MTG: images, prices, EDHREC rank) is loaded lazily from the
   server proxy (`/mtg/card?name=`) with a Scryfall fallback and an in-memory
   cache; the next 2 card images are preloaded. (Geschenke shows no card art —
   gifts are text.)
9. **Copy**: at the end (or anytime via the panel), the button copies the liked
   items — MTG as `1x <card name>` per line (paste-able into the Archidekt
   import text area), Geschenke as `- <gift name>` markdown bullets. With an
   `execCommand` fallback for non-secure contexts.

## Keyboard

| Key | Action |
| --- | --- |
| `←` / `→` | decide (reject / like) |
| `Space` | zoom the current card |
| `←` / `→` (while zoomed) | decide while zoomed |
| `Escape` | close zoom / panels / picker / hover preview / error overlay |

## Deployment (Raspberry Pi)

The Pi runs the stack as its own Docker Compose project, isolated from the
other projects there (own bridge network `swipe-network`, own container
names, app port bound to `127.0.0.1:4300` only). Public access goes through
a dedicated Cloudflare tunnel (`swipe.sieper.uk`), whose token lives in the
gitignored `.env` on the Pi — never in the repo.

```bash
git clone https://github.com/FabianSieper/swipe-anything.git
cd swipe-anything
echo 'TUNNEL_TOKEN=<token from the Cloudflare Zero Trust portal>' > .env
task run        # build (first run) + start app and tunnel
```

- `task run | stop | logs | status | build` — same shape as the other
  projects' Taskfiles.
- The stack survives Pi reboots via `restart: unless-stopped` (the Docker
  daemon is enabled at boot); no systemd unit.
- `docker-entrypoint.sh` provisions `data/mtg` + `data/geschenke` from the
  committed `data/seed/` snapshots on first boot; the bind-mounted `./data`
  keeps swipe state in the repo folder across container recreation.
- Load: the server only serves static files and the JSON API — all
  rendering/animation happens in the browser, so the Pi stays idle.

## Development

- Changes to the core logic → `src/app/core/` (with tests in `test/core/`).
- Changes to data/state → `src/app/data/` (with tests in `test/data/`).
- Changes to the 3D stage → `src/app/scene/`.
- Changes to the UI → `src/app/ui/` + `src/styles.scss`.
- Behavior changes → update `REQUIREMENTS.md` in the same commit (see the
  `repo-work` skill).