---
name: mtg-tinder-suggestions
description: How an LLM should pack new card suggestions into the MTG Tinder app. Use when the user wants to refill the suggestion file, generate new deck-fitting suggestions, or update the start-collection for the Nethroi deck (or another deck).
---

# MTG Tinder — Neue Vorschläge befüllen

Die MTG-Tinder-App zeigt Karten eine nach der anderen als Vorschläge an. Die Vorschläge kommen aus einer Datei: **`dist/suggestions.json`**. Ein LLM (oder ein Skript) befüllt diese Datei — die App liest sie beim Start.

## Dateiformat (dist/suggestions.json)

```json
{
  "version": 1,
  "source": "LLM-packed suggestions (Beschreibung des LLM-Prozesses)",
  "generatedAt": "2026-11-29T17:00:00.000Z",
  "cards": ["The Great Henge", "Urza's Saga", "..."]
}
```

- `cards`: Array von **englischen Kartennamen** (die App lädt ausschließlich Englische Karten via `lang:en`).
- `version`: Schema-Version (1).
- `source`: kurzer Hinweis, wer/was die Datei befüllt hat.
- `generatedAt`: ISO-Timestamp.

## Vorgehen

1. **Lies den aktuellen Zustand**: `dist/mtg-tinder-state.json` → `{ version, suggested: […], liked: […] }`. Die `suggested`-Liste ist die Block-Liste (Seed + dynamisch geswiped) — diese Karten dürfen nicht erneut vorgeschlagen werden.
2. **Lies die Deck-Liste**: `data/deck-list.json` → `{ deckUrl, commander, colorIdentity, cards: [{ name, qty, section }] }`. Alle Karten aus diesem Deck (inkl. „Removed“ und „To Be Removed“) dürfen nicht vorgeschlagen werden.
3. **Lies die aktuelle Vorschlagsdatei**: `dist/suggestions.json` — was schon vorgeschlagen ist (die verbleibenden Karten).
4. **Wähle neue Vorschläge**:
   - Color-Identity: ⊆ der Deck-Color-Identity (für Nethroi: Schwarz/Grün/Weiß — `id<=bgw`).
   - Commander-legal: `f:commander`.
   - Keine Basic Lands: `-t:basic`.
   - Theme-Relevanz: Karten, die zu den Deck-Themen passen (Graveyard, Draw, Mill, Ramp, Protection, Copy, Revive, Removal, Haste). Schau die Karten-Oracles an (via Scryfall).
   - EDHREC-Rank: bevorzugt `<= 300`.
   - Ausschluss: Deck-Karten + Block-Liste (`suggested`).
5. **Schreibe die Datei**: entweder direkt (Dateisystem) oder über den Server (`POST /suggestions` — siehe unten). Die Datei ist die einzige Quelle der Wahrheit für die Vorschläge.
6. **Läuft die App gerade?** Die App liest die Datei erst beim Start. Wenn sie läuft, lädt sie beim Neustart oder über den „Neustart“-Knopf die neue Datei neu.

## Beispiel-Kommando (Start-Collection neu generieren)

```bash
node scripts/start-collection.mjs
```

Das schreibt `dist/suggestions.json` mit 100 deck-passenden Karten.

## Direkter Schreibzugriff via Server (falls die App läuft)

```bash
curl -X POST -H "Content-Type: application/json" \
  -d '{"version":1,"source":"LLM-packed suggestions","generatedAt":"2026-11-29T17:00:00.000Z","cards":["The Great Henge","Urza'"'"'s Saga"]}' \
  http://localhost:4173/suggestions
```

Die Antwort ist `{ "ok": true, "cards": N }`.

## Wichtige Regeln

- **Englische Kartennamen** — die App lädt nur Englische Karten (via `lang:en`).
- **Nicht doppelt** — keine Karten aus der Block-Liste (`suggested`), dem Deck oder der Seed-Liste (`data/suggested-list.json`).
- **Nicht leere Datei** — die Datei sollte eine sinnvolle Anzahl Karten enthalten (z. B. 100 Start-Vorschläge).
- **Keine fehlenden Karten** — alle Namen müssen valide Scryfall-Kartennamen sein.
- **Undo-Verhalten** — die App übernimmt geswipte Karten automatisch in die Block-Liste (`suggested`) und bei Like zusätzlich in die Merk-Liste (`liked`). Beim Undo werden sie zurück in die Vorschlagsdatei übernommen.
- **Neustart** — der „Neustart“-Knopf setzt die dynamische Block-Liste zurück und stellt die dynamisch geblockten Karten wieder in die Vorschlagsdatei zurück.

## Datei-Quellen

| Datei | Zweck |
| --- | --- |
| `dist/suggestions.json` | Die Vorschlagsdatei (LLM-befüllt, App liest sie) |
| `dist/mtg-tinder-state.json` | Zustand (Block-Liste + Merk-Liste) — wird von der App verwaltet |
| `data/deck-list.json` | Deck-Liste (alle 153 Karten inkl. Removed/To Be Removed) |
| `data/suggested-list.json` | Seed-Liste: bereits vorgeschlagene Karten (244) |
| `data/pool-snapshot.json` | Scryfall-Snapshot (185 Kandidaten, Bauzeit) |
| `scripts/start-collection.mjs` | Generiert die Start-Collection (100 Karten) |
