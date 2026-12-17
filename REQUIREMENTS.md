# Requirements — Ground Truth

> **Status: authoritative.** This file documents every user flow and functional
> requirement of swipe-anything as it behaves today. It is the single source of
> truth for what the app does; `README.md` explains how to run and develop it.
> **Maintenance rule:** any change to app behavior must update this file in the
> same commit. If code and this file disagree, the file wins as the *intent* —
> fix the code or the file, never leave the gap open.

---

## 1. Product

An interactive "Tinder" for **anything you can name**: suggestions, ideas,
lists — one item at a time, like or reject. R7 (D86) made the app fully
generic: there are no data families and no swipe categories anymore — one
item model for every topic. Items that were swiped land in the block-list
(the "Swiped items" panel); liked items additionally land in the saved list
("liked"). Everything is persisted in the **browser's IndexedDB** — the app
is browser-only; the server is purely static (R5 — it serves the built app
and nothing else).

Content is organized into **groups**: a group is a free-form `key` the agent
chose (a person slug, a topic, a URL) plus its pool sections and an optional
one-line note (`groupContext`, D75). Groups live side by side in one generic
space; the picker switches between them when more than one carries data.

The whole app speaks **English only** (D89) — there is no second language to
pick. The 🃏 identity stays (title/favicon "swipe-anything").

**Browser support: Safari (WebKit) and Chrome (Chromium).** The app-facing
e2e specs run in both engines — localStorage persistence, pointer-driven
swipes and the WebGL stage must behave identically (§8).

## 2. Session start & group selection

1. Opening the app shows the **start screen** (modal, owns the keyboard;
   focus lands on the dialog). While the boot check is in flight it shows
   the logo only. **Auto-dismiss (N2):** as soon as data exists — ANY
   item pool (current, suggested, liked) carries an item under any key
   (D95) — the screen dismisses itself at boot and the app loads the
   remembered group directly. No tile
   click, no category select: those are gone with the categories (D86).
   While the dialog is up the rest of the app is `inert` (no focus, no AT
   exposure), so Tab cannot escape to background controls.
2. The remembered group (`localStorage 'swipe-group'`) continues the
   session. The pre-R7 keys (`swipe-mode`, `swipe-mtg-deck`,
   `swipe-geschenke-person`) are removed once at module init — they point
   at data the R7 upgrade cleared anyway (N6). `swipe-sound-muted` is
   untouched (N5).
3. The stored group is honoured only when it actually carries data (present
   among the loaded picker candidates); otherwise the app falls back to a
   key that does — a stale or emptied selection never leaves the session
   without a pool.
