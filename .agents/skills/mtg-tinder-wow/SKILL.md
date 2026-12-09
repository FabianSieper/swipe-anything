---
name: mtg-tinder-wow
description: Suggest cool, unusual and wow-effect cards for a deck in the swipe-anything app. Use when the user chooses the "cool"/"wow" mode.
---

# Cool / Wow — unusual and interesting cards

This mode searches for **cool, unusual cards** for the deck — cards that fit the deck well, but with a focus on **unusual and interesting effects** or **wow effects**.

## Selection criteria

- **Color identity**: ⊆ the deck's color identity (e.g. `id<=bgw`).
- **Commander legal**: `f:commander`.
- **No basic lands**: `-t:basic`.
- **Unusual/wow effects**: cards with signature effects, e.g.
  - Transformations/swaps (e.g. "becomes X", "X becomes Y")
  - Blink/re-enter effects (e.g. "return to battlefield")
  - Graveyard/exile/mill manipulation with surprise (e.g. "exile all graveyards", "mill every player")
  - Tokens with big effects (e.g. "create a 4/4 X token")
  - Combo/win-con-ish effects (e.g. "sacrifice everything", "game-winning")
  - Signature/iconic cards with strong art + strong text
- **Deck fit**: the cards still fit the deck's themes (graveyard/draw/ramp/protection/copy/revive/removal/haste) — but the unusual effect is the priority, not the synergy score.
- **EDHREC rank**: moderate (`<= 250`) — recognizable but not ultra-common.

## Example Scryfall search

```bash
curl -H "User-Agent: swipe-anything (local project)" \
  "https://api.scryfall.com/cards/search?q=id%3C%3Dbgw%20f%3Acommander%20edhrecrank%3C%3D250%20-t%3Abasic%20o%3A(transform|become|blink|return|exile|sacrifice|token)"
```

## Process

1. Fetch the deck from the Archidekt URL the user gives you (card list + commander + colors) — you fetch it yourself; the app never receives the deck. Read the current state via the brief when it matters (see the main skill `mtg-tinder-suggestions`).
2. Fetch candidates from Scryfall (see above) + check each candidate's oracle text for unusual effects.
3. Score each candidate: +3 for the unusual/wow effect, +2 for the deck theme fit, -1 for a high EDHREC rank.
4. Sort by score and take the top 100.
5. Exclude the deck's cards and anything the brief lists, then hand the user the contract-4 payload — items are objects (name + optional fields), see the main skill `mtg-tinder-suggestions`.

## What to avoid

- Cards without an unusual/wow effect — they belong to the "ultra fit" mode.
- Cards that don't fit the deck's themes.
- Cards that are in the deck or listed in the brief (swiped/liked/disliked — decided; unswiped — already in the pool).
