---
name: mtg-tinder-unknown
description: Fill the suggestion file with unknown, obscure cards that fit the deck. Use when the user chooses the "unknown" mode.
---

# Unknown — obscure, little-known cards

This mode searches for **unknown, obscure cards** for the deck — cards that fit the deck well, but are **very unknown** (low popularity, uncommon, obscure).

## Selection criteria

- **Color identity**: ⊆ the deck's color identity (e.g. `id<=bgw`).
- **Commander legal**: `f:commander`.
- **No basic lands**: `-t:basic`.
- **Unknown/obscure**:
  - High EDHREC rank (`> 250`) — less popular, obscure cards.
  - Low popularity — cards with few decks / low EDHREC rankings.
  - Niche effects — cards with a specific, narrow effect that fits the deck but isn't common knowledge.
  - Rare/obscure printings — cards from older sets, shows, or older printings (as long as they're Commander-legal and fit the identity).
- **Deck fit**: the cards still fit the deck's themes (graveyard/draw/ramp/protection/copy/revive/removal/haste).

## Example Scryfall search

```bash
curl -H "User-Agent: swipe-anything (local project)" \
  "https://api.scryfall.com/cards/search?q=id%3C%3Dbgw%20f%3Acommander%20edhrecrank%3E%3D250%20-t%3Abasic"
```

## Process

1. Read the deck (`deck[archLink]` + `meta[archLink]` in `data/mtg/suggestions.json`) and the block-list (`suggested[archLink]` in `data/mtg/suggested.json`) — these cards must not be suggested again.
2. Fetch candidates from Scryfall (see above).
3. Score each candidate: +3 for the deck theme fit, +2 for the unknown/obscure nature (high EDHREC rank), +1 for an interesting oracle text.
4. Sort by score (tiebreak: EDHREC rank descending) and take the top 100.
5. Write the file (see the main skill `mtg-tinder-suggestions`).

## What to avoid

- Cards with a low EDHREC rank (`<= 150`) — they're too well-known (that's the "ultra fit" mode).
- Cards without a deck theme fit.
- Cards that are in the deck or the block-list.
- Cards that are illegal in Commander or violate the color identity.