4. While the modal/menu owns keys, global shortcuts are suppressed.
5. **First visit / empty start** (D73): the app ships with NO seed — a
   fresh browser starts with empty pools, so the how-to card is the normal
   start state until a group is filled. When NO item pool (`current`,
   `suggested`, `liked`) carries an item under any key (D95), the start
   screen shows the how-to card: wider than a card, centred, app-like
   paper styling, not swipable, and a ring surface for the cursor ring.
   The card is English (D89) and carries the **fill flow inline**
   (R2b-3) as three numbered steps — **1** copy the
   agent guide (the `/agent.md` content) to the clipboard (the discovery
   channel, D69, in one click), **2** describe what to swipe to ANY AI
   assistant (ChatGPT, Claude, … — no particular tool assumed), **3**
   paste the agent's response below (§6 item 4 — the step copy stays
   short on purpose, D108); the copy-instructions button sits below
   the steps,
   centred on its own line above the field (D93 — inside step 1 it
   cramped the step text's spacing) — beside it on the same line the
   **Ask ChatGPT ghost twin** (D98/D99): one click copies the new-group
   prompt (the guide + the fresh-group ask, D99) and opens chatgpt.com in
   a new tab; clipboard-first, no `?q=` — the guide busts the URL ceiling.
   **The paste alone triggers the
   import** — no separate click; validation is the import's own
   contract-4 check
   (required fields, a group key; an empty items list never creates a key,
   M1). The Add button is **not shown while the field is empty**
   (paste-only UX); it appears once the field carries content —
   typed input, or a rejected paste keeping its retry path. A successful import
   dismisses the start screen and lands on the imported pool (design §4.3);
   a rejected or no-op paste keeps the card and reports inline in a
   persistent `role=status` region. The condition is a **reactive
   derivation from the real pools** (design §4.3): computed at boot and
   refreshed after every successful paste import and delete — not a
   one-shot flag. The start screen survives boot errors: a broken
   remembered group never blocks reaching a healthy one (the error overlay
   only appears once the user is inside the app). A wipe-all (D85)
   reopens the screen with the how-to card; swiping everything away does
   NOT — the pools still carry the history, so the drained state (§3
   item 6) is the last stand (D95). The app becomes usable once a pool
   is filled through the paste contract.
6. **Storage gate** (R4, D84): before the app boots, a pre-boot check
   verifies the browser can actually persist — a strict localStorage probe
   (private modes throw) and the real database open raced against a ~5 s
   timeout (covers a missing `indexedDB`, an upgrade blocked by a stale
   tab, and hangs). On failure a full-screen card replaces the app
   (English, D89): allow site data, close other tabs, and one recovery
   action — retry, which reloads and re-runs the gate. The card has no
   data-layer dependency; the app is never booted into a silently broken
   state.

## 3. Swipe session

1. The stack shows one item at a time — the items waiting behind stay
   hidden while the current item is there; a swipe makes the next one the
   top card, and its rise out of the pile is the reveal. Drag with tilt and
   direction badges (LIKE/NOPE, English). The idle hover tilt turns the
   card's face towards the cursor: the edge nearest the pointer tips away
   from the viewer (point up → top edge back, point right → right edge
   back, …). The tilt eases back to flat when the pointer leaves the card
   (it never freezes at the last angle). The card art reaches its rounded
   corners (no white paper ring — it read as a bright rim against dark
   frames and water), and the pointer-following sheen fades out before the
   card edge.
2. **Decide**: drag right, like-button, `→`; drag left, reject-button,
   `←`. Buttons carry line icons (heart / x), not emojis. A cancelled drag
   (`pointercancel`, e.g. the system steals the touch) snaps the card back
   without a decision.
3. Bookkeeping on decide (the generic rule, D86): the item leaves
   `current`, enters `suggested`; on like it additionally enters `liked`
   (suggested ⊇ liked). The three sections are written in ONE IndexedDB
   transaction — they commit together or not at all. A failed write raises
   a toast (`saveFailed`) and the transaction rolls back — a failed
   progress save never prunes `current`, the card falls back to the pool
   instead of being lost; a full browser storage gets a dedicated hint
   (`saveFailedQuota`). The UI never silently loses state.
4. **Undo** (button / undo icon): transfers the last decided item back into
   `current` and removes it from `suggested`/`liked` (by item identity —
   undoing one same-name item never removes the other's bookkeeping);
   toast confirms, or "nothing to undo" when the session is fresh.
5. **Progress**: `n / m items` label + progress bar (the bar's accessible
   name is "Swipe progress" — the visible label stays the count).
6. **Empty state** when the pool is exhausted: title "All done" + the
   group item count — `X liked · Y rejected` (N13: the meta-based summary
   variants are gone with the families; every group shows the same
   count) — and the hint pointing at the fill path (ask the agent for a
   new JSON payload and paste it into the app, §6 item 4; no reload,
   R2c). The state carries exactly one button — the **refill entry**
   ("Add more — paste JSON") opening the paste dialog's append frame:
   the fill path made one click instead of a hunt for the topbar icon.
   The dialog ALSO opens BY ITSELF (D105): once the empty state is up
   and one fly-off (FLY_MS) has settled, the append frame appears
   without a click — the button stays as the manual path, and a manual
   Escape close does NOT re-arm the auto-open. There is still **no
   restart button** (N13): nothing in the empty state wipes or resets.
   The start screen stays dismissed in this state (§2 item 5, D95): the
   pools carry the swiped history, so the how-to card — the fresh-start
   surface, shown only while NO pool carries an item — keeps its distance.
7. **Zoom**: `Space` (or the card) opens the zoom overlay with the full
   item text plus the item's price when set (D86 — where the old
   Scryfall price sat, N13); a broken image URL degrades to the 🃏
   fallback, never a broken-image icon (REQUIREMENTS §4 item 2). `←`/`→`
   decide while zoomed and advance; `Escape` or backdrop click closes.
   `Space` defers to native activation when a *visible* interactive
   element has focus (keyboard users must be able to press the focused
   control); a hidden leftover focus does not block the zoom. The open
   overlay is modal-like: the shell behind it is `inert`, so Tab stays
   inside the overlay.
8. **Hover preview**: hovering a row in the liked/suggested panels previews
   the item's own image above the current card when it carries one (D88);
   rows without an image show no preview, and a broken image URL hides the
   preview the same way — the error fallback covers zoom and preview alike.
   Clicking a row copies its name in the D91 format (toast
   `copiedOne`). The copy action is visible: a copy icon fades into the
   row on hover/focus, and the row's accessible name announces it
   ("Copy: <name>"). Rows are focusable (`role="button"`) and
   Enter/Space copy like a click.
9. **Panels**: the liked panel ("Liked items") and the swiped panel
   ("Swiped items" — it holds EVERYTHING swiped, suggested ⊇ liked, so
   the name says what the list is; the history glyph marks it as past
   activity, not a rejection) open from the topbar (icon buttons tagged
   `data-panel="liked|suggested"`), show counters, can copy the full
   list — the foot buttons name their list ("Copy liked list" / "Copy
   swiped list") because the panels sit side by side — D91 format: one
   bare `<name>` per line, no prefix; clipboard failure falls back to a
   manual-copy toast. Above the [Copy | Close] pair the foot also carries
   a full-width **Ask ChatGPT** ghost row (D98) — the same jump: copies a
   prompt of this panel's D91 names + the active group key and opens
   chatgpt.com in a new tab. It stands down while the list is empty, in
   parity with Copy (an anchor has no `disabled` attribute —
   aria-disabled + a click block stand in). Each anchor carries
   `data-chatgpt="liked|suggested"` — the e2e hook pinning which variant
   the foot emits (the start card's twin carries `data-chatgpt="start"`,
   §2 item 5). Rows carry the generic 🃏
   glyph.
10. **Picker** (D87): switch the active group from the loaded keys. The
    chip shows the group key as its label, the group note as a meta stub
    (~60 characters + ellipsis, empty when unset) and an initials avatar —
    the first letter of the first alphanumeric word of the key (a URL key
    like `https://…` degrades to `H`, accepted — the key itself stays
    visible as the label). Selection persisted (see §2). The button only
    renders while there is more than one candidate — a single filled group
    (the common agent case) shows no picker at all. The menu additionally
    carries a «New group» entry (D80c) that opens the paste dialog in its
    create-group frame; since the button stays hidden for a single group,
    the topbar paste entry remains the way to the second group.
11. **Keyboard**: `←`/`→` decide, `Space` zoom (focus caveat: §3.7),
    `Escape` closes zoom/panels/picker/overlay.
12. **Copy toast** after copying: count of copied items (English).
13. **Hover tick**: entering a clickable item — every button, the panel
    rows, and the Ask-ChatGPT anchors (D98) — plays a short, quiet tick:
    a synthesized white-noise burst
    modelled on the reference site's measured hover sound (~10 ms, peak
    ~0.08), then softened by user feedback (lower peak, rounded attack,
    5 kHz low-pass; no audio files). Rate-limited and deduplicated per
    element; silent while the pointer is held or within 150 ms after
    release (drags never tick). The topbar sound button mutes/unmutes it
    (persisted in localStorage, key untouched by R7 — N5). Silent until
    the first user gesture, per browser autoplay policy.
14. **Paste modal (the fill entry)**: the topbar paste entry (D65 — the
    plus glyph, the universal add symbol, D93) opens a dialog where the
    user pastes the agent's JSON payload (§6 item 4); the picker menu's
    «New group» entry (D80c) opens the same dialog in a create-group
    frame — its own title and hint, the payload handling identical —
    while the topbar entry keeps the append frame. The start
    card does NOT open this modal — it fills inline (§2 item 5, R2b-3);
    the modal is the in-app top-bar entry once a group exists. Modal
    conventions like the start screen/zoom: `role=dialog` + `aria-modal`,
    focus lands in the textarea, Tab cycles inside, Escape or a backdrop
    click closes — focus
    returns to the trigger (the topbar paste button, or the picker chip
    when the entry opened the dialog) — the shell behind turns inert,
    global shortcuts stand down (§2 item 4). Strings are the single
    English table (D89). A SUCCESSFUL import auto-closes the dialog
    (D106): the cards appearing on the stack are the feedback — no
    result line, no batch dwell (the batch-era "clears the textarea for
    the next paste" convention dies with it, §6 item 4). The dialog stays
    open only where the user must fix or retry, and the outcome reports
    inline in a persistent `role=status` live region: no-ops and errors —
    "Added: N[, skipped: M]" gains " — N already swiped, staying out of
    the current pool" when the payload re-sends swiped items (§6 item
    4); errors keep the text for fixing and map the §6 item 4 codes to
    English strings. The drained state opens the dialog by itself (D105,
    §3 item 6). While an import is queued/running the dialog locks its close — a second
    concurrent import cannot be started from the UI. The action row
    carries the **Ask ChatGPT** jump (D98/D101/D102; delayed navigation
    D104) — per frame: the
    create-group frame emits the fresh-group prompt (D99); the append
    frame never stands down — without an active group it emits the
    fresh-group ask, an exhausted pool emits the drained prompt (the
    group's swiped + liked items plus the orientation hint), otherwise
    the active group's context (D101). On a successful jump the dialog
    **delays the tab switch behind the toast's progress bar** (D104): the
    toast carries the hand-off copy ("Prompt copied — paste into ChatGPT
    and tell it what you'd like to swipe") and its fill bar runs for
    ~2 s (JUMP_DELAY_MS) before the tab opens — the switch is perceived,
    not skimmed over. A re-click during the delay is ignored (one click
    produces one tab); a pending jump outlives the dialog close (the
    intent was the jump, not the dialog). A failed copy navigates
    nowhere — the toast degrades honestly instead. The panel foots and
    the start card stay one-click native (their anchors carry no bar).
    The Export button (D100) is gone —
    the brief stays a pure topbar copy
    (item 15). The visible close button sits at the card's top-right
    corner (D101), like the zoom overlay's exit.
15. **Brief button (the read-back entry)**: next to the paste entry (D65)
    the topbar carries the brief button (§6 item 5) — one click copies the
    active group's Agenten-Brief to the clipboard. Its glyph is the share
    icon (an arrow up out of the tray) — the read-back direction to the
    agent (D92). Its title
    and aria-label name the action first ("Share with your agent") and
    carry the privacy note (D59 — the user shares actively); it is
    disabled while the app is loading or mid fly-off (M7) and absent
    without an active group — the start card carries no brief entry.
16. **Data dialog (the delete surface)**: the topbar data icon (D16/D85)
    opens the app's only deletion UI — **three operations** (the category
    wipe is gone with the categories, D86), each behind its own
    confirmation: delete the current group (every section of it), reset
    the active group's swipe progress (the swiped items move back into its
    pool), delete everything (every group — the app returns to the
    first-visit how-to, D85). The confirmation shows the pre-delete counts
    (an advisory preview — when it cannot run, the confirmation simply
    omits them; the task's own outcome reports the true numbers); deletes
    are permanent, there is no undo, and the hint says so before the first
    click. Modal conventions like the paste dialog (item 14) with two
    twists: focus lands on the first action and the confirm step on
    *Cancel* — never on a destructive button — and the strings are the
    single English table (D89). The data button stands down while the app
    is loading or mid fly-off (M7, like the brief button); while a delete
    is queued/running the dialog locks its close (K2.5). A delete that
    empties what is on screen — or the wipe-all — hands the session to the
    start screen (how-to when every pool is empty) and closes the dialog.
17. **Expanding topbar buttons (D94)**: five icon buttons — the paste
    entry (item 14), the brief button (item 15), the data button
    (item 16) and the two panel toggles (item 9) — reveal a short label
    on hover ("Add", "Export", "Delete", "Show swiped", "Show Liked"):
    the glyph dissolves while the label unrolls and the button grows
    from its 40px circle into a pill. The glyph melts before the label
    starts unrolling, and on exit it re-materialises only after the
    label has collapsed — the pill's width only ever equals its
    content, in either direction (D96 follow-up). The pill swells
    symmetrically around its glyph (D96): the progress display narrows
    by half the growth — the space on the button's left comes out of
    the bar — and the other half nudges the right-hand neighbours
    along into the row's free glass on wide viewports; on cramped
    viewports the progress bar keeps yielding first through flex
    shrink. The label is decorative (`aria-hidden`) — the button's
    accessible name stays its full title. Disabled buttons (brief/data
    while busy, M7) do not expand — and stop yielding the moment they
    stand down. The sound button and the picker stay plain glyphs. The
    count is an invariant — exactly five: the brief stays a pure copy
    (D98 puts its jump on the start card and the panel foots, not here).

## 4. Data & pool rules

1. Data lives in the **browser's IndexedDB** (database `swipe-anything`,
   schema v4): a `sections` store — one record per `app|groups|<section>`
   holding a key→value map — and a single `state` record with the schema
   version. The section vocabulary is `current`, `suggested`, `liked` and
   `groupContext` (the group note, D75). **No seed import (D73):** the app
   ships with empty pools — a fresh browser starts on the how-to card
   (§2 item 5) and every group is filled through the paste contract.
   The former `assets` store (dormant since D74) and the `cardCache` store
   (Scryfall lookups, R5) were dropped in R7 Phase A (D88): schema v3.
   **R7 is a deliberate fresh start (D90/N12): the v4 upgrade CLEARS every
   old sections/state record — the family-shaped data (mtg/geschenke keys,
   deck/given/meta sections) does not map onto the generic group space and
   is not migrated. Updating the app empties the browser's data.** This is
   documented data loss, not a bug — the README says so too. Schemas: see
   README §Data.
2. **Generic item model (D86)**: an item is an object — `name` (required;
   the display text and the identity fallback), and the optional `id` (the
   dedup key), `description`, `image` (http(s) URL), `tags` (max 5) and
   `price` (free-form string). The field whitelist is exhaustive — unknown
   fields never reach the model (the data layer strips them). The
   **groupContext** note (D75) is a short per-group description stored in
   its own section, keyed like the pools; the paste import writes it
   (preserve-if-absent), the agent brief reads it, the picker shows a stub
   of it. `image` renders with `referrerpolicy="no-referrer"`; on the
   stage card face a URL that fails to load (blocked mixed content, dead
   link) degrades to the 🃏 medallion — never a broken-image icon; the
   zoom and the hover-preview carry the same fallback. The card face
   renders what is present — `description` as text, `image` as a
   full-bleed cover that fills the card with the text riding on top of
   it over a scrim (D93), `tags` as chips under the description, `price`
   in its own line — and degrades gracefully when a field is absent.
   Third-party images are a tracking surface (noted in the agent docs, R2a-4).
3. **Pool** = `current[key]` − `suggested[key]` (liked items stay in
   suggested, so the subtraction covers both). Exclusion matches by item
   identity — `itemIdentity`: the `id` with a name fallback, compared
   trim-and-lowercase (D86: same-name items with distinct ids stay
   distinct) — and suppresses every copy of an excluded identity;
   duplicates stay distinct only among the surviving entries, and decide()
   removes the exact swiped entry by index (hand-edited duplicates must
   not lose copies). The former deck/given subtraction is gone (D60
   supersession, §9): the agent tracks exclusions itself from the brief.
4. Filling a group: the agent produces a contract-4 payload (agent.md) and
   the user pastes it (§6 item 4) — a new key registers with the import
   (empty items register nothing). Suggestions are crafted by the LLM
   agent; the app is topic-free. The former `scripts/` tooling (load-deck,
   add-person, start-collection, build-pool) is gone (D24, R2c): it wrote
   the server's `data/` files, which the app never reads.
5. **Item images**: an item may carry a direct image URL (`image`,
   http(s)) — stage, zoom and the panel hover-preview render it; an item
   without one shows the fallback face (🃏 medallion). There is NO
   external card-data lookup: the Scryfall integration is gone (R7
   Phase A, D88) — agents resolve images with their own tools and deliver
   them through the paste contract (§6).

## 5. 3D stage (shared by all groups)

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
   wrappers keep the water ring. The start-screen overlay is a surface, not
   a wrapper: the water ring showing through its backdrop reads as an
   oversized, jittering ring near the viewport edges (user-reported bug), so
   the whole modal suppresses the 3D ring — but the flat twin rides only the
   how-to card, not the dark backdrop beside it (user ask): over that margin
   both rings stay hidden. New UI inherits the surface rule automatically —
   only pure-layout containers are listed as wrappers in `isRingSurface`
   (`src/app/ui/ring-surfaces.ts`); the twin's exclusions (the card, the
   start-screen backdrop) are deliberate and live in `isTwinSurface`. The
   card is never outlined.
