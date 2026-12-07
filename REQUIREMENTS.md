# Requirements — Ground Truth

> **Status: authoritative.** This file documents every user flow and functional
> requirement of swipe-anything as it behaves today. It is the single source of
> truth for what the app does; `README.md` explains how to run and develop it.
> **Maintenance rule:** any change to app behavior must update this file in the
> same commit. If code and this file disagree, the file wins as the *intent* —
> fix the code or the file, never leave the gap open.

---

## 1. Product

An interactive "Tinder" for suggestions: one item at a time, like or reject.
Items that were swiped land in the block-list ("already suggested"); liked items
additionally land in the saved list ("liked"). Everything is persisted in the
**browser's IndexedDB** — the app is browser-only; the server is static
**for the app** during the transition (the legacy HTTP data contract stays
reachable until R5, but the app no longer reads or writes it). Two data
families ship today, rendered as three peer **swipe categories**:

| Category id | Family | UI language | Content |
| --- | --- | --- | --- |
| `mtg-cards` | `mtg` | English | Card suggestions for Commander decks (keyed by Archidekt link) |
| `mtg-commanders` | `mtg` | English | Commander suggestions (same data layer, `feature: commanders`) |
| `geschenke` | `geschenke` | German | Gift ideas for a person (keyed by person slug) |

Categories are **registry-driven** (`src/app/data/categories.ts`): the start
screen and the in-app category menu render the registry, so a new category is
one entry plus an adapter/strings family. Categories are told apart by
emoji + localized name, never by separate colour schemes.

**Browser support: Safari (WebKit) and Chrome (Chromium).** The app-facing
e2e specs run in both engines — localStorage persistence, pointer-driven
swipes and the WebGL stage must behave identically (§8).

## 2. Session start & category selection

1. Opening the app shows the **category select** (modal, owns the keyboard;
   focus lands on the dialog). No tile starts pre-selected or ringed — the
   accent rim is a hover-only affordance. Picking a category drops focus off
   the tile before the screen fades out: focus must never remain on a
   soon-hidden element, which would swallow the next Space/Enter through
   native activation. While the dialog is up the rest of the app is `inert`
   (no focus, no AT exposure), so Tab cannot escape to background controls.
2. The stored category (`localStorage 'swipe-mode'`, legacy `'mtg'` migrated to
   `'mtg-cards'`) preselects/continues the session; the picker menu and topbar
   switch categories mid-session.
3. Per-category selection state is remembered: MTG deck (`'swipe-mtg-deck'`),
   Geschenke person (`'swipe-geschenke-person'`). The stored key is honoured
   only when it actually carries data (present among the loaded picker
   candidates); otherwise the app falls back to a key that does — a stale or
   emptied selection never leaves the session without a pool.
4. While the modal/menu owns keys, global shortcuts are suppressed.
5. **First visit / empty start** (D73): the app ships with NO seed — a
   fresh browser starts with empty pools, so the how-to card is the
   normal start state until a pool is filled. When no category pool
   carries a single item (derived from the registry across every
   registered category's `current` section in the browser database, so
   new categories are detected automatically), the start screen shows
   the how-to card instead of the category tiles — wider than a card,
   centred, app-like paper styling, not swipable, and a ring surface for
   the cursor ring. The card follows the browser language (de/en) and
   carries the **fill flow inline** (R2b-3): a button that copies the
   agent guide (the `/agent.md` content) to the clipboard — the
   discovery channel (D69) in one click — and below it a JSON field
   where the user pastes the contract-3 payload the agent returned
   (§6 item 9). A successful import dismisses the start screen and
   lands on the imported pool (design §4.3); a rejected or no-op paste
   keeps the card and reports inline in a persistent `role=status`
   region. The condition is a
   **reactive derivation from the real pools** (design §4.3): computed
   at boot and refreshed after every successful paste import — not a
   one-shot flag. While the boot check is in flight the screen shows
   the logo only — no tiles, no how-to, no overlay flash. The start
   screen survives boot errors: a broken default category never covers
   the tiles (the error overlay only appears once the user is inside
   the app), so a partially-filled app stays reachable. The app becomes
   usable once a pool is filled through the paste contract.
