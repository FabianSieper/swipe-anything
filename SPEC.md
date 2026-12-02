# 01: MTG Tinder — Spec

**Status:** ready-for-agent

---

An interactive "Tinder for cards" tool for Commander decks. The app shows one card at a time as a suggestion; the user can like or reject it. After the swipe, the card lands in the block-list (already suggested) — when liked, it additionally lands in the saved list. Both lists are persisted in files next to the app, keyed by **Archidekt link**.

A separate **Commander tinder** tab works the same way for suggesting new commanders.

## Problem Statement

The user builds their Commander deck and wants to quickly and playfully review new cards (and commanders). Archidekt shows no "card suggestions", and paging through hundreds of potential additions is tedious. They want a fast, focused decision per card (like/reject), a saved overview of their favorites, and a way to paste the favorites into Archidekt at the end.

## Solution

A single-file web app (single-file HTML + local server) in the style of horse-tinder:

- The app is **deck-independent**: data is stored per Archidekt link (`current`, `deck`, `meta`, `suggested`, `liked`). Multiple decks are managed in the same files.
- The **deck list** is derived from the Archidekt URL (`scripts/load-deck.mjs`) — all cards of the deck (including "Removed" and "To Be Removed").
- The **card suggestions** come from `dist/mtg/suggestions.json` (`current`), filled by an LLM agent.
- The app loads images, prices, EDHREC rank itself from the Scryfall API (lazy, per shown card, with a server-side cache + in-memory cache). The next 2 card images are preloaded in advance.
- Excluded from the pool: all cards in the deck (including Removed/To Be Removed) and all already-suggested cards (`suggested`).
- The user sees cards one at a time (card stack, swipe gestures + buttons + arrow keys), likes or rejects them.
- After every swipe, the card lands in the block-list (`suggested`). When liked, it additionally lands in the saved list (`liked`). All files are rewritten immediately.
- At the end of the pool (or anytime via the panel), a list of all liked cards is shown, copyable with a click — formatted as `1x <card name>` per line, directly paste-able into Archidekt's import text area.
- A **Commander tinder** tab works the same way for commanders (`commander-suggestions.json` / `commander-suggested.json` / `commander-liked.json`).
- A deck picker lets the user switch between loaded decks (persisted in localStorage).
- No "Restart" button: when all suggestions are swiped, the file must be re-collected by an agent (the app shows an empty state with the summary).

## User Stories

1. As a deck builder, I want to see the next card suggestion immediately when opening the app, so that I don't have to navigate through menus.
2. As a deck builder, I want to make only one decision per card (like/nope), so that the session stays fast and focused.
3. As a deck builder, I want to swipe a card to the right to like it.
4. As a deck builder, I want to swipe a card to the left to reject it.
5. As a deck builder, I want to like/reject via button, in case I don't want to swipe.
6. As a deck builder, I want to like/reject via arrow keys (←/→), so that I can stay on the keyboard.
7. As a deck builder, I want to see which direction a card points during the swipe (badge "LIKE"/"NOPE"), so that I can follow the decision immediately.
8. As a deck builder, I want to see the card with art, name, type line and oracle text, so that I can decide informed.
9. As a deck builder, I want to see the price of the card, so that I can assess usefulness.
10. As a deck builder, I want to see how many cards are left, so that I can gauge the session length.
11. As a deck builder, I want to see a progress bar, so that I can keep track of the session.
12. As a deck builder, I want to see the liked cards listed in the "match" panel, so that I can review my favorites anytime.
13. As a deck builder, I want a counter on the match button, so that I can see how many cards I liked.
14. As a deck builder, I want to open/close the match panel at any time, so that the decision surface is not permanently blocked.
15. As a deck builder, I want my liked cards to be remembered after a restart of the app, so that I don't have to repeat the session.
16. As a deck builder, I want my rejected cards to not be suggested again, so that I don't have to traverse the session twice.
17. As a deck builder, I want my liked cards to not be suggested again, so that the pool consistently empties.
18. As a deck builder, I want cards from the active deck to not be suggested, so that I don't get duplicates.
19. As a deck builder, I want cards from the Archidekt "Removed" and "To Be Removed" sections to not be suggested, so that I don't get cards I intentionally removed or will remove.
20. As a deck builder, I want the already-suggested cards to not be suggested again, so that I don't see old suggestions twice.
21. As a deck builder, I want a summary at the end of the pool, so that I can close the session cleanly.
22. As a deck builder, I want to see the liked cards as a list in the summary, so that I can review them.
23. As a deck builder, I want to copy the liked cards with a click, so that I can quickly paste them into Archidekt.
24. As a deck builder, I want the copy format `1x <card name>` per line, so that the list can be pasted directly into Archidekt's import text area.
25. As a deck builder, I want to see at the end how many cards I liked and rejected, so that I can evaluate the session result.
26. As a deck builder, I want to see an empty list when I haven't liked anything, so that I'm not confused.
27. As a deck builder, I want to see the current suggestions for the active deck, so that the start-collection is immediately useful.
28. As a deck builder, I want images, prices and other card data to be loaded automatically by the app, so that I don't have to research myself.
29. As a deck builder, I want the suggestions to come from a file that an LLM can fill, so that I can get new suggestions at any time.
30. As a deck builder, I want the card to land in the block-list after every swipe, so that the suggestion pool consistently empties.
31. As a deck builder, I want the card to also land in the saved list when liked, so that I keep the favorites separately.
32. As a deck builder, I want the lists to be persisted in a file next to the HTML file, so that everything is preserved even after a restart.
33. As a deck builder, I want to open the app with the spacebar to zoom, so that I can see the full card with the text.
34. As a deck builder, I want to undo the last swipe, so that I can correct a mistake.
35. As a deck builder, I want the card images of the next 2 cards to be preloaded in advance, so that the cards appear instantly.
36. As a deck builder, I want to like/reject in zoom mode with the arrow keys, so that I can stay in the zoom mode and decide quickly.
37. As a deck builder, I want to switch between decks via a picker, so that I can manage multiple decks in the same app.
38. As a deck builder, I want a separate Commander tinder tab, so that I can also suggest new commanders the same way.
39. As a deck builder, I want the "already suggested" and "liked" panels to still work when all suggestions are swiped, so that the session ends cleanly.
40. As a deck builder, I want the preview on hover over a list row to appear above the current card, so that I can inspect it while deciding.
41. As a deck builder, I want to click a list row to copy its name, so that I can quickly reuse it.