4. Camera parallax follows the pointer; when WebGL is unavailable the scene
   degrades gracefully: the canvas hides, `html[data-scene="unavailable"]`
   flags it, and the app continues — the degradation is never silent (§8).
5. Mobile layout: the stage and UI adapt to small viewports.

## 6. Agent interface (local agents, background)

> **R5 — the server is purely static.** Everything below is the
> browser-side contract: the agent writes a JSON payload the user pastes
> into the app (filling, item 4), and the app builds a self-contained
> **Agenten-Brief** the user hands back to the agent (read-back, item 5).
> The legacy HTTP contract (manifest, POST filling, image upload, export,
> management routes, test reset) is gone with the server's data layer;
> the earlier CDP sketch (`window.agentImport` / `window.agentExport`)
> was superseded by the paste/brief pivot (D56–D72) before that.

1. **Self-describing**: the served HTML links the agent guide via
   `<meta name="swipe-agent" content="/agent.md">` — a static build copy
   of `agent.md` at the repo root, the contract-4 source of truth whose
   same text the Agenten-Brief embeds (R2b). The meta marker is a fragile
   fallback (D76b — page-source readers may never see custom meta tags);
   the real discovery path is the user handing the agent the guide or the
   brief.
2. **Persistence**: the app's pools and swipe results live in the
   browser's IndexedDB (§4.1) and survive browser sessions and reloads.
   **Clearing browser data is DEFINITIVE data loss (D4):** site-data
   deletion, eviction under storage pressure, "delete cookies and site
   data when you close all windows" settings and profile switches all
   wipe the database with no server copy and no restore path — the agent
   simply refills afterwards. The app best-effort requests persistent
   storage (`navigator.storage.persist()`); a denied request only means
   the documented eviction risk stays. **Multi-tab:** last write wins —
   each tab writes its whole section record from the state it loaded, so
   a stale tab can clobber a newer one; a tab whose database version is
   superseded closes its connection instead of deadlocking the upgrade.
