---
name: mtg-tinder-suggestions
description: How an LLM should pack new card suggestions into the MTG Tinder app. Use when the user wants to refill the suggestion file, generate new deck-fitting suggestions, or update the start-collection for a deck.
---

# MTG Tinder — Fill the app with new suggestions

The MTG Tinder app shows cards one at a time as suggestions. The suggestions come from a file: **`dist/mtg/suggestions.json`** (cards) or **`dist/mtg/commander-suggestions.json`** (commanders). **An LLM agent fills these files** — the app reads them at startup.

## Data model (all files keyed by Archidekt link)

```json
{
  "version": 1,
  "current": { "<archidekt-url>": ["Card Name", "..."] },
  "deck": { "<archidekt-url>": ["Card Name", "..."] },
  "meta": { "<archidekt-url>": { "name": "...", "commander": "...", "colors": ["..."], "colorIdentity": ["..."] } }
}
```

- `current[archLink]`: **English card names** currently suggested (the file the LLM fills).
- `deck[archLink]`: all deck cards (including Removed/To Be Removed) — the block-list for suggestions.
- `meta[archLink]`: deck metadata (name, commander, colors, colorIdentity).
- The block-list (`suggested`) lives in `dist/mtg/suggested.json`: `{ version, suggested: { archLink: [cards] } }`.
- The saved list (`liked`) lives in `dist/mtg/liked.json`: `{ version, liked: { archLink: [cards] } }`.
- Commander files: `commander-suggestions.json` / `commander-suggested.json` / `commander-liked.json` — same shape, `current`/`suggested`/`liked` keyed by archLink.

## Process

1. **Load the deck** (if not yet done): `node scripts/load-deck.mjs "<archidekt-url>"` — writes `deck` + `meta` into `dist/mtg/suggestions.json`.
2. **Read the current state**: `dist/mtg/suggestions.json` → `current[archLink]` (what is already suggested); `dist/mtg/suggested.json` → `suggested[archLink]` (the block-list — these cards must not be suggested again); `dist/mtg/liked.json` → `liked[archLink]` (favorites — also excluded).
3. **Choose new suggestions** (see the mode skills for the criteria):
   - Color identity: ⊆ the deck's color identity (e.g. `id<=bgw` for a black/green/white deck).
   - Commander legal: `f:commander`.
   - No basic lands: `-t:basic`.
   - Theme relevance: cards that fit the deck's themes (Graveyard, Draw, Mill, Ramp, Protection, Copy, Revive, Removal, Haste). Check the cards' oracles via Scryfall.
   - EDHREC rank: prefer `<= 300`.
   - Exclusion: deck cards + block-list (`suggested`) + `liked`.
4. **Write the file**: either directly (filesystem — write the `current[archLink]` array) or via the server (`POST /mtg/suggestions` — see below). The file is the single source of truth for the suggestions.
5. **Is the app running?** The app only reads the file at startup. If it is running, the user reloads it (or restarts it) to pick up the new suggestions. There is no restart button in the app.

## The planned way — an LLM agent fills the file

The intended flow is that **an LLM agent** chooses the new suggestions (see the mode skills) and writes them into the file. This is not just an optional shortcut — it is the planned way to refill the app.

An optional convenience script also exists, but it is not the plan:

```bash
node scripts/start-collection.mjs                    # all decks
node scripts/start-collection.mjs --arch-link <url>  # one deck
node scripts/start-collection.mjs --arch-link <url> --count 100
```

This writes `current[archLink]` in `dist/mtg/suggestions.json` with N deck-fitting cards.

## Direct write access via the server (if the app is running)

```bash
curl -X POST -H "Content-Type: application/json" \
  -d '{"archLink":"<archidekt-url>","cards":["The Great Henge","Urza'"'"'s Saga"]}' \
  http://localhost:4173/mtg/suggestions
```

The answer is `{ "ok": true, "cards": N }`.

For commanders: `POST /mtg/commander-suggestions` with `{ "archLink": "<url>", "cards": [...] }`.

## Rules

- **English card names** — the app only loads English cards (via `lang:en`).
- **No duplicates** — no cards from the block-list (`suggested`), the deck, or `liked`.
- **Not an empty file** — the file should contain a sensible number of cards (e.g. 100 start suggestions).
- **No missing cards** — all names must be valid Scryfall card names.
- **Undo behavior** — the app automatically transfers swiped cards into the block-list (`suggested`) and, when liked, additionally into the saved list (`liked`). On undo, they are transferred back into the current suggestions.
- **No restart** — the app has no restart button; when all suggestions are swiped, the file must be re-collected by an agent.

## File sources

| File | Purpose |
| --- | --- |
| `dist/mtg/suggestions.json` | Card suggestions (current) + deck + meta — LLM-filled |
| `dist/mtg/suggested.json` | Block-list (already suggested) — managed by the app |
| `dist/mtg/liked.json` | Saved favorites — managed by the app |
| `dist/mtg/commander-suggestions.json` | Commander suggestions (current) — LLM-filled |
| `dist/mtg/commander-suggested.json` | Suggested commanders — managed by the app |
| `dist/mtg/commander-liked.json` | Liked commanders — managed by the app |
| `data/pool-snapshot.json` | Scryfall snapshot (candidates, build time) |
| `scripts/load-deck.mjs` | Loads a deck's card list from an Archidekt URL |
| `scripts/start-collection.mjs` | Optional convenience: generates the start-collection |
