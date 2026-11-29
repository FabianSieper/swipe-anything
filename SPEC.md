# 01: MTG Tinder — Spec

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

---

Ein interaktives „Tinder für Karten“-Tool für ein beliebiges Commander-Deck (Deck-Daten werden zur Laufzeit bereitgestellt). Die App zeigt eine Karte nach der anderen als Vorschlag an; der Nutzer kann sie liken oder disliken. Nach dem Swipe landet die Karte in der Block-Liste (bereits vorgeschlagen) — bei Like zusätzlich in der Merk-Liste. Beide Listen werden persistent in einer Datei neben der HTML-Datei gespeichert.

## Problem Statement

Der Nutzer baut sein Commander-Deck und will neue Karten schnell und spielerisch sichten. Archidekt zeigt keine „Kartenvorschläge“, und das Blättern durch Hunderte potenzieller Ergänzungen ist mühsam. Er will eine schnelle, fokussierte Entscheidung pro Karte (liken/disliken), einen gespeicherten Überblick über seine Favoriten und einen Weg, die Favoriten am Ende 1:1 in Archidekt einzufügen.

## Solution

Eine Single-File-Web-App (Single-File-HTML + lokaler Server) im Stil von horse-tinder:

- Die Karten-Vorschläge kommen aus einer JSON-Datei (`dist/suggestions.json`), die ein LLM (in Zukunft) befüllt. Die App liest sie beim Start.
- Die App lädt Bilder, Preise, Mana-Kosten, Typ-Zeile, Oracle-Text und EDHREC-Rank automatisch selbst von der Scryfall-API (lazy, pro gezeigter Karte, mit Cache).
- Ausgeschlossen aus dem Pool: alle im Deck befindlichen Karten (inkl. „Removed“ und „To Be Removed“) sowie alle bereits vorgeschlagenen Karten (Seed + dynamisch geblockt).
- Der Nutzer sieht Karten nacheinander (Card-Stack, Swipe-Gesten + Buttons + Pfeiltasten), liket oder disliket sie.
- Nach jedem Swipe landet die Karte in der Block-Liste (`suggested`). Bei Like landet sie zusätzlich in der Merk-Liste (`liked`). Beide werden in `dist/mtg-tinder-state.json` gespeichert (immer aktualisiert).
- Am Ende des Pools (oder jederzeit über den Match-Panel-Button) wird eine Liste aller geliketen Karten angezeigt, die per Klick in die Zwischenablage kopiert werden kann — formatiert als `1x <Kartenname>` pro Zeile, direkt in den Import-/Add-Cards-Textbereich von Archidekt einfügbar.
- Eine „Neustart“-Aktion setzt die dynamische Block-Liste und Merk-Liste zurück (Seed bleibt).
- Start-Collection: 100 deck-passende Vorschläge (Themen aus den Deck-Kategorien, Color-Identity des Decks, EDHREC ≤ 300) sind als Initial-Vorschläge eingebettet.

## User Stories