3. **User-facing surface**: the deliberate agent-facing surface is the
   paste entry — a user-operated dialog (topbar button D65, §3.14)
   carrying the agent's payload; the start card fills inline with the same
   contract (§2 item 5, R2b-3). The paste contract is fill-only: the agent
   has no delete path (D9) — deletion is a user operation through the
   in-app data dialog (§3.16, D16/D85): delete the current group, reset
   progress or delete everything, each behind its own confirmation. The
   only other deletion stays the browser-wide data wipe (D4). Beyond these,
   no agent machinery in the UI. User-facing copy stays jargon-free
   (D92): contract mechanics — version numbers, internal field names
   like `groupContext`, the word "pool" — never surface; the format
   errors name the remedy in plain words (the forbidden-fields text
   keeps the five field names per N11, framed as an older version's
   leftovers).
4. **Paste import (contract 4 — the browser fill path)**: an agent
   produces a JSON payload — `{ contract: 4, key, items, groupContext? }`
   — the user pastes into the app; it is validated, merged append-only and
   revealed **live, with no reload** (D61). `contract: 4` is mandatory;
   `key` must be non-empty after trim (trailing slashes stripped,
   prototype-chain names rejected). `family`, `feature`, `deck`, `given`
   and `meta` are **forbidden** (N11 — one rejection code for all five:
   contract-3 relics and human/privacy-protected data, D60/D75) — their
   presence rejects the payload, so a blind paste can never smuggle
   protected data in. Validation fails fast, in order, writing nothing:
   byte cap **before** parse → tolerant JSON extraction (fences/prose,
   escape-aware, work-budgeted so a brace-heavy 1 MB paste errors instead
   of freezing the tab) → object → contract → forbidden fields → key →
   items array → per-item normalization. Items follow the D86 model (§4.2;
   `name` required); bad items drop and count as "skipped". Merge appends
   to `current[key]`, dedup by item identity (`id`, name fallback — D86)
   against `current[key]` only — suggested/liked untouched (a re-sent
   swiped item lands in `current[key]` but stays out of the session,
   and the result names it) — first wins in-payload too, existing
   order preserved; empty `items` registers no
   key and no ghost `groupContext` entry (M1). `groupContext` (D75) is an
   optional group note: absent preserves the stored value, present
   overwrites it; it lives in the `groupContext` section (§4.1) and the
   agent brief reads it. Caps (D76): ≤ 1 MB raw, ≤ 500 items, image URL
   ≤ 2 KB (field drop). Failures return locale-neutral codes (`busy`,
   `too-large`, `invalid-json`, `invalid-payload`, `forbidden-fields`,
   `storage-failed`), mapped to English strings (§3.14; D89). Post-import
   the merge commits in ONE IndexedDB transaction and mirrors into live
   state in the same task (a later swipe can't clobber it), then the view
   switches to the imported key. Swipes/undo stand down while an import is
   queued/running and an import is refused (`busy`) during a fly-off or
   load, sequencing the read-modify-write cycles (D40); a group switch
   mid-import stands the reveal down (the commit still lands in IDB). A
   successful import closes the paste dialog instantly (D106, §3 item
   14) — the revealed cards are the feedback; the dialog stays open only
   for the no-op/error paths. Two concurrent imports serialize on the
   queue; the second's key guard
   cannot tell "user switched" from "first import revealed" (both leave
   the key ≠ the enqueue-time one), so it commits without pulling its
   merge into the active view — items surface on the next load/switch.
   Data stays safe; the paste modal sidesteps this: it locks its close
   while an import is queued/running (§3.14), so a second concurrent
   import cannot be started from the UI.
5. **Agent brief (contract 4 — the browser read-back path)**: the output
   half of the pivot (D59–D72; R7 drops the family fields, D60
   supersession): one action copies a self-contained JSON document to the
   clipboard — `{ contract: 4, key, groupContext, instructions, unswiped,
   swiped, liked, disliked }`, in that field order. `instructions` is the
   full agent guide: the SSOT constant of §6 item 1, byte-identical.
   `groupContext` is the `groupContext` section's note for the key — null
   when unset (D75, §4.1). The four lists compute from the live signals of
   the active group: unswiped = current − suggested − liked (buildPool,
   item identity); swiped = suggested ∪ liked (identity-deduped); liked =
   liked; disliked = suggested − liked. Identity-less items drop from
   unswiped/swiped/disliked and stay raw in liked (F8 edge). Items leave
   in contract-4 shape: projected onto the D86 whitelist (no unknown
   fields). The agent tracks exclusions itself from these lists — there
   is no deck/given dedup basis anymore (D60 supersession, §9). Privacy
   (D59): the group note is user-written free text the user shares
   deliberately; nothing structured rides along. Clipboard serialization
   is 2-space indented; a refused clipboard reuses the copy-failed toast.

## 7. Non-goals

- No accounts, no cloud — a static file server plus the browser; the app
  makes no external requests of its own (R7 Phase A, D88 — Scryfall gone;
  the only network use is image URLs items carry themselves, §4 item 5).
- No in-app LLM integration — agents fill the pools through the documented
  contract (§6 — the paste-import contract is the filling path); the app
  never calls a model.
- No item editing in the app (read & decide tool).

## 8. Verification seams

- **Unit (Vitest)**: `test/core`, `test/data`, `test/i18n` — pool, session
  machine, generic bookkeeping, copy formats, generic adapter/storage, the
  paste contract, the ChatGPT prompt composer (D98/D99 — guide identity,
  the three variants, active-group scope), the delayed jump's
  progress-bar flag and its delay/toast-lifetime coupling pin (D104),
  the delete core, the string
  tables, the storage gate's
  failure matrix (probe throw, open reject/hang/sync-throw, warm
  connection).
- **E2E (Playwright)**: swipe flows, start-screen gating (how-to +
  auto-dismiss), zoom, panels, copy, the Ask-ChatGPT jump (D98/D99 — link
  shape, start prompt, active-group privacy, clipboard-failure degrade,
  empty-list stand-down, keyboard Enter, the five-pill topbar guard), the
  delayed navigation + progress bar (D104 — the bar during the delay, the
  ~2 s popup, the re-click guard, the close-mid-delay jump, the
  popup-block fallback);
  chatgpt.com is aborted per route, the suite stays hermetic),
  picker/group switching, delete
  operations, empty state (the drained state's self-opening refill
  dialog, D105; the success auto-close, D106), the storage-gate card
  (shadowed storage, both engines), the stage lifecycle (canvas renders
  in both engines, or a
  WebGL failure is flagged explicitly via `html[data-scene="unavailable"]`)
  — against `serve.mjs` + built app. App-facing specs run against the
  **browser-local IndexedDB**: every test gets a fresh context (fresh
  database — the app starts empty, D73), pools are injected and wiped
  through the IDB helpers (`injectPool` / `clearPools` / `readSection`;
  `openApp` injects the fixture groups so content-dependent premises
  hold). The app makes no external requests of its own (R7 Phase A, D88 —
  Scryfall gone); specs that inject image URLs answer them per route, so
  the suite stays hermetic. The specs run in parallel in **both supported
  engines** (Chromium and WebKit): localStorage persistence across
  reloads, pointer-driven swipes and the stage must behave identically.
  WebKit cannot grant `clipboard-write` (its per-page permission path
  knows `clipboard-read` only) and refuses clipboard read-back — the copy
  tests capture the app's `writeText` there instead of reading the real
  clipboard.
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
  `npm run test:e2e` — all must pass before pushing. **Docs-only
  exception**: a change confined to Markdown that no build consumes
  (README.md, REQUIREMENTS.md, `.agents/skills/`) run the first three as
  a sanity check and skip `test:e2e` (the image build consumes none of
  them either); the commit message must name the exception explicitly.
  `agent.md` is a build input (generator → bundled constant, served copy)
  — changes there are never docs-only.