## Implementation Decisions

- **Project structure**: Single-file app (single-file HTML + local server). Core logic as a pure, DOM-free module (UMD pattern: runs in Node and in the browser), a build step (inlines the logic + UI into a single HTML file), Node tests against the core logic, a local server (`serve.mjs`) for the persistence.
- **Core logic (seam)**: A single testable seam — the pure logic module (`logic.js`). It encapsulates:
  - the pool preparation (candidates minus deck minus already-suggested),
  - the session machine (current card index, "peek" of the next card, "swipe" with like/nope, counter, "is empty" status),
  - the swipe state update (card into the block-list; when liked, additionally into the saved list),
  - the copy formatting (`1x <card name>` per line, in like order).
- **Data model** (all files keyed by Archidekt link, in `dist/mtg/`, gitignored):
  - `suggestions.json`: `{ version, current: { archLink: [cards] }, deck: { archLink: [cards] }, meta: { archLink: { name, commander, colors, colorIdentity } } }`
  - `suggested.json`: `{ version, suggested: { archLink: [cards] } }` (block-list)
  - `liked.json`: `{ version, liked: { archLink: [cards] } }` (saved favorites)
  - `commander-suggestions.json`: `{ version, current: { archLink: [commanders] } }`
  - `commander-suggested.json`: `{ version, suggested: { archLink: [commanders] } }`
  - `commander-liked.json`: `{ version, liked: { archLink: [commanders] } }`
- **Deck loading**: `scripts/load-deck.mjs <archidekt-url>` fetches the Archidekt page, extracts `__NEXT_DATA__` → `redux.deck` → unique cardMap names (all cards incl. Removed/To Be Removed) + commander metadata (commander name, colors, colorIdentity). Written directly into `dist/mtg/suggestions.json`.
- **App logic**: loads the suggestions/deck/meta/suggested/liked from the server; renders cards (name immediately, images/prices/EDHREC rank lazily from the Scryfall API via `/card` proxy with an in-memory cache, English cards); writes the files on every swipe via the server. The suggestions file is also rewritten on every swipe (the card is removed).
- **Persistence**: JSON files in `dist/mtg/` next to the HTML file (local server writes them). No auto-upload, no external dependency.
- **UI**: modern, clean design (dark theme, glassmorphism, card stack with ghost cards, swipe gestures, buttons, arrow keys, spacebar zoom, progress bar, match panels with counter, empty state with summary, toast notifications, Three.js animated background). English.
- **Copy format**: `1x <card name>` per line, in like order. Directly paste-able into Archidekt's import text area (Import Cards). Fallback: error message when the clipboard is not writable.
- **Images**: card art from the Scryfall CDN, loaded at runtime; the presence of the image is not blocking for the decision.
- **Preloading**: the next 2 card images are preloaded in advance (via `peek(1)`/`peek(2)` + `new Image()`).

## Testing Decisions

- **Seam**: the pure logic module (`logic.js`) is the only seam for Node unit tests. The UI code (app.js) and the build step are not covered by unit tests.
- **Test approach**: Node test runner (`node --test`) for the core logic; Playwright E2E tests (`/tmp`-style harness, `playwright` dependency) for the full user flows (swipe like/reject/undo, zoom, panels, copy, empty state, tabs, commander tinder, deck picker).
- **Tested modules**:
  - Pool preparation: cards are correctly excluded (deck, already-suggested).
  - Session machine: swipe semantics (like/nope), counter, "is empty" status, initial likes, undo.
  - Swipe state update: cards land in the block-list; when liked, additionally in the saved list; no duplicates; immutable original data.
  - Copy format: `1x <card name>` per line, correct order, empty list.
- **No unit tests**: local server (HTTP handling), build step (format manipulation), UI/CSS/swipe mechanics (verified via Playwright E2E).

## Out of Scope

- No automatic synchronization with Archidekt (no auto-import; the user copies/pastes manually).
- No sign-up, no account, no server outside the local network.
- No card creation/editing (the app is a read tool).
- No live LLM integration inside the app — an LLM agent fills the suggestion file; the app only reads it.

## Further Notes

- The suggestion file is filled by an LLM agent — the format is `{ version, current: { archLink: [names…] } }` (keyed by Archidekt link). The app tolerates missing cards (it shows them anyway by name).
- The app loads the card data (images, prices, oracle text, EDHREC rank) lazily from Scryfall; on rate limit/error the card still shows the name.
- The files are rewritten on every swipe (POST /mtg/suggestions, /mtg/suggested, /mtg/liked — or the commander variants). The server rejects invalid states.
- No restart button: the file must be re-collected by an agent when all suggestions are swiped.
- The app is offline-usable (local server, no external dependency except the Scryfall CDN for images).