6. **Storage gate** (R4, D84): before the app boots, a pre-boot check
   verifies the browser can actually persist — a strict localStorage
   probe (private modes throw) and the real database open raced against
   a ~5 s timeout (covers a missing `indexedDB`, an upgrade blocked by a
   stale tab, and hangs). On failure a full-screen card replaces the app
   (browser language, like the how-to card): allow site data, close other
   tabs, and one recovery action — retry, which reloads and re-runs the
   gate. The card has no data-layer dependency; the app is never booted
   into a silently broken state.

## 3. Swipe session (all categories)

1. The stack shows one item at a time — the cards waiting behind stay hidden
   while the current card is there; a swipe makes the next one the top card,
   and its rise out of the pile is the reveal. Drag with tilt and direction
   badges (LIKE/NOPE localized per family). The idle hover tilt turns the
   card's face towards the cursor: the edge nearest the pointer tips away
   from the viewer (point up → top edge back, point right → right edge back,
   …). The tilt eases back to flat when the pointer leaves the card (it
   never freezes at the last angle). The card art reaches its rounded
   corners (no white paper ring — it read as a bright rim against dark
   frames and water), and the pointer-following sheen fades out before the
   card edge.
2. **Decide**: drag right, like-button, `→`; drag left, reject-button, `←`.
   Buttons carry line icons (heart / x), not emojis. A cancelled drag
   (`pointercancel`, e.g. the system steals the touch) snaps the card back
   without a decision.
3. Bookkeeping on decide: item leaves `current`, enters `suggested`; on like it
   additionally enters `liked`. The three sections are written in ONE
   IndexedDB transaction — they commit together or not at all (the old
   serialised `suggested` → `liked` → `current` ordering existed only
   because file writes were not atomic). A failed write raises a toast
   (`saveFailed`) and the transaction rolls back — a failed progress save
   never prunes `current`, the card falls back to the pool instead of being
   lost; a full browser storage gets a dedicated hint (`saveFailedQuota`).
   The UI never silently loses state.
4. **Undo** (button / undo icon): transfers the last decided item back into
   `current` and removes it from `suggested`/`liked`; toast confirms, or
   "nothing to undo" when the session is fresh.
5. **Progress**: `n / m cards|Ideen` label + progress bar.
6. **Empty state** when the pool is exhausted: localized title/hint —
   the hint points at the fill path (ask the agent for a new JSON
   payload and paste it into the app, §6 item 9; no reload, R2c).
   Geschenke additionally shows the session summary (liked · rejected);
   MTG shows none. There is **no restart button** by design.
7. **Zoom**: `Space` (or the card) opens the zoom overlay with the full card /
   gift text; `←`/`→` decide while zoomed and advance; `Escape` or backdrop
   click closes. `Space` defers to native activation when a *visible*
   interactive element has focus (keyboard users must be able to press the
   focused control); a hidden leftover focus does not block the zoom. The
   open overlay is modal-like: the shell behind it is `inert`, so Tab stays
   inside the overlay.
8. **Hover preview**: hovering a row in the liked/suggested panels previews the
   item above the current card; clicking a row copies its name (toast
   `copiedOne`). Rows are focusable (`role="button"`) and Enter/Space copy
   like a click.
9. **Panels**: liked and suggested panels open from the topbar (icon buttons
   tagged `data-panel="liked|suggested"`), show counters, can copy the full
   list (`copyButton`) — MTG as `1x <name>` per line (Archidekt-import ready),
   Geschenke as `- <name>` markdown bullets; clipboard failure falls back to a
   manual-copy toast.