1. Als Deck-Builder will ich beim Öffnen der App sofort die nächste Karten-Empfehlung sehen, damit ich mich nicht erst durch Menüs navigieren muss.
2. Als Deck-Builder will ich pro Karte nur eine einzige Entscheidung treffen (like/nope), damit die Sitzung schnell und fokussiert bleibt.
3. Als Deck-Builder will ich eine Karte nach rechts swipen können, um sie zu liken.
4. Als Deck-Builder will ich eine Karte nach links swipen können, um sie abzulehnen.
5. Als Deck-Builder will ich per Button liken/disliken können, falls ich nicht swipe will.
6. Als Deck-Builder will ich per Pfeiltasten (←/→) liken/disliken können, damit ich mit den Händen auf der Tastatur bleiben kann.
7. Als Deck-Builder will ich beim Swipe sehen, welche Richtung eine Karte zeigt (Badge „LIKE“/„NOPE“), damit ich die Entscheidung unmittelbar nachvollziehen kann.
8. Als Deck-Builder will ich die Karte mit Art, Name, Mana-Kosten, Typ-Zeile und Oracle-Text sehen, damit ich informiert entscheiden kann.
9. Als Deck-Builder will ich den EDHREC-Rank und den Preis der Karte sehen, damit ich Popularität und Nutzen abschätzen kann.
10. Als Deck-Builder will ich sehen, wie viele Karten noch übrig sind, damit ich die Fortschrittslänge einschätzen kann.
11. Als Deck-Builder will ich eine Fortschrittsanzeige sehen, damit ich den Sitzungstand im Blick behalte.
12. Als Deck-Builder will ich gelikte Karten im „Match“-Panel auflisten sehen, damit ich meine Favoriten jederzeit überblicken kann.
13. Als Deck-Builder will ich einen Zähler auf dem Match-Button sehen, damit ich sehe, wie viele Karten ich geliket habe.
14. Als Deck-Builder will ich den Match-Panel-Inhalt jederzeit öffnen/schließen können, damit die Entscheidungsoberfläche nicht permanent blockiert.
15. Als Deck-Builder will ich, dass meine geliketen Karten auch nach einem Neustart der App noch gemerkt werden, damit ich meine Sitzung nicht wiederholen muss.
16. Als Deck-Builder will ich, dass meine abgewiesenen Karten nicht erneut vorgeschlagen werden, damit ich die Sitzung nicht zweimal durchqueren muss.
17. Als Deck-Builder will ich, dass gelikte Karten nicht erneut vorgeschlagen werden, damit der Pool sich konsistent leert.
18. Als Deck-Builder will ich, dass Karten aus dem aktiven Deck nicht vorgeschlagen werden, damit ich kein Duplikat bekomme.
19. Als Deck-Builder will ich, dass auch Karten aus den Archidekt-Sektionen „Removed“ und „To Be Removed“ nicht vorgeschlagen werden, damit ich keine Karten bekomme, die ich bewusst aus dem Deck nehme oder genommen habe.
20. Als Deck-Builder will ich, dass die 244 bereits vorgeschlagenen Karten nicht mehr vorgeschlagen werden, damit ich keinen alten Vorschlag erneut sehe.
21. Als Deck-Builder will ich am Ende des Pools eine Zusammenfassung sehen, damit ich meine Sitzung sauber abschließen kann.
22. Als Deck-Builder will ich in der Zusammenfassung die geliketen Karten als Liste sehen, damit ich sie prüfen kann.
23. Als Deck-Builder will ich die geliketen Karten per Klick in die Zwischenablage kopieren können, damit ich sie schnell in Archidekt einfügen kann.
24. Als Deck-Builder will ich das Kopierformat `1x <Kartenname>` pro Zeile verwenden, damit die Liste direkt in Archidekts Import-Textbereich eingefügt werden kann.
25. Als Deck-Builder will ich am Ende sehen, wie viele Karten ich geliket und abgelehnt habe, damit ich das Sitzungsergebnis bewerten kann.
26. Als Deck-Builder will ich „Neustart“ anklicken können, um den vollen Pool erneut zu sehen, damit ich eine neue Runde beginnen kann.
27. Als Deck-Builder will ich, dass der „Neustart“-Button die dynamische Block-Liste und Merk-Liste wirklich löscht (Seed bleibt), damit ein Neustart ein echter Reset ist.
28. Als Deck-Builder will ich eine leere Liste sehen können, wenn ich nichts geliket habe, damit ich nicht irritiert bin.
29. Als Deck-Builder will ich beim Start 100 deck-passende Vorschläge sehen, damit die Start-Collection direkt nützlich ist.
30. Als Deck-Builder will ich, dass Bilder, Preise und andere Kartendaten automatisch von der App geladen werden, damit ich nicht selbst recherchieren muss.
31. Als Deck-Builder will ich, dass die Vorschläge aus einer Datei kommen, die ein LLM in Zukunft füllen kann, damit ich jederzeit neue Vorschläge bekomme.
32. Als Deck-Builder will ich, dass nach jedem Swipe die Karte in der Block-Liste landet, damit der Vorschlagspool sauber leer wird.
33. Als Deck-Builder will ich, dass bei Like die Karte zusätzlich in der Merk-Liste landet, damit ich die Favoriten separat halte.
34. Als Deck-Builder will ich, dass die Listen in einer Datei neben der HTML-Datei persistiert werden, damit auch nach einem Neustart alles erhalten bleibt.
35. Als Deck-Builder will ich die App lokal bedienen können (kein Server außerhalb des lokalen Netzwerks), damit ich sie offline nutzen kann.

## Implementation Decisions

- **Projektstruktur**: Neue Single-File-App neben horse-tinder. Kernlogik als reine, DOM-freie Modul-Einheit (UMD-Pattern: lauffähig in Node und im Browser), ein Build-Schritt (inlined Logik + UI in eine einzige HTML-Datei), Node-Tests gegen die Kernlogik, ein lokaler Server (`serve.mjs`) für die Persistenz.
- **Kernlogik (Seam)**: Eine einzige testbare Seam-Grenze — das reine Logik-Modul. Es kapselt:
  - die Pool-Aufbereitung (Kandidaten minus Deck minus bereits-vorgeschlagen),
  - die Session-Maschine (aktueller Kartenindex, „Peek“ der nächsten Karte, „Swipe“ mit like/nope, Zähler, „ist leer“-Status),
  - das Swipe-State-Update (Karte in die Block-Liste; bei Like zusätzlich in die Merk-Liste),
  - die Kopier-Formatierung (`1x <Kartenname>` pro Zeile, in Like-Reihenfolge).
