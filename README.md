# swipe-anything

An interactive "Tinder" for suggestions — Magic cards, commanders and gift
ideas — in one app. One item at a time: like or reject. Swiped items land in
the block-list (already suggested); liked items additionally land in the saved
list. Both lists are persisted in the browser's IndexedDB — browser-only;
the server is purely static (R5): it serves the built app and nothing else.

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

> All app state lives in the browser's IndexedDB (REQUIREMENTS §4.1);
> the server is purely static (R5) — it serves the built app and nothing
> else. Items may carry their own image URLs (R7 Phase A, D88 — the
> Scryfall lookup is gone). Opening the built
> HTML directly (file://) shows an error overlay.

For development with hot reload, run `npm start` (ng serve) — no backend
needed: all data is browser-local, and the app makes no external requests
of its own (R7 Phase A, D88).

## Data

> There are none anymore (R5): the app's runtime data lives in the
> browser's IndexedDB (REQUIREMENTS §4.1) — filled through the paste
> contract (`agent.md`), never through files. The old `data/` tree (seed
> fixtures + runtime state) went with the legacy server; the record
> shapes are documented in REQUIREMENTS §4.

**Know the loss paths (D4).** IndexedDB is the only storage — clearing
browser data is definitive data loss: site-data deletion, eviction under
storage pressure, a "delete cookies and site data when you close all
windows" setting, or a profile switch all wipe the pools and swipe
results (REQUIREMENTS §6 item 2). There is no export or backup by design:
the legacy export is gone — the client menu with R2b, the server's
endpoint with R5 — and the brief button is a read-back for your agent,
not a restore (D17). There is no automatic sync — copy/paste is manual
(REQUIREMENTS §7). Deleting is permanent — no undo (REQUIREMENTS §3.16).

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
npm run test:e2e                 # Playwright e2e (Chromium + WebKit, parallel)
```

## Browser support

**Safari (WebKit) and Chrome (Chromium).** The e2e specs run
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
│   │                      #   mode-select, paste-modal, data-modal, gate-card + UiService + SoundService
│   │                      #   (hover tick) + line-icon set
│   ├── i18n/              # Per-family strings (mtg: en, geschenke: de)
│   └── app.component.ts   # Root shell: canvas binding, custom cursor, keyboard, toast/hint/error
├── agent.md               # The agent guide (SSOT) — served at /agent.md, embedded in every brief
├── tools/                 # Prebuild: agent-instructions generator (agent.md → TS constant)
├── serve.mjs              # Local static server: serves dist/ (R5 — no API)
├── test/                  # Vitest unit tests (core/, data/)
├── e2e/                   # Playwright specs + page objects
├── REQUIREMENTS.md        # Behavioral ground truth — keep it up to date!
└── .agents/skills/        # Repo skills: repo-work, codebase-architect, LLM-fill skills
```

## Data flow

1. **Fill**: an agent produces a contract-3 payload (`agent.md`); the
   user pastes it — the app validates, merges append-only (dedup by
   `id`/name against the unswiped list) and reveals it live, no reload
   (REQUIREMENTS §6 item 4). A new key auto-registers with the first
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
   guide — for the user's agent (REQUIREMENTS §6 item 5).
6. **Item images**: an item may carry a direct image URL — stage, zoom and
   the panel hover-preview render it; items without one show the fallback
   face. There is no external card-data lookup (R7 Phase A, D88 — the
   Scryfall integration is gone); agents deliver images through the paste
   contract.
7. **Copy**: at the end (or anytime via the panel), the button copies the liked
   items — MTG as `1x <card name>` per line (paste-able into the Archidekt
   import text area), Geschenke as `- <gift name>` markdown bullets. With an
   `execCommand` fallback for non-secure contexts.
8. **Delete** (topbar data icon): delete the current group, wipe a whole
   category family, reset a group's progress, or wipe everything — every
   option behind its own confirmation, deletes are permanent (REQUIREMENTS
   §3.16).

## Keyboard

| Key | Action |
| --- | --- |
| `←` / `→` | decide (reject / like) |
| `Space` | zoom the current card |
| `←` / `→` (while zoomed) | decide while zoomed |
| `Escape` | close zoom / panels / picker / hover preview / error overlay / paste & data dialogs / category menu |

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
- The container is stateless (R5): all app data is browser-local
  (IndexedDB); the server only serves static files and all
  rendering/animation happens in the browser, so the Pi stays idle.

## Development

- Changes to the core logic → `src/app/core/` (with tests in `test/core/`).
- Changes to data/state → `src/app/data/` (with tests in `test/data/`).
- Changes to the 3D stage → `src/app/scene/`.
- Changes to the UI → `src/app/ui/` + `src/styles.scss`.
- Behavior changes → update `REQUIREMENTS.md` in the same commit (see the
  `repo-work` skill).