10. **Picker**: switch the active deck (MTG) / person (Geschenke) from the
    loaded keys; selection persisted (see §2). The button only renders while
    there is more than one candidate — a single filled pool (the common agent
    case: one deck or one person) shows no picker at all.
    The menu additionally carries a «New group» entry (D80c) that
    opens the paste dialog in its create-group frame; since the
    button stays hidden for a single pool, the topbar paste entry
    remains the way to the second group.
11. **Keyboard**: `←`/`→` decide, `Space` zoom (focus caveat: §3.7),
    `Escape` closes zoom/panels/picker/overlay.
12. **Copy toast** after copying: count of copied items (localized).
13. **Hover tick**: entering a clickable item — every button, including the
    start-screen tiles, and the panel rows — plays a short, quiet tick: a
    synthesized white-noise burst modelled on the reference site's measured
    hover sound (~10 ms, peak ~0.08), then softened by user feedback (lower
    peak, rounded attack, 5 kHz low-pass; no audio files). Rate-limited and
    deduplicated per element; silent while the pointer is held or within
    150 ms after release (drags never tick). The topbar sound button
    mutes/unmutes it (persisted in localStorage). Silent until the first user
    gesture, per browser autoplay policy.
14. **Paste modal (the fill entry)**: the topbar paste icon (D65) opens a
    dialog where the user pastes the agent's JSON payload (§6 item 9); the
    picker menu's «New group» entry (D80c) opens the same dialog in a
    create-group frame — its own title and hint, the payload handling identical
    — while the topbar entry keeps the append frame. The start card does NOT
    open this modal — it fills inline (§2 item 5, R2b-3); the modal is the
    in-app top-bar entry once a group exists. Modal conventions like the
    category select/zoom: `role=dialog` + `aria-modal`, focus lands in the
    textarea, Tab cycles inside, Escape closes — focus returns to the trigger
    (the topbar paste button, or the picker chip when the entry opened the
    dialog) — the shell behind turns inert, global shortcuts stand down (§2 item
    4). Strings follow the browser language — the modal is family-independent
    (the payload carries its own family). The outcome reports inline in a
    persistent `role=status` live region: success "N added[, M skipped]" clears
    the textarea for the next paste of a batch; errors keep the text for fixing
    and map the §6 item 9 codes to de/en strings. While an import is
    queued/running the dialog locks its close — a second concurrent import
    cannot be started from the UI.
15. **Brief button (the read-back entry)**: next to the paste icon (D65)
    the topbar carries the brief button (§6 item 10) — one click copies
    the active key's Agenten-Brief to the clipboard. Its title and
    aria-label are the privacy note (D59 — the user shares actively); it
    is disabled while the app is loading or mid fly-off (M7) and absent
    without an active key — the start card carries no brief entry.

## 4. Data & pool rules

1. Data lives in the **browser's IndexedDB** (database `swipe-anything`:
   `sections` store — one record per `family|feature|section` holding a
   key→value map; `assets` store for image blobs; a single `state` record
   with the schema version; a `cardCache` store for Scryfall card lookups,
   24 h TTL — R5). **No seed import (D73):** the app ships with
   empty pools — a fresh browser starts on the how-to card (§2 item 5)
   and every key is filled through the paste contract. The `data/seed/`
   directory survives ONLY as the server-side fixture for
   `POST /__test/reset` (the pure-API specs rely on it) and goes away
   with the legacy server at R5. The app-state seed marker was removed
   without a DB version bump — records written by older versions keep
   the inert field. The old `data/<family>/*.json` files are legacy
   operation until R5; `POST /__test/reset` restores them but no longer
   affects the app. Schemas: see README §Data files.
2. **Geschenke item model & group context** (D74/D75): a geschenke item is
   an object — `id` (the dedup key; required unless `name` is set, may
   equal the name), `name` (the card display text; falls back to `id`),
   and the optional `description`, `image` (http(s) URL), `tags` (max 5)
   and `price`. `icon` is gone (D74) — the field whitelist is exhaustive,
   the data layer strips anything else. MTG items stay plain strings
   (name = id). A feature-less **`context`** section holds a short per-key
   group note (who the person is, occasion, preferences); the paste import
   writes it (D75 preserve-if-absent), the agent brief reads it (R2b).
   `image` renders with `referrerpolicy="no-referrer"`; a URL that fails
   to load (blocked mixed content, dead link) degrades to the medallion —
   never a broken-image icon. Third-party images are a tracking surface
   (noted in the agent docs, R2a-4).
