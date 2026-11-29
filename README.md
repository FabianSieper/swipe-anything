# MTG Tinder 🃏

Ein interaktives „Tinder“ für Karten-Vorschläge zu deinem Commander-Deck. Karten werden eine nach der anderen vorgeschlagen — liken oder ablehnen. Geflikte Karten landen in der Block-Liste (bereits vorgeschlagen); bei Like zusätzlich in der Merk-Liste. Beide Listen werden persistent in einer Datei neben der HTML-Datei gespeichert.

Die App ist **deck-unabhängig** — sie arbeitet mit jedem Deck, das du als Daten bereitstellst.

## Starten

```bash
node serve.mjs        # → http://localhost:4173
```

Dann im Browser öffnen: **http://localhost:4173**

> Die App muss über den lokalen Server geöffnet werden — so kann sie den Zustand in `dist/mtg-tinder-state.json` schreiben. Ein direktes Öffnen der HTML-Datei (file://) zeigt eine Fehlermeldung.

## Deck-Daten bereitstellen

Die App braucht drei Dateien (nicht im Repository enthalten — gitignored):

| Datei | Inhalt |
| --- | --- |
| `data/deck-list.json` | Dein Deck — `{ deckUrl, commander, colorIdentity, cards: [{ name, qty, section }] }` |
| `data/suggested-list.json` | Seed-Liste — Karten, die bereits vorgeschlagen wurden — `{ cards: [{ name }] }` |
| `dist/suggestions.json` | Vorschlagsdatei (LLM-befüllt) — `{ version, source, generatedAt, cards: [names…] }` |

Für das Nethroi-Deck (oder ein anderes Deck) generiert `scripts/start-collection.mjs` die Vorschlagsdatei automatisch — dafür muss die Deck-Liste als `data/deck-list.json` vorliegen.

### Workflow

```bash
# 1. Deck-Daten bereitstellen (data/deck-list.json + data/suggested-list.json)
#    — z. B. aus Archidekt extrahiert (siehe scripts/build-pool.mjs)

# 2. Start-Collection generieren (100 deck-passende Vorschläge)
node scripts/start-collection.mjs

# 3. App bauen + starten
node build.js
node serve.mjs
```

## Bauen & Testen

```bash
node build.js         # Baut dist/mtg-tinder.html (Single-File-App)
node --test           # 28 Unit-Tests gegen die Kernlogik
node scripts/build-pool.mjs   # Scryfall-Snapshot für den Vorschlagspool (nur für Snapshot-Updates)
node scripts/start-collection.mjs   # Neue Start-Collection (100 Vorschläge) in dist/suggestions.json
```

## Architektur

```
mtg-tinder/
├── logic.js            # Reine Kernlogik (UMD: Node + Browser) — der einzige getestete Seam
├── app.js              # UI-Logik (DOM, Swipe, Rendering, Panel, Kopieren)
├── template.html       # Single-File-App-Template (CSS + HTML + Marker + Three.js-Hintergrund)
├── build.js            # Build-Schritt: baut dist/mtg-tinder.html
├── serve.mjs           # Lokaler Server: serviert die App + persistiert den Zustand
├── scripts/
│   ├── build-pool.mjs       # Scryfall-Snapshot für den Vorschlagspool (Bauzeit)
│   └── start-collection.mjs # Baut die Start-Collection (100 Karten)
├── data/               # Deck-spezifische Daten (gitignored)
├── test/               # node --test (28 Tests)
├── .agents/skills/     # Skill: wie ein LLM die App befüllt
└── dist/               # Build-Ausgabe (gitignored)
    ├── mtg-tinder.html      # Die gebaute Single-File-App
    ├── suggestions.json     # LLM-befüllte Vorschlagsdatei
    └── mtg-tinder-state.json # Zustandsdatei (immer aktualisiert, nach jedem Swipe)
```

## Datenfluss

1. **Vorschläge** kommen aus `dist/suggestions.json` (`{ version, source, generatedAt, cards: [names…] }`). Ein LLM (oder ein Skript) befüllt die Datei — siehe den Skill `.agents/skills/mtg-tinder-suggestions/SKILL.md`.
2. **Deck-Filter**: die App lädt `data/deck-list.json` und filtert alle Deck-Karten (inkl. Removed/To Be Removed) heraus.
3. **Block-Liste**: die App lädt den Zustand (`dist/mtg-tinder-state.json`, `{ version, suggested: [...], liked: [...] }`). Beim Start wird der Zustand mit der Seed-Liste initialisiert, falls die Datei fehlt.
4. **Pool**: `suggestions − deck − suggested`.
5. **Swipe** (Like/Nope): die Karte wird aus der Vorschlagsdatei entfernt, in die Block-Liste (`suggested`) eingetragen — bei Like zusätzlich in die Merk-Liste (`liked`). Beide Dateien werden sofort neu geschrieben.
6. **Undo**: die Karte wird zurück in die Vorschlagsdatei übernommen und aus der Block-Liste (und Merk-Liste) entfernt.
7. **Karte-Daten** (Bilder, Preise, Mana-Kosten, Oracle-Text, EDHREC-Rank) werden lazy von der Scryfall-API geladen (pro gezeigter Karte, mit In-Memory-Cache, Englische Karten).
8. **Kopieren**: Am Ende (oder jederzeit über das Panel) kopiert der Knopf die geliketen Karten als `1x <Kartenname>` pro Zeile — direkt in den Archidekt-Import-Textbereich einfügbar.

## Entwicklung

- Änderungen an der Kernlogik → `logic.js` (mit Tests in `test/`).
- Änderungen an der UI → `template.html` + `app.js`, dann `node build.js`.
- Änderungen an der Start-Collection → `node scripts/start-collection.mjs`.
- Der LLM-Befüllungs-Skill → `.agents/skills/mtg-tinder-suggestions/SKILL.md`.
