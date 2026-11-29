---
name: mtg-tinder-suggestions
description: How an LLM should pack new card suggestions into the MTG Tinder app. Use when the user wants to refill the suggestion file, generate new deck-fitting suggestions, or update the start-collection for a deck.
---

# MTG Tinder — Fill the app with new suggestions

The MTG Tinder app shows cards one at a time as suggestions. The suggestions come from a file: **`dist/suggestions.json`**. An LLM (or a script) fills this file — the app reads it at startup.

## File format (dist/suggestions.json)

```json
{
  "version": 1,
  "source": "LLM-packed suggestions (description of the LLM process)",
  "generatedAt": "2026-11-29T17:00:00.000Z",
  "cards": ["The Great Henge", "Urza's Saga", "..."]
}
```

- `cards`: array of **English card names** (the app only loads English cards via `lang:en`).
- `version`: schema version (1).
- `source`: short note on who/what filled the file.
- `generatedAt`: ISO timestamp.

## Process

1. **Read the current state**: `dist/mtg-tinder-state.json` → `{ version, suggested: […], liked: […] }`. The `suggested` list is the block-list (seed + dynamically swiped) — these cards must not be suggested again.
2. **Read the deck list**: `data/deck-list.json` → `{ deckUrl, commander, colorIdentity, cards: [{ name, qty, section }] }`. All cards from this deck (including "Removed" and "To Be Removed") must not be suggested.
3. **Read the current suggestion file**: `dist/suggestions.json` — what is already suggested (the remaining cards).
4. **Choose new suggestions**:
   - Color identity: ⊆ the deck's color identity (e.g. `id<=bgw` for a black/green/white deck).
   - Commander legal: `f:commander`.
   - No basic lands: `-t:basic`.
   - Theme relevance: cards that fit the deck's themes (Graveyard, Draw, Mill, Ramp, Protection, Copy, Revive, Removal, Haste). Check the cards' oracles via Scryfall.
   - EDHREC rank: prefer `<= 300`.
   - Exclusion: deck cards + block-list (`suggested`).
5. **Write the file**: either directly (filesystem) or via the server (`POST /suggestions` — see below). The file is the single source of truth for the suggestions.
6. **Is the app running?** The app only reads the file at startup. If it is running, it reloads the file on restart or via the "Restart" button.

## Example command (regenerate the start-collection)

```bash
node scripts/start-collection.mjs
```

This writes `dist/suggestions.json` with 100 deck-fitting cards.

## Direct write access via the server (if the app is running)

```bash
curl -X POST -H "Content-Type: application/json" \
  -d '{"version":1,"source":"LLM-packed suggestions","generatedAt":"2026-11-29T17:00:00.000Z","cards":["The Great Henge","Urza'"'"'s Saga"]}' \
  http://localhost:4173/suggestions
```

The answer is `{ "ok": true, "cards": N }`.

## Rules

- **English card names** — the app only loads English cards (via `lang:en`).
- **No duplicates** — no cards from the block-list (`suggested`), the deck, or the seed list (`data/suggested-list.json`).
- **Not an empty file** — the file should contain a sensible number of cards (e.g. 100 start suggestions).
- **No missing cards** — all names must be valid Scryfall card names.
- **Undo behavior** — the app automatically transfers swiped cards into the block-list (`suggested`) and, when liked, additionally into the saved list (`liked`). On undo, they are transferred back into the suggestion file.
- **Restart** — the "Restart" button resets the dynamic block-list and restores the dynamically blocked cards into the suggestion file.

## File sources

| File | Purpose |
| --- | --- |
| `dist/suggestions.json` | The suggestion file (LLM-filled, the app reads it) |
| `dist/mtg-tinder-state.json` | State (block-list + saved list) — managed by the app |
| `data/deck-list.json` | Deck list (all cards including Removed/To Be Removed) |
| `data/suggested-list.json` | Seed list: already-suggested cards |
| `data/pool-snapshot.json` | Scryfall snapshot (candidates, build time) |
| `scripts/start-collection.mjs` | Generates the start-collection (100 cards) |