3. **Pool** = `current[key]` − deck (MTG, incl. "Removed"/"To Be Removed") /
   given (Geschenke) − `suggested[key]`. Exclusion matches by item
   identity — `itemIdentity`: the `id` with a normalized-name fallback for
   objects (D74/W3, so same-name gifts with distinct ids stay distinct),
   the normalized name for MTG strings — and suppresses every copy of an
   excluded identity; duplicates stay distinct only among the surviving
   entries, and decide() removes the exact swiped entry by index
   (hand-edited duplicates must not lose copies).
4. Filling a group: the agent produces a contract-3 payload (agent.md)
   and the user pastes it (§6 item 9) — a new key auto-registers with
   the import (empty items register nothing). Suggestions are crafted by
   the LLM agent skills (`.agents/skills/mtg-tinder-suggestions/`,
   `…/geschenke-tinder-suggestions/`). The former `scripts/` tooling
   (load-deck, add-person, start-collection, build-pool) is gone
   (D24, R2c): it wrote the server's `data/` files, which the app never
   reads — the agent fetches decks (Archidekt) and card data (Scryfall)
   with its own tools.
5. **Card data** (MTG only): images/prices/EDHREC rank load lazily — the
   browser queries Scryfall directly (R5; CORS is enabled there): a fuzzy
   search accepted only on an exact-name hit, else the exact `/cards/named`
   endpoint (the old server proxy's parity rule). Lookups are cached in the
   `cardCache` store for 24 h — a stale entry still answers while a 429
   `Retry-After` backoff holds — and memoized per session; the next two
   card images are preloaded. A card with no data still shows (name +
   `noArtData` marker). Geschenke has no card-data fetch — its images
   are direct third-party URLs (§4 item 2).
6. Server endpoints (serve.mjs): GET/POST per family
   (`/mtg/suggestions`, `/mtg/suggested`, `/mtg/liked`, the `commander-*`
   variants, `/geschenke/suggestions|suggested|liked`, `/mtg/deck`),
   `/mtg/card` proxy, the `DELETE /__agent/key|category|progress|all`
   management routes (§6.7), `POST /__test/reset`. *Transition note
   (R1b):* the app no longer reads or writes any of them — they serve the
   legacy contract (and the API e2e specs) until their removal in R5.
   The `/mtg/card` proxy is unused since the R5 browser-side lookup
   (§4 item 5) and goes with the rest of the data API.

## 5. 3D stage (shared by all categories)

1. A calm stone-and-copper world behind the UI: card-gallery monoliths,
   water with cursor-reactive ripples, horizon mountains, sky, sun disc,
   motes — rendered through a grain/aberration/vignette post pipeline.
2. **Water**: pointer hover trails slow ripples; press dents the surface;
   release emits a wave; drag while pressed leaves a wake. The reflection
   (planar, wobble-distorted) shows the monoliths, the horizon and — via a
   hidden 3D stand-in — the **stage card itself** as a soft mid-tone colour
   wash. The stand-in renders on its own layer that the main camera does not
   draw (it used to peek out at the receding edge of a tilted card) and its
   texture loads with CORS (a tainted canvas kills the upload). The stand-in
   is a true mirror — the card image's top maps to the far end of the water
   column (manually pixel-checked once at implementation time; the
   orientation is correct, do not flip it — no automated seam covers it,
   §8).
3. **Cursor ring**: a ring that lies on the 3D surface under the pointer
   (gallery slab, the copper sun ball or water), oriented along the local
   surface normal — flat where the surface is flat, tilted/foreshortened
   where the surface is curved (the sun is a real ball with limb darkening,
   so the ring leans with its roundness instead of staying a flat circle);
   hidden only over empty sky. **Rule for every visible object except the
   topbar**: it is perceived as a ring surface — over it the 3D ring hides
   and a DOM twin rides the cursor, matched to the object's orientation (on
   the stage card the twin inherits the card's tilt; every other surface is
   flat, so its twin stays flat). The topbar (chrome) and pure-layout
   wrappers keep the water ring. New UI inherits the rule automatically via
   `isRingSurface` (`src/app/ui/ring-surfaces.ts`); only pure-layout
   containers are listed there as wrappers. The card is never outlined.
