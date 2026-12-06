---
name: mtg-tinder-suggestions
description: How an LLM should pack new card suggestions into the MTG Tinder app. Use when the user wants more card suggestions for a deck, new commander suggestions, or a start collection.
---

# MTG Tinder — Fill the app with new suggestions

The MTG Tinder app shows cards one at a time as suggestions. **You fill
the app**: it runs entirely in the user's browser (IndexedDB) — there is
no server to talk to and nothing to reload. You produce ONE JSON payload
(contract 3), show it to the user, and the user pastes it into the app —
the cards land live.

The payload contract is documented in full in the repo's **`agent.md`**
(served at `/agent.md`; every Agenten-Brief embeds it verbatim). Read it
before your first payload of a session — it is the source of truth and
tells you what to do on a contract mismatch.

## Payload shape (contract 3, MTG)

```json
{
  "contract": 3,
  "family": "mtg",
  "feature": "cards",
  "key": "https://archidekt.com/decks/1234567",
  "items": ["Sol Ring", "Counterspell"]
}
```

- `feature`: `"cards"` or `"commanders"` — one deck has two pools; send
  one payload per feature.
- `key`: the deck's stable id — an Archidekt deck URL is the convention.
  A new key auto-registers with the first import that lands items.
- Items are **plain strings** (English card names). Card art and prices
  resolve lazily inside the app — never send them.
- Limits: up to 500 items and ~1 MB per payload; the app reports how
  many cards were added and how many were skipped (duplicates).

## Process

1. **Know the deck**: get the deck's card list (including Removed /
   To Be Removed) from the Archidekt URL the user gives you — you fetch
   it yourself (Archidekt page/API); the app never receives the deck.
   Note the commander and the color identity.
2. **Know the state**: when the current state matters (a refill, or
   "what did the user like?"), ask the user for the **brief**: the topbar
   brief button (next to the paste button) copies a self-contained JSON
   document — the four swipe lists + groupContext + the full guide — and
   the user hands it to you in chat. For a plain first fill you can skip
   it. See agent.md «Reading the state back — the brief».
3. **Choose new suggestions** (see the mode skills for the criteria):
   - Color identity: ⊆ the deck's color identity (e.g. `id<=bgw`).
   - Commander legal: `f:commander`.
   - No basic lands: `-t:basic`.
   - Theme relevance: cards that fit the deck's themes (Graveyard, Draw,
     Mill, Ramp, Protection, Copy, Revive, Removal, Haste). Check the
     cards' oracles via Scryfall.
   - EDHREC rank: prefer `<= 300`.
   - Exclusion: the deck's cards + everything the brief lists. Swiped /
     liked / disliked items are decided — never re-send them. Unswiped
     items are already in the pool; re-sending them is pointless (the
     app dedups by name).
4. **Show the user the payload** and let them paste it — topbar paste
   button (or the start card's field when the app is still empty). The
   import lands live, no reload.
5. **Repeat** with a fresh payload whenever the user wants more — e.g.
   when the pool runs dry ("All done").

## Rules

- **English card names** — the app only loads English cards (via `lang:en`).
- **Valid Scryfall names** — every item must be a real card name.
- **No duplicates** — never re-send deck cards or cards the brief lists
  as swiped/liked/disliked.
- **Not too few** — aim for a sensible number of cards (e.g. 100 for a
  start collection).
- **No deletes** — an import cannot remove anything; deletions belong to
  the user's own UI inside the app.
- **No reload** — pasting lands live; never ask the user to reload.