- **Daten**:
  - Vorschlags-Datei (`dist/suggestions.json`): LLM-befüllt (in Zukunft), im Start-Zustand 100 deck-passende Karten (Start-Collection).
  - Deck-Liste: alle 153 Karten des Decks (Commander bis „To Be Removed“, inklusive Removed/To Be Removed), als Snapshot aus dem Archidekt-Deck eingebettet. Aktive Karten: 100.
  - Seed-Liste (`data/suggested-list.json`): 244 bereits-vorgeschlagene Karten (Statik).
  - Zustandsdatei (`dist/mtg-tinder-state.json`): `{ version, suggested: [...], liked: [...] }` — immer bei jedem Swipe aktualisiert.
- **App-Logik**: lädt Vorschläge/Deck/Seed/Zustand vom Server; rendert Karten (Name sofort, Bilder/Preise/EDHREC-Rank lazy von der Scryfall-API mit In-Memory-Cache); schreibt den Zustand bei jedem Swipe über POST /state.
- **Persistenz**: Datei `dist/mtg-tinder-state.json` neben der HTML-Datei (lokaler Server schreibt sie). Kein Auto-Upload, keine externe Abhängigkeit.
- **UI**: hoch-modernes, clean Design (Dunkles Theme, Glassmorphism, Card-Stack mit Ghost-Karten, Swipe-Gesten, Buttons, Pfeiltasten, Fortschrittsbalken, Match-Panel mit Zähler, Leerer Zustand mit Zusammenfassung, Toast-Meldungen). Deutsch.
- **Kopier-Format**: `1x <Kartenname>` pro Zeile, in Like-Reihenfolge. Direkt in Archidekts Import-Textbereich (Import Cards) einfügbar. Fallback: Fehlermeldung, wenn die Zwischenablage nicht schreibbar ist.
- **Bilder**: Kartenfotos (Art) von der Scryfall-CDN, zur Laufzeit geladen; das Vorhandensein des Bildes ist nicht blockierend für die Entscheidung.

## Testing Decisions

- **Seam**: Das reine Logik-Modul ist die einzige Seam-Grenze für Node-Tests. Der UI-Code (app.js) und der Build-Schritt werden nicht per Unit-Test abgedeckt.
- **Test-Ansatz**: Node-Test-Runner (`node --test`). Der Logik-Modul wird als UMD in Node geladen und gegen externes Verhalten getestet.
- **Getestete Module**:
  - Pool-Aufbereitung: Karten werden korrekt ausgeschlossen (Deck, bereits-vorgeschlagen).
  - Session-Maschine: Swipe-Semantik (like/nope), Zähler, „ist leer“-Status, Initial-Likes.
  - Swipe-State-Update: Karten landen in der Block-Liste; bei Like zusätzlich in der Merk-Liste; keine Duplikate; unveränderliche Originaldaten.
  - Kopier-Format: `1x <Kartenname>` pro Zeile, korrekte Reihenfolge, Leerliste.
- **Keine Tests**: Lokaler Server (HTTP-Handling), Build-Schritt (Format-Manipulation), UI/CSS/Swipe-Mechanik (im Browser verifiziert).
- **Prior Art**: `horse-tinder/test/` und `horse-tinder-3d/tests/` (gleiche Struktur, `node --test`).

## Out of Scope

- Keine automatische Synchronisation mit Archidekt (kein Auto-Import; der Nutzer kopiert/einfügt manuell).
- Keine Multi-Deck-Unterstützung (eine App, ein Deck zur Laufzeit).
- Keine Anmeldung, kein Konto, kein Server außerhalb des lokalen Netzwerks.
- Keine Kartenerstellung/-bearbeitung (die App ist ein Lese-Tool).
- Keine Live-LLM-Integration (der LLM-Schritt ist ein Zukunft-Skript; die App liest nur die Datei).

## Further Notes

- Die Vorschlags-Datei wird vom LLM (in Zukunft) befüllt — das Format ist `{ version, source, generatedAt, cards: [names…] }`. Die App toleriert fehlende Karten (zeigt sie trotzdem mit Name).
- Die App lädt die Kartendaten (Bilder, Preise, Oracle-Text, EDHREC-Rank) lazy von Scryfall; bei Rate-Limit/Fehler zeigt die Karte trotzdem den Namen.
- Der Zustand wird bei jedem Swipe neu geschrieben (POST /state). Der Server lehnt ungültige Zustände ab.
- Neustart setzt die dynamische Block-Liste zurück (Seed bleibt) und geleert die Merk-Liste.
- Die App ist offline nutzbar (lokaler Server, keine externe Abhängigkeit außer der Scryfall-CDN für Bilder).