4. Camera parallax follows the pointer; when WebGL is unavailable the scene
   degrades gracefully: the canvas hides, `html[data-scene="unavailable"]`
   flags it, and the app continues — the degradation is never silent (§8).
5. Mobile layout: the stage and UI adapt to small viewports.

## 6. Agent interface (local agents, background)

> **Transition note (R1b, F16; pivot D56–D72):** everything below describes the
> SERVER-side contract as it still exists — serve.mjs is untouched until
> R5. The app no longer participates in it: pools and swipe state live in
> the browser database (§4.1), so HTTP filling, management and export do
> not reach the app's data. The browser-side agent contract is now
> **paste-in / brief-out** (contract 3, item 9): the agent writes a JSON
> payload the user pastes into the app (filling), and the app builds a
> self-contained **Agenten-Brief** the user hands back to the agent (R2b).
> The earlier CDP sketch (`window.agentImport` / `window.agentExport`) was
> superseded by this pivot; the endpoints are removed in R5.
> Items 2–3 and 6–8 therefore describe legacy behaviour that still works
> against the server files but is inert for the app.
>
> **Deliberate change (R1b, D35):** the app's IDB write path stores raw
> state — the old POST-handler normalization (trim, case-insensitive
> dedup, name-drop, field-strip) has no counterpart, so duplicate and
> whitespace variants of an item survive in the database. Data hygiene
> arrives with the paste-import contract (R2a, contract 3, item 9), which
> normalizes and dedups on import; the hand-curated seed it replaces is
> gone with D73.

1. **Self-describing**: the served HTML links the agent guide via
   `<meta name="swipe-agent" content="/agent.md">` — a static build copy
   of `agent.md` at the repo root, the contract-3 source of truth whose
   same text the Agenten-Brief embeds (R2b). The meta marker is a
   fragile fallback (D76b — page-source readers may never see custom
   meta tags); the real discovery path is the user handing the agent the
   guide or the brief. The legacy HTTP-era manifest `GET /__agent`
   (categories, key fields, endpoints, item schema, workflow,
   persistence) stays until R5.
2. **Filling**: an agent POSTs a pool per category (`/mtg/suggestions` with
   `archLink`, `/geschenke/suggestions` with `key`, …). Per item only `name`
   is required; every other field is optional; items without a name are
   dropped silently (the response count reflects the survivors). A brand-new
   key auto-registers itself on that POST — MTG gets an empty `deck` entry in
   the shared suggestions file, Geschenke an empty `meta` entry — so it shows
   up in the picker without any script run (labels fall back to the key until
   meta supplies a name); existing deck lists/meta are never touched.
3. **Rich items & media**: geschenke items are objects with optional
   `description`, `tags`, `image`, `icon` and `price` (everything besides
   `name` optional); the fields survive normalization on the way into
   `suggested`/`liked`, so agent-attached data persists across swipes and
   reloads. Geschenke suggestions POSTs accept an optional `meta` object
   (name/occasion/budget/…) merged into the person meta. Images upload as
   raw bytes (`POST /__agent/image`, content-type decides the extension,
   4 MB cap) and are served from `/__agent/image/<file>`; items reference
   the returned URL so the JSON stays small. The card face renders what is
   present — `icon` replaces the fallback medallion emoji, `image` shows a
   framed cover image, `tags` render as pills under the description — and
   degrades gracefully to the plain medallion/text card when absent. Within
   one POST, gifts are deduplicated case-insensitively (the first occurrence
   wins), so the response count stays honest.
