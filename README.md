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

> The app must be opened via the local server — MTG card data (art,
> prices) loads through it. All app state lives in the browser's
> IndexedDB (REQUIREMENTS §4.1); the server's `data/` files are legacy
> until R5 and the app never reads them. Opening the built HTML directly
> (file://) shows an error overlay.

For development with hot reload, run the server **and** `npm start` in
parallel — the dev server proxies `/mtg` and `/geschenke` to port 4173 (see
`proxy.conf.json`).

## Data files (legacy until R5)

> **The app's runtime data lives in the browser's IndexedDB**
> (REQUIREMENTS §4.1) — filled through the paste contract (`agent.md`),
> never through files. The `data/` tree is legacy server state until R5:
> `data/seed/` survives only as the server-side fixture for
> `POST /__test/reset` (the pure-API e2e specs rely on it). The legacy
> schemas (`data/<family>/*.json`) double as the shape of the browser
> database records; REQUIREMENTS §4/§6 document them.

## MTG workflow

There are no files to fill anymore — **you fill the app through your AI
agent** (contract 3, documented in [`agent.md`](agent.md)):

1. `npm run build && node serve.mjs` — then open the app.
2. Describe the deck to your agent (the Archidekt URL + what you want to
   swipe, e.g. "100 new cards for my Modern deck"). The
   [`mtg-tinder-suggestions`](.agents/skills/mtg-tinder-suggestions/SKILL.md)
   skill (plus the mode skills `ultra-fit` / `unknown` / `wow`) tells the
   agent how to pick.
3. The agent produces a JSON payload; paste it into the app — topbar
   paste button, or the start card's field while the app is empty. The
   cards land live, no reload.
4. Repeat with a fresh payload whenever the pool runs dry. To hand the
   agent the current state (what you swiped/liked), use the topbar
   **brief button** — it copies a self-contained JSON document.

All decks coexist in the browser database, keyed by their Archidekt URL.

## Geschenke workflow

Same shape as MTG, German UI:

1. Describe the person to your agent (name, occasion, interests, budget
   — and what the person already received; the app never receives that
   list). The
   [`geschenke-tinder-suggestions`](.agents/skills/geschenke-tinder-suggestions/SKILL.md)
   skill tells the agent how to pick.
2. Paste the payload the agent produces — a new person key auto-registers
   with the first import.
3. Refills: hand the agent the brief (topbar brief button) so it
   orients on what the person liked.

## Build & test

```bash
npm run build                    # Angular production build → dist/
npm run typecheck                # tsc strict
npm test                         # Vitest unit tests (core + data layers)
npm run test:e2e                 # Playwright e2e (api serial + app parallel)
```

## Browser support

**Safari (WebKit) and Chrome (Chromium).** The app-facing e2e specs run
the full flow in both engines — including localStorage persistence across
reload. A storage gate (R4) replaces the app with a full-screen
explanation card when the browser blocks IndexedDB/localStorage — it
never boots into a silently broken state. First run on a new machine:
`npx playwright install webkit chromium`.

## Architecture

```
swipe-anything/
├── src/app/
│   ├── core/              # Pure logic (no DOM, no fetch) — the unit-tested seam
│   │   ├── model/         #   SwipeItem / SwipeSession types
│   │   ├── modes/         #   Registry-driven category adapters (normalize, bookkeeping, copy format)
│   │   ├── pool.ts        #   Pool construction (current − deck/given − suggested)
│   │   └── session.ts     #   Swipe session (current/undo, decision bookkeeping)
│   ├── data/              # Adapters, paste import (contract 3), brief, db (IndexedDB), DataService (signals)
│   ├── scene/             # Three.js stage: gallery monoliths, cursor water + card mirror,
│   │                      #   horizon mountains, sun, sky, motes, post pipeline (grain/aberration/vignette),
│   │                      #   cursor ring, SceneService (rAF loop, pointer, lifecycle)
│   ├── ui/                # Standalone components: topbar, stage, panels, picker, preview, zoom,
│   │                      #   mode-select, paste-modal + UiService + SoundService (hover tick) + line-icon set
│   ├── i18n/              # Per-family strings (mtg: en, geschenke: de)
│   └── app.component.ts   # Root shell: canvas binding, custom cursor, keyboard, toast/hint/error
├── agent.md               # The agent guide (SSOT) — served at /agent.md, embedded in every brief
├── tools/                 # Prebuild: agent-instructions generator (agent.md → TS constant)
├── serve.mjs              # Local server: serves dist/ + the legacy data API (until R5)
├── test/                  # Vitest unit tests (core/, data/)
├── e2e/                   # Playwright specs + page objects
├── data/                  # Legacy server data + seed/ (test fixture; legacy until R5)
├── REQUIREMENTS.md        # Behavioral ground truth — keep it up to date!
└── .agents/skills/        # Repo skills: repo-work, codebase-architect, LLM-fill skills
```

## Data flow

1. **Fill**: an agent produces a contract-3 payload (`agent.md`); the
   user pastes it — the app validates, merges append-only (dedup by
   `id`/name against the unswiped list) and reveals it live, no reload
   (REQUIREMENTS §6 item 9). A new key auto-registers with the first
   landing import.
2. **Swipe** (like/nope): the item leaves `current`, enters `suggested`
   — when liked, additionally `liked`. The sections persist in one
   IndexedDB transaction (REQUIREMENTS §3.3).
3. **Pool**: the unswiped list = `current − deck/given − suggested`. The
   dedup basis (`deck`/`given`) rides in the browser database but the
   app never receives it — payloads carrying it are rejected (D60); the
   agent carries that exclusion itself.
4. **Undo**: the item is transferred back into `current` and removed from
   `suggested` (and `liked`).
5. **Read-back**: the topbar brief button copies a self-contained JSON
   document — the four swipe lists + groupContext + the full agent
   guide — for the user's agent (REQUIREMENTS §6 item 10).
6. **Card data** (MTG: images, prices, EDHREC rank) is loaded lazily — the
   browser queries Scryfall directly (fuzzy search accepted only on an
   exact-name hit, else the exact endpoint) and caches lookups in
   IndexedDB for 24 h; the next 2 card images are preloaded. (Geschenke
   shows no card art — gifts are text.)
7. **Copy**: at the end (or anytime via the panel), the button copies the liked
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
- `docker-entrypoint.sh` provisions the legacy `data/mtg` +
  `data/geschenke` files from the committed `data/seed/` snapshots on
  first boot; the bind-mounted `./data` keeps those legacy files across
  container recreation. The app itself is browser-only (IndexedDB) — the
  server's data goes away at R5.
- Load: the server only serves static files and the JSON API — all
  rendering/animation happens in the browser, so the Pi stays idle.

## Development

- Changes to the core logic → `src/app/core/` (with tests in `test/core/`).
- Changes to data/state → `src/app/data/` (with tests in `test/data/`).
- Changes to the 3D stage → `src/app/scene/`.
- Changes to the UI → `src/app/ui/` + `src/styles.scss`.
- Behavior changes → update `REQUIREMENTS.md` in the same commit (see the
  `repo-work` skill).