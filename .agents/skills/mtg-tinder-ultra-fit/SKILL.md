---
name: mtg-tinder-ultra-fit
description: Suggest ultra-well-fitting cards for a deck in the swipe-anything app — cards that fit the deck's synergies and make it statistically more persistent and consistent. Use when the user chooses the "ultra fit" mode.
---

# Ultra Fit — Ultra-well-fitting cards

This mode searches for the **ultra-well-fitting cards** for the deck — cards that fit the deck's synergies and make the deck statistically more persistent and consistent.

## Selection criteria

- **Color identity**: ⊆ the deck's color identity (e.g. `id<=bgw`).
- **Commander legal**: `f:commander`.
- **No basic lands**: `-t:basic`.
- **Synergy relevance**: cards that fit the deck's themes (Graveyard, Draw, Mill, Ramp, Protection, Copy, Revive, Removal, Haste). Read the card oracles via Scryfall and score them.
- **Popularity/consistency**: low EDHREC rank (`<= 150`, ideally `<= 100`) — proven, high-impact cards that appear in many decks.
- **Stable effects**: cards with clean, repeatable effects (no coin-flip, no "random" effects).
- **Deck synergy**: cards that directly support the deck's categories (e.g. graveyard synergy cards for a graveyard deck).

## Example Scryfall search

```bash
curl -H "User-Agent: swipe-anything (local project)" \
  "https://api.scryfall.com/cards/search?q=id%3C%3Dbgw%20f%3Acommander%20edhrecrank%3C%3D150%20-t%3Abasic"
```

## Process

1. Fetch the deck from the Archidekt URL the user gives you (card list + commander + colors) — you fetch it yourself; the app never receives the deck. Read the current state via the brief when it matters (see the main skill `mtg-tinder-suggestions`).
2. Fetch candidates from Scryfall (see above).
3. Score each candidate by synergy relevance (graveyard/draw/ramp/protection/copy/revive/removal/haste keywords) + low EDHREC rank.
4. Sort by score (tiebreak: EDHREC rank ascending) and take the top 100.
5. Exclude the deck's cards and anything the brief lists, then hand the user the contract-4 payload — items are objects (name + optional fields), see the main skill `mtg-tinder-suggestions`.

## What to avoid

- Cards with a high EDHREC rank (`> 300`) — too obscure.
- Cards with random/unpredictable effects (e.g. random targets with no clear synergy).
- Cards that do not fit the deck's themes.
- Cards that are in the deck or listed in the brief (swiped/liked/disliked — decided; unswiped — already in the pool).