4. **Persistence**: the server contract's pools live in `data/<family>/*.json`
   (atomic writes); the APP's pools and swipe results live in the browser's
   IndexedDB (§4.1) and survive browser sessions and reloads. **Clearing
   browser data is DEFINITIVE data loss (D4):** site-data deletion,
   eviction under storage pressure, "delete cookies and site data when you
   close all windows" settings and profile switches all wipe the database
   with no server copy and no restore path — the agent simply refills
   afterwards. The app best-effort requests persistent storage
   (`navigator.storage.persist()`); a denied request only means the
   documented eviction risk stays. **Multi-tab:** last write wins — each
   tab writes its whole section record from the state it loaded, so a
   stale tab can clobber a newer one; a tab whose database version is
   superseded closes its connection instead of deadlocking the upgrade.
5. **User-facing surface**: the HTTP contract has no UI and stays inert
   for the app (R5). The deliberate agent-facing surface is the paste entry — a
   user-operated dialog (topbar button D65, §3.14) carrying the agent's
   payload; the start card fills inline with the same contract (§2 item 5,
   R2b-3). Beyond these, no agent machinery in the UI.
6. **Export**: `GET /__agent/export?category=<id>&key=<k>&list=<unswiped|swiped|liked|disliked>&format=<json|csv>`
   returns one list of the active key. The lists mirror the pool rules:
   unswiped = `current[key]` − deck/given − suggested − liked (the app's
   merged view: geschenke files are disjoint, MTG keeps the full
   block-list); swiped = suggested ∪ liked; liked = liked; disliked =
   suggested − liked. Items keep their rich
   fields; CSV uses the columns `name,description,tags,image,icon,price`
   (tags joined with `; `, UTF-8 BOM for Excel). The topbar export menu is
   gone (R2b-5, D80d): the user's copy paths are the panels' copy buttons
   (§3 item 9) and the Agenten-Brief (§6 item 10) — no human-facing CSV
   export remains, the deliberate trade of D80d. *Transition note
   (R1b, D34):* the endpoint computes from the server's `data/` files —
   the app's live state (browser database) is invisible to it, so the
   exported lists are stale w.r.t. the app; the endpoint is removed in R5.
7. **Management**: `DELETE /__agent/key?category&key` removes one key from
   every file of its family (pools + the auto-registered deck/meta/given
   entries; MTG keys live in both features — one delete covers both),
   `DELETE /__agent/category?category` removes every key of a category (the
   two MTG categories share one data layer — wiping either wipes both
   views), `DELETE /__agent/progress?category&key?` clears suggested+liked
   for one key or — without `key` — the whole category, so every item can be
   swiped again: because the app prunes swiped items from `current`, the
   reset first moves them back into `current` (dedup by name; they append —
   the original pre-swipe order is not recoverable), then clears the
   progress files (current/deck/given/meta otherwise untouched), and
   `DELETE /__agent/all`
   wipes every pool — the app returns to the first-visit how-to (§2.5) on
   next load. All operations are idempotent (unknown key → 200, zero
   removed; bad scope → 400), agent-only (no destructive UI exists), and
   take effect on the next page load. Keys must be URL-encoded in the query
   (MTG archLinks contain `:` and `/`); `keysRemoved` in the deleteKey
   response tells "deleted" from "never existed". *Transition note
   (R1b):* these routes manipulate the server's `data/` files, which the
   app no longer reads — **for the app they are no-ops** until R5. They
   still work against the legacy files and are covered by the API e2e
   specs. Browser-side deletion comes with the delete-UI (D16); the
   paste-import contract (R2a) is fill-only — the agent has no delete
   path (D9). The app returns to the
   first-visit how-to (§2.5) when every pool in the browser database is
   empty.
 8. **Robustness** (critical-review hardening): JSON POST bodies must be a
   JSON object (400 otherwise — a bare `null`/`0`/`false`/`""` can no
   longer hang the request) and are capped at 5 MB (413). Data routes
   accept GET/POST only (405 otherwise). `__proto__` is a reserved key
   (400 — assigning it would hit the prototype setter and vanish). MTG
   pools are plain strings; rich objects there are 400 (rich items are
   geschenke-only, item 3). A corrupt data file is moved to
   `<file>.corrupt` instead of being silently replaced, and a leading BOM
   is stripped. Empty image uploads are rejected. A handler failure after
   headers went out closes that response — it never kills the server.
   Export filenames are RFC 6266 (ASCII fallback + `filename*=UTF-8''`),
   so non-latin1 keys export normally.