## 9. Decision records (R7)

R7 replaces the family model with one generic item model (D86–D91). The
D-tag bookkeeping: the D1–D85 decision log was retired with R6 (the
browser-only pivot); the tags below are the R7 additions. Supersessions
of retired tags are listed where they land.

- **D86 — Generic item model.** One item shape for every topic: an object
  with `name` (required) plus the optional whitelist `id`, `description`,
  `image`, `tags`, `price`. Every swipe → `suggested`; like additionally →
  `liked`. Dedup/pool by item identity (`id`, name fallback;
  trim-and-lowercase). Supersedes the family split (D30-era categories,
  the MTG string model and the D74 object model) and the `MODES`
  registry.
- **D87 — Groups stay.** Content is organized in groups keyed by a
  free-form `key`; the picker (label = key, meta = groupContext stub,
  initials = first alphanumeric word's first letter) switches between
  them; the active key persists as `swipe-group`.
- **D88 — Scryfall completely out** (Phase A, shipped): the app makes no
  card-data lookups; an item's own `image` URL is the only image path.
- **D89 — English only.** The de/en string tables and the `*ForLang`
  pickers are gone; one English table for every surface (app strings,
  how-to, storage gate, paste modal, data dialog). The 🃏 identity stays.
- **D90 — Fresh start, no migration.** The v4 DB upgrade clears every old
  record instead of mapping family-shaped data onto the generic space
  (N12 — the update empties the browser's data; documented data loss,
  README + REQUIREMENTS say so). The legacy localStorage keys are removed
  at module init (N6); `swipe-sound-muted` survives (N5).
- **D91 — Copy format.** One bare `<name>` per line — no prefix, no
  quotes; whitespace-only names drop out.

Supersessions of retired tags (bookkeeping): D74 (geschenke object model)
→ D86 (the generic model absorbs it); D58 (image handling) → D86/D88;
D30 (family split) → retired, families are gone; D60 (deck/given dedup
basis) → retired, the agent tracks exclusions itself from the brief;
D75 (groupContext) → **stays** (the group note is the only description
channel).

## 10. Decision records (post-R7)

- **D92 — Clarity pass.** Three UX review findings (onboarding, everyday
  use, mental model) consolidated into one user-delegated pass:
  plain-language copy (no contract jargon; the format errors name the
  remedy), directional icons (import = into the app, share = out to the
  agent, history = swiped items), the fill flow as three numbered steps
  (§2 item 5), the «Swiped items» panel + per-list copy labels (§3 item
  9), the row copy affordance + accessible name (§3 item 8), the empty
  state's refill entry (§3 item 6) and the progress bar's accessible
  name (§3 item 5).
- **D93 — UI polish (user instructions).** Three fixes in one pass: the
  copy-instructions button moves below the numbered steps, centred on its
  own line above the JSON field (§2 item 5); a live item image goes
  full-bleed — the photo fills the card and the text rides on top of it
  over a scrim, the medallion layout stays the fallback (§4 items 2/5);
  the topbar fill entry gets the plus glyph, the universal add symbol
  (§3 item 14 — supersedes D92's import glyph there; share/history stay).
- **D94 — Expanding topbar buttons (user instructions).** Five topbar
  icon buttons — paste, brief, data and the two panel toggles — reveal a
  short label on hover ("Add", "Export", "Delete", "Show swiped",
  "Show Liked"): the glyph dissolves (width → 0, fade, slight rotate)
  while the label unrolls (as originally built — D96 re-sequenced the
  two), and the button grows from its 40px circle
  into a pill (§3 item 17). The action row packs from the left with free
  glass to its right, so the growth nudges the right-hand neighbours
  along instead of compressing the bar — superseded by D96: the growth
  is symmetric around the glyph and the bar yields the left half. The
  labels are decorative (aria-hidden); each button's accessible name
  stays its full title. The sound button and the picker stay plain
  glyphs.
- **D95 — The how-to card keeps its distance (user bug report).** The
  first-visit condition was derived from the `current` pool only: swiping
  everything away drained it and the next load brought the card back even
  though suggested/liked carried the history. The card is now due only when
  NO item pool carries an item (§2 item 5) — after a full swipe the app
  stays on its drained state (§3 item 6) until a wipe-all (D85) empties
  every pool. The check reads one readonly snapshot of all three pools
  (readSections); the reactive-derivation discipline (§4.3) is unchanged.
- **D96 — Symmetric hover growth (user instructions).** The hover pill
  grew to the right only, pushing the right-hand neighbours by the whole
  growth. It now swells half to each side of its glyph (§3 item 17): the
  topbar measures the hovered label's width and exposes half the growth
  as a yield the progress display narrows by in lockstep — the pill's
  left edge lands in the width the bar just gave up. The yield is gated
  to an enabled expandable button under the pointer (a button disabled
  mid-hover collapses and yields at once); on cramped viewports the bar
  still yields first through flex shrink. A follow-up in the same pass
  re-timed the morph: the glyph dissolves first and the unroll + yield
  start once it has nearly melted, so the pill's width never overshoots
  its content width (measured peak within ~0.5px of final on every
  label — the residual is the glyph's last half-pixel) — in both
  directions: on exit the label collapses first and the glyph
  re-materialises only after it has. A second follow-up aimed the
  unroll at the label's measured content width instead of the 7rem cap:
  the topbar publishes each label's measured width per pill, so the pill
  grows toward its own content across the whole unroll and finishes
  exactly when the bar finishes yielding (same duration + delay) — a
  hover handoff between pills stays smooth, with no overshoot-and-settle
  swing of the right-hand neighbours; the cap stays the ceiling. The
  same pass compressed the morph envelope (dissolve 0.18s, unroll 0.18s
  after a 0.12s delay — settling inside 0.3s) so a quick hover handoff
  does not stack two width waves into visible Unruhe.
- **D98 — Ask-ChatGPT jump (user instructions).** Wherever text is copied
  for an agent there is an **Ask ChatGPT** affordance: the click copies a
  composed prompt to the clipboard AND the anchor's native navigation
  opens `https://chatgpt.com/` in a new tab (`target="_blank"
  rel="noopener"`; no `?q=` — the ~6.8 kB guide busts the URL ceiling, so
  the prompt always rides the clipboard). Three placements: the start
  card's ghost twin (§2 item 5 — the new-group prompt, D99) and the liked
  / swiped panel foots (prompt = guide + active group key + that panel's
  D91 names under a heading). The composer obeys four prompt rules,
  defined here — the P-prefix keeps them distinct from the R-numbered
  hard requirements: **P1** the agent guide rides byte-for-byte (the
  constant is the SSOT, `agent.md` is generated from it); **P2** only the
  active group's key and items ride along — another group's items, key or
  note can never reach the prompt; **P3** the group note stays brief-only
  and never appears in a jump prompt; **P4** the new-group variant (D99)
  carries no item section. The panel foot anchor stands down while its
  list is empty, in parity with Copy — an anchor has no `disabled`
  attribute, so aria-disabled + a click block stand in. Brief/export
  stays a pure copy: no sixth topbar pill (§3 item 17 guards the count).
  The label is "Ask ChatGPT"; the copy-instructions label stays
  assistant-agnostic (step 2 assumes ANY assistant). Success toast:
  "Prompt copied — paste it into ChatGPT" (superseded by D104: "Prompt
  copied — paste into ChatGPT and tell it what you'd like to swipe");
  a clipboard failure degrades honestly ("Copy failed — please copy
  manually") — the panel anchors still open their tab natively, while the
  fill dialog's delayed navigation never fires (D104). The composer is pure composition in `src/app/data/chat-prompt.ts`
  (data layer, next to `brief.ts`; `core/` never imports from `data/`),
  and the agent-facing framing texts live there as constants —
  deliberately out of `strings.ts` (D89's table is the user-visible
  surface).
- **D99 — A new group is its own decision (user instructions).** Starting
  a fresh group is a separate, active decision from the panel jumps — not
  a mode on the same button. The start card's jump is the only entry of
  the new-group prompt: the guide + a fresh-group ask ("propose a fresh
  set of items from scratch"), with NO item section (P4 — the card only
  shows when nothing exists yet, so there is nothing to append). The
  panel foots never emit the new-group variant. The composer exposes the
  three variants (`new-group` / `liked` / `suggested`) as a pure
  function — a fourth (`group`) joined with D101; the variant choice
  lives in the caller (the data service's `jumpToChatGpt`).
- **D100 — The fill dialog carries the brief copy (user instructions —
  superseded by D101: the Export button is gone).**
  The Add-suggestions modal also offers the group's agent brief: an
  "Export" button in the action row hands the same self-contained document
  the topbar brief button copies (§3 item 15) to the clipboard — reuse of
  the data service's copy, no second composition, one toast confirms. It
  stands down without an active key (the topbar entry's key gate; no UI
  path opens the modal without a key, so the gate is defensive parity) and
  locks while an import is running, like its row neighbours. Both frames
  carry it: the brief describes the ACTIVE group in either frame — in the
  create-group frame the new group does not exist yet, so there is nothing
  of its own to hand over.
- **D101 — The fill dialog gets the jump and a corner close (user
  instructions).** The Add-suggestions modal (item 14) is reworked.
  **(a) D100 is reversed on the user's call** — the Export button is gone
  from the dialog; the brief stays a pure topbar copy (item 15), and the
  modal's `PASTE` strings lose `copyBriefButton`/`copyBriefTitle`.
  **(b) The dialog carries the Ask ChatGPT jump** (D98) in its action row,
  per frame: the create-group frame emits the fresh-group prompt (D99 —
  guide + ask, no item section, always live); the append frame emits the
  active group's context. The composer gains a fourth variant, `group`:
  guide + active group key + the group's CURRENT items under the group
  heading ("The group's items:") — the append frame's steering context, so
  the agent can propose more for THIS group. P1–P4 hold unchanged: P2
  scopes to one key's state, P3 keeps the group note brief-only. The
  append jump stands down without an active key or with an empty pool
  (aria-disabled + click block — parity with the panel foots, D98;
  superseded by D102: the append jump adapts instead); the
  jump does not lock while an import runs — it never touches the import
  pipeline. Same label/title as the other anchors ("Ask ChatGPT").
  **(c) Dismissal:** Escape AND a backdrop click close the dialog (the
  backdrop fills the screen under the card; the card sits above it). The
  visible close button moves to the card's top-right corner (like the zoom
  overlay's exit) and is first in DOM, so Shift+Tab from the textarea wraps
  straight to it; the focus trap gains the anchor as a focusable.
- **D102 — The append jump adapts, never stands down (user
  instructions).** D101's stand-down rule on the fill dialog's append
  frame (aria-disabled + click block without an active key or with an
  empty pool) is reversed: the append jump is always live and its variant
  adapts to the frame's state. **(a)** No active group → the fresh-group
  prompt (D99's ask — the user supplies the context by hand). **(b)**
  Active group with an exhausted pool → the drained prompt: the composer
  gains a fifth variant, `drained` — guide + active key + the exhaustion
  note + the group's SWIPED items (the block-list the agent must not
  repeat) + the liked subset under the liked heading, followed by the
  orientation hint (the liked items are the strongest signal — orient
  future suggestions toward them). The liked section and the hint appear
  only when the liked list is non-empty. **(c)** Active group with items
  → the group prompt, unchanged (D101). P1–P4 hold unchanged (P2: the
  drained prompt still carries ONE key's state; P3: the note stays
  brief-only). The panel foots keep their own empty-list rule — their
  lists are the panels', not the user's answer to the agent. The dialog's
  `PASTE` strings are unchanged (same label/title); the dead
  aria-disabled CSS on the jump is removed. The jump still does not lock
  while an import runs — it never touches the import pipeline.

## D103 — the fill dialog's jump confirms itself (sticky confirmation)

**Date:** 2026-12-16 · **Status:** superseded by D104 (reversed in full —
the perceived hand-off moved from the anchor to the toast's progress bar
+ the delayed navigation)

After a jump click the tab switches to ChatGPT and the user's eye leaves
the page — the fleeting toast (`jumpCopied`, 2400 ms) is the ONLY cue
that a prompt now sits in the clipboard, and it can be skimmed over. The
fill dialog's Ask ChatGPT anchor therefore flips itself into a **sticky
confirmation** after a successful jump (D103): it keeps the check glyph
(`STRINGS.askConfirmed` — "Prompt copied — switch to ChatGPT and paste",
the single English string table) with an accent-tinted confirmed style
until the dialog closes. The anchor stays a working anchor: clicking it
again re-copies and refreshes the confirmation; screen readers get a
conditional label ("Copy the prompt again — it is in the clipboard"); the
confirmation resets whenever the dialog reopens. Scope guards: **no**
panel-foot confirmation (their empty-list rule is a separate decision),
**no** tab-title marker, **no** clear-on-copy — a failed copy (clipboard
refuses, Pin 4) leaves the anchor untouched, and the confirmation never
goes stale inside a dialog lifetime because the other copy paths sit
behind the inert shell. `jumpToChatGpt`/`copyPrompt` now return whether
the prompt landed in the clipboard; only the fill dialog consumes that
signal.

## D104 — the delayed jump: the hand-off is perceived, not skimmed over

**Date:** 2026-12-16 · **Status:** live

**D103 is reversed in full (user instructions).** The sticky confirmation
is gone — no `askConfirmed` string, no check glyph, no `.confirmed`
style, no confirmation signal; the fill dialog's anchor is a plain idle
"Ask ChatGPT" anchor again. The reversal exists because the confirmation
marked the anchor AFTER the eye had already left for the tab. D104 moves
the perception into the moment of the switch itself.

**The dialog jump is delayed and the toast fills while it waits.** On a
successful jump the dialog's anchor no longer navigates natively: the
click copies (as before), the success toast appears carrying a **progress
bar** (`Toast.progressMs`, threaded through `showToast`/`copyPrompt`/
`jumpToChatGpt` and set ONLY on copy success), the bar fills over
`JUMP_DELAY_MS` (2000 ms — exported next to `TOAST_MS` in the data
service), and only then the tab opens (`window.open`, with a same-tab
`location.href` fallback when the popup is blocked). The toast copy is
retargeted to the hand-off instruction: `jumpCopied` = "Prompt copied —
paste into ChatGPT and tell it what you'd like to swipe" — one string,
shown by ALL jump toasts (panel and start-card included; their anchors
navigate natively at once and carry no bar). `TOAST_MS` (2400) stays
above the delay so the toast outlives the hand-off; a unit test pins
`JUMP_DELAY_MS < TOAST_MS` so the coupling cannot rot.

**Failure degrades honestly.** A refused clipboard means NO navigation in
the dialog — the plain `copyFailed` toast shows instead (no bar over a
tab that never opens); the boolean returns gate the delayed navigation.
The panel anchors still open their tab natively even on failure — their
native default action is independent of the copy result.

**The dialog's `window.open` drops `noopener` on purpose.** Both engines
return `null` even on success with `noopener`, so the return value cannot
distinguish a block from a success; without it the return (WindowProxy |
null) makes the fallback check unambiguous. The anchors' `rel="noopener"`
stays for the modifier-click passthrough.

**Re-click guard (one click, one tab).** A re-click while the jump is
pending is fully ignored — the native anchor default is suppressed too
(`preventDefault`), or the re-click would open its own tab. The pending
flag resets when the copy resolves, so a dialog reopen during a pending
jump still yields one tab.

**Close during the delay still jumps.** The paste modal is not `@if`-gated
(only `[class.open]`), so the timer fires after an Escape/backdrop close
too: the intent was the jump, not the dialog. Pinned in e2e.

**Modifier clicks pass through natively.** ctrl/cmd/shift clicks leave the
native navigation alone — their own tab opens at once — and carry the
plain copy without `progressMs` (no delay, no bar). The pending guard
sits ahead of the modifier check: a modifier RE-click during a running
jump is swallowed like every other re-click (one click, one tab).
Anchored in the component's doc comment.

**Reduced motion:** the bar's animation compresses under
`prefers-reduced-motion` (decorative); the timer stays at 2 s — the
perception budget is the timer, not the animation.

## D105 — the drained state opens the fill dialog by itself

**Date:** 2026-12-16 · **Status:** live

After the last fly-off settles, the "All done" state asks for a paste —
and the only path forward was one more click on "Add more — paste
JSON". D105 removes that redundant step: once the empty state is up, the
paste dialog opens BY ITSELF in the append frame — the empty state IS
the refill moment, and the summary ("X liked · Y rejected") stays
readable first because the open lands one fly-off (FLY_MS) later.

**Mechanics (stage component).** The stage tracks the `wanted`
condition — `showEmpty() && modeSelectDismissed() && !dataModalOpen()` —
on an edge (false → true) and schedules one `openPasteModal('append')`
after FLY_MS; the fire time re-checks `showEmpty() && !pasteModalOpen()
&& !dataModalOpen()`, so a later open wins any race and a pending timer
never pops over an already-open dialog. `ngOnDestroy` clears the pending
timer.

**Scope guards.** A wipe-all reopens the mode select (dismissed =
false) → no auto-open; a delete that keeps the data dialog open re-arms
the open when it closes (the data dialog counts as cover). The paste
dialog does NOT re-arm: closing it without adding must not pop it back
up (no false → true edge). The empty state's button stays as the manual
path (D92 parity); the start screen never fires it — its mode select is
up, so `modeSelectDismissed()` holds the edge off.

## D106 — a successful import closes the dialog instantly

**Date:** 2026-12-16 · **Status:** live

The success path used to keep the dialog open with an "Added: N" result
and a cleared textarea for the next paste of a batch (the batch-era
convention). User decision: **the reveal IS the feedback** — a
successful import (`outcome.imported > 0`) closes the dialog the moment
the import lands; no dwell, no result line. The cards appearing live on
the stack are the confirmation. The auto-close runs via `queueMicrotask`
in the success branch of `showOutcome` — after `submit()`'s `finally`
resets `pending`, or the locked close (`close()` blocks while an import
is pending) would swallow it.

**The batch convention dies in all four places:** REQUIREMENTS §3 item
14, the e2e pins, the modal header note, and the `showOutcome` comment.
The no-op/error paths keep the dialog open with the inline result — the
result line and the D46 honesty clause (" — N already swiped, staying
out of the current pool") stay for those paths, only invisible on the
success path. The e2e pins move from result-text to Closed + Reveal:
success tests pin the closed dialog + the live reveal; the D46 honesty
test pins the closed dialog, the merged section and the session's
remaining-pool progress instead of the result line. No new strings —
`resultOk` still covers the no-op path (D89 trivially satisfied).

## D107 — the incoming card rises calmly (no lateral follow-through)

**Date:** 2026-12-16 · **Status:** live

The entrance animation used to mirror the fly-off: the incoming card
dropped in laterally (±56px) with a slight rotation before settling.
Two animated cards at once read as restless. User decision:
**only the entrance calms down** — the fly-off keeps all the motion.
The incoming card now rises straight from below: `translateY(16px)
scale(0.97)` → flat, ~0.38s ease-out, no lateral drop, no rotation.
The direction signal stays entirely in the fly-off; the reveal stays
quiet.

**Scope:** the `--enter-x` per-direction variables and the keyframe's
60% waypoint die with it; the entering card's `data-dir` attribute goes
with them (only the flying card keeps it). The ghost-pile idea (showing
the pile beneath the top card) stays OUT — it would be its own decision.
Reduced motion is covered by the global `prefers-reduced-motion` block;
the entering class still clears at FLY_MS (340 ms) mid-animation — the
clipped tail (~40 ms of the ease-out's flat landing) is imperceptible,
exactly as with the old 420 ms animation.

## D108 — Step 3 shrinks to one line (user instruction)

**Date:** 2026-12-17 · **Status:** live

The how-to card's step 3 had grown long ("Paste the JSON it gives you
back below — the app fills instantly, no reload."). User decision:
**the step is one line** — "Paste Agent response below". The numbering
stays the `<ol>`'s; the string names the source ("Agent response") and
the destination ("below") and nothing else. It stays assistant-neutral
(any assistant, D92) and drops the JSON jargon from the step. §2 item 5
follows the copy. No pin touches the text: the e2e pins the step count
(3) and the unit table test pins keys, not values.