9. **Paste import (contract 3 — the browser fill path)**: an agent produces
   a JSON payload — `{ contract: 3, family, feature, key, items,
   groupContext? }` — the user pastes into the app; it is validated, merged
   append-only and revealed **live, with no reload** (D61). `contract: 3` is
   mandatory; MTG needs `feature` ∈ {cards, commanders}, geschenke none;
   `key` must be non-empty after trim (trailing slashes stripped,
   prototype-chain names rejected). `deck`/`given`/`meta` are **forbidden**
   (D60) — their presence rejects the payload, so a blind paste can never
   overwrite a deck. Validation fails fast, in order, writing nothing: byte
   cap **before** parse → tolerant JSON extraction (fences/prose,
   escape-aware, work-budgeted so a brace-heavy 1 MB paste errors instead of
   freezing the tab) → object → contract → family → key → items array →
   adapter feature rule → forbidden fields. Items follow the D74 model
   (§4.2); bad items drop and count as "skipped". Merge appends to
   `current[key]`, dedup by `id` (name fallback) against `current[key]`
   only — suggested/liked untouched — first wins in-payload too, existing
   order preserved; empty `items` registers no key and no ghost `context`
   entry (M1). `groupContext` (D75) is an optional group note: absent
   preserves the stored value, present overwrites it; it lives in the
   feature-less `context` section (§4.2) and the agent brief reads it. Caps
   (D76): ≤ 1 MB raw, ≤ 500 items, image URL ≤ 2 KB (field drop). Failures
   return locale-neutral codes (`busy`, `too-large`, `invalid-json`,
   `invalid-payload`, `forbidden-fields`, `feature`, `storage-failed`),
   mapped to de/en strings (§3.14; browser language, like the how-to card).
   Post-import the merge commits in ONE
   IndexedDB transaction and mirrors into live state in the same task (a
   later swipe can't clobber it), then the view switches to the imported
   key/category. Swipes/undo stand down while an import is queued/running
   and an import is refused (`busy`) during a fly-off or load, sequencing
   the read-modify-write cycles (D40); a category switch mid-import stands
   the reveal down (the commit still lands in IDB). Two concurrent imports
   serialize on the queue; the second's category guard cannot tell "user
   switched" from "first import revealed" (both leave the category ≠ the
   enqueue-time one), so it commits without pulling its merge into the
   active view — items surface on the next load/switch. Data stays safe;
   the paste modal sidesteps this: it locks its close while an import is
   queued/running (§3.14), so a second concurrent import cannot be started
   from the UI. *Transition note (R2a):* the data/logic core (R2a-1), the
   paste modal with its a11y + localized strings (R2a-2) and the empty
   start with the start card's fill entry (R2a-3) have landed; the agent
   brief (the output half) is R2b.
10. **Agent brief (contract 3 — the browser read-back path)**: the output
   half of the pivot (D59–D72): one action copies a self-contained JSON
   document to the clipboard — `{ contract: 3, family, feature, key,
   groupContext, instructions, unswiped, swiped, liked, disliked,
   deck | given }`, in that field order; the dedup basis rides as `deck`
   (MTG) or `given` (geschenke) — never both, never `meta`. In the
   browser-only app the basis is empty — nothing writes `deck`/`given`
   (payloads carrying them are rejected, §6 item 9); the formulas'
   subtraction guards seed-era records, and the agent carries the
   deck/given exclusion itself (`agent.md`).
   `instructions` is the full agent guide: the SSOT constant of §6 item 1,
   byte-identical. `feature` is the MTG feature ('cards'/'commanders') or
   null for geschenke; `groupContext` is the feature-less `context`
   section's note for the key — null when unset (D75, §4.2). The four
   lists compute from the live signals of the active key: unswiped =
   current − deck/given − suggested − liked (buildPool, item identity);
   swiped = suggested ∪ liked (identity-deduped); liked = liked; disliked
   = suggested − liked. Identity-less items drop from unswiped/swiped/
   disliked and stay raw in liked (F8 edge). Items leave in contract-3
   shape: MTG plain strings, gifts projected onto the D74 whitelist (no
   icon, no unknown fields). Privacy (D59): structured meta (budget/
   occasion) never enters the document — the top-level field list is
   exact. Clipboard serialization is 2-space indented; a refused
   clipboard reuses the copy-failed toast. *Transition note (R2b):* the
   data layer and the clipboard method (R2b-1) and the topbar button —
   privacy title, busy guard, absent on the start card — have landed
   (R2b-2, §3 item 15).

## 7. Non-goals

- No automatic Archidekt sync (copy/paste is manual).
- No accounts, no cloud — local server only; offline except the Scryfall CDN.
- No in-app LLM integration — agents fill the pools through the documented
  contract (§6; the HTTP contract is inert for the app since R1b — the
  paste-import contract is the filling path, R2a); the app never calls
  a model.
- No card/gift editing in the app (read & decide tool).

## 8. Verification seams

- **Unit (Vitest)**: `test/core`, `test/data` — pool, session machine,
  bookkeeping, copy formats, adapters/storage, the storage gate's failure
  matrix (probe throw, open reject/hang/sync-throw, warm connection).
- **E2E (Playwright)**: swipe flows, mode-select gating, zoom, panels, copy,
  picker, category switching, empty state, the storage-gate card (shadowed
  storage, both engines), the stage lifecycle (canvas
  renders in both engines, or a WebGL failure is flagged explicitly via
  `html[data-scene="unavailable"]`) — against `serve.mjs` + built app.
  App-facing specs run against the **browser-local IndexedDB**: every test
  gets a fresh context (fresh database — the app starts empty, D73), pools
  are injected and wiped through the IDB helpers (`injectPool` /
  `clearPools` / `readSection`; `openApp` injects the seed-equivalent
  fixtures so content-dependent premises hold), and the server reset
  (`POST /__test/reset`) serves only the API specs that test the legacy
  contract.
  The suite is split (E2E optimization): the API specs (`agent-*.spec`)
  pin the browser-independent HTTP contract and run once, serially — they
  share the server's data files. The app-facing specs run in parallel in
  **both supported engines** (Chromium and WebKit): localStorage
  persistence across reloads, pointer-driven swipes and the stage must
  behave identically. WebKit cannot grant `clipboard-write` (its per-page
  permission path knows `clipboard-read` only) and refuses clipboard
  read-back — the copy tests capture the app's `writeText` there instead
  of reading the real clipboard.
- **Visual captures**: headless WebKit is not a pixel-truth column — it
  reports `backdrop-filter` support and computes `blur(…)` but never
  composites it (razor-sharp see-through glass; a `@supports not` guard
  cannot fire, since `CSS.supports` is true), and many sequential browser
  contexts transiently mis-composite (clipped topbars, off-screen cards;
  fresh-browser rechecks are clean). Chromium captures are the visual
  ground truth; real Safari renders backdrop-filter normally, so the
  see-through overlays are a headless-capture artifact — do not rework the
  glass for it.
- **Gates**: `npm run build`, `npm run typecheck`, `npm test`,
  `npm run test:e2e` — all must pass before pushing.