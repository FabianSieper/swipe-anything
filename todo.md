# TODO — swipe-anything: Migration & Deep Redesign (unseen.co)

> **Ziel:** Die App **vollständig** in Angular + TypeScript neu bauen und in der
> Design-Sprache von unseen.co neu inszenieren — dabei **alle** Use-Cases 1:1 erhalten.
>
> **Stand (2026-12-04):** Die Migration ist **≈ 30 % fertig**. Core (7 Dateien), Data (7)
> und Scene (14) existieren als Module, aber die App ist ein **Gerüst**: der UI-Layer ist
> leer (0 Komponenten), die Szene wird nie instantiiert, der DataService wird nie aufgerufen.
> **Nicht „fertig", bis alle 5 Abnahmekriterien erfüllt sind.**
>
> **Referenz (Source of Truth):** das alte, lauffähige System `app.js` + `template.html`
> + `logic.js` + `serve.mjs`. Das neue Angular-Modell muss dessen Verhalten **exakt**
> nachbilden — nicht erfinden.

---

## 0. Harte Abnahmekriterien (erst wenn alle 5 erfüllt, gilt „fertig")

1. Die alte App läuft in der neuen Struktur: **Angular + TypeScript + Playwright**.
2. Sie enthält die besprochenen UI-Elemente der Referenz-Seite (unseen.co).
3. Die Arbeit ist etwas, auf das man **stolz** sein kann.
4. Ein **Subagent** hat den gesamten Code im höchsten Maßstab kritisch reviewed und
   **alle** Fehler gefunden.
5. Alle gefundenen Fehler sind **korrigiert**.

> Vorzeitige „fertig"-Meldepflichten sind tabu. Erst **verifizieren**, dann melden.

---

## 1. Anforderungen (nicht verhandelbar)

### 1.1 Use-Cases (müssen 1:1 erhalten bleiben)
- **Daten laden** — MTG: `suggestions`/`suggested`/`liked` je Archidekt-Link;
  Geschenke: je Personen-Slug.
- **swipe / like / dislike / undo** — mit Persistenz per POST.
- **deck/person picker** — Kandidaten, Label, Initials, Meta.
- **copy list** — liked + suggested, mit `execCommand`-Fallback.
- **panels** — liked / suggested, mit Hover-Preview (nur mtg).
- **preview** — Kartenbild beim Hover über eine Zeile.
- **zoom** — Space; Pfeiltasten like/nope im Zoom.
- **keyboard** — `←`/`→` entscheiden, `Space` zoom, `Escape` schließen.
- **mode-switch** — mtg ↔ geschenke, in `swipe-mode` persistiert.
- **card data** — Server-Proxy `/mtg/card?name=`, Scryfall-Fallback, Cache.

### 1.2 Design-Sprache (unseen.co)
- **3D-Raum als ganze Bühne** — kein gescrollter Side, ein Raum, in dem man sich bewegt.
- **Architektonische Welt** — Bögen, Treppen, Wasser, Kugel, Fenster, Gras
  (ersetzt den alten „Fantasie-Nachthimmel": Sterne, Kristalle, Orbs, Feuerfliegen,
  Spires, Nebel, Auroras, Kometen).
- **Cursor-reactive water** — planare Reflexion + Fluid-Ripple-Simulation;
  „click & hold" drückt in die Oberfläche, Loslassen löst eine Welle aus.
- **Cursor-reactive / blurry typography** — der mode-name verformt sich, „verschmiert"
  und neigt sich wie Tinte in Wasser.
- **Post-processing** — Filmkorn/Grain, chromatische Aberration, Vignette,
  fallende Kirschblütenblätter (statt Feuerfliegen).
- **Zwei Schriften in einer Zeile** — Kursiv-Serif (`Playfair`) + Grotesk (`Archivo`).
- **Menüführung** — nummerierte Menüpunkte (`01 Karten · 02 Commanders`),
  Mode-Wahl-Screen beim Start, horizontal ziehbares unendliches Raster für den
  deck/person picker, eigener gestalteter Cursor (dünner Faden mit Glow),
  dünne schwebende Schicht über der 3D-Welt (transparente Leisten mit Blur).
- **Ziehen statt Scrollen** — Parallaxe-Kamera folgt der Maus; Karten bleiben swipe-bar.
- **Ruhe & „zurückkommen-Wollen"** — pastellfarbene Töne, einfache architektonische
  Strukturen, keine Ablenkung.

### 1.3 Konventionen
- **Naming:** `swipe-` Präfix.
- **Storage-Keys:** `swipe-mode`, `swipe-mtg-deck`, `swipe-geschenke-person`.
- **Modi** werden durch **Emoji + Name** unterschieden, **nie** durch separate Paletten.
- **Selbst-erklärender Code** ONLY; Konventionen in Skill-Dateien ins Projekt.

---

## 2. Getroffene Entscheidungen

- **Migrations-Reihenfolge:** „von innen nach außen" — pure core logic zuerst,
  dann data, dann scene, dann UI.
- **Test-Stack:** **Vitest** (nicht Karma) für Unit-Tests; **Playwright + POM** für e2e.
- **Framework:** Angular 19, **standalone components**, **signals**, strict TypeScript,
  `@app/*` path aliases.
- **Altes System** (`app.js` + `template.html` + `logic.js` + `serve.mjs`) wird
  stück für stück ersetzt; alte Dateien existieren noch, wurden aber **noch nicht gelöscht**.

---

## 3. Aktueller Stand

### 3.1 Increments (git log, alle auf `main`, gepusht nach github)
| Commit | Increment |
|---|---|
| `a242389` | Handoff todo.md: rename + unseen.co restyle tasks |
| `a5eba66` | Layout measurement script (UI harness) |
| `ba34070` | Brand rename to `swipe-` naming |
| `5f6a66d` | Increment 2: unseen.co restyle + media-query migration |
| `6439893` | **Increment 3:** Angular skeleton + core logic ported to TypeScript |
| `389d92e` | **Increment 4:** Data layer — adapters, storage, fetch |
| `e4b7f35` | **Increment 5:** 3D scene — architectural pastel world |
| `f977052` | **Increment 6:** UI layer — Angular components + data service |
| `a0bef47` | **Increment 7:** Cursor-reactive water + drag physics |
| `bcd4896` | **Increment 8:** Post effects + petals |
| `526f9b8` | **Increment 9:** Playwright POM specs |
| `ce1059f` | **Increment 10:** „Final verification + cleanup" |

### 3.2 Datei-Anzahl pro Layer (aktuell)
- **core:** 7 Dateien — `model/item.ts`, `pool.ts`, `session.ts`, `modes/mtg.ts`,
  `modes/geschenke.ts`, `modes/index.ts`, `index.ts`.
- **data:** 7 Dateien — `adapter.ts`, `mtg-adapter.ts`, `geschenke-adapter.ts`,
  `storage.ts`, `fetch.ts`, `data.service.ts`, `index.ts`.
- **scene:** 14 Dateien — `scene.ts`, `arches.ts`, `water.ts`, `cursor-water.ts`,
  `sphere.ts`, `grass.ts`, `sky.ts`, `petals.ts`, `post.ts`, `post-effects.ts`,
  `drag-physics.ts`, `typography.ts`, `menu.ts`, `index.ts`.
- **ui:** **0 Dateien** (komplett leer — `src/app/ui/` existiert nicht).

### 3.3 Was bereits funktioniert / fehlt
- **41 Unit-Tests bestehen** (`npx vitest run`).
- **Build kompiliert** (`npx ng build` → `main.js` 111.94 kB, `styles.css` 5.46 kB).
- Aber: `app.component.ts` ist eine **Hülle mit Stub-Methoden**; `DataService` wird
  **nie aufgerufen**; `decide()`, `undo()`, `copyLink()`, `ngOnInit()` sind **leere Stubs**;
  `loadModeData()` wird **nie aufgerufen**; die **gesamte Szene ist verwaist**
  (nie instantiiert, kein Animations-Loop, kein canvas-binding).

---

## 4. Subagent-Review-Befunde (3 Reviews — die zu korrigierenden Fehler)

### 4.1 UI-Review
- Migration ≈ 30 % fertig; `src/app/ui/` ist ein **leerer Ordner**.
- `app.component.ts` ist eine **Hülle mit Stub-Methoden**.
- `DataService` wird **nie aufgerufen**.
- `decide()`, `undo()`, `copyLink()`, `ngOnInit()` sind **leere Stubs**.
- `loadModeData()` wird **nie aufgerufen**.

### 4.2 Scene-/3D-Review
- Die **gesamte Szenen-Layer ist verwaist** (nie instantiiert, kein Animations-Loop,
  kein canvas-binding).
- TypeScript-Compile-Fehler: **TS2440** (`triggerRipple` import/local collision),
  **TS2308** (ambivalenter re-export in `index.ts`).
- **Duplikat-Dateien:** `water.ts` vs `cursor-water.ts` und `post.ts` vs `post-effects.ts`
  (`index.ts` exportiert das **falsche** Duplikat).
- „post-processing" ist **fake** (world-space planes, kein EffectComposer).
- chromatic aberration shader gibt **vollständig transparent** aus.
- `uRippleTime` wird **nie incrementiert**.
- kein mode-color system, keine pointer parallax, kein visibilitychange handler,
  keine disposal.

### 4.3 Data-Review
- `data.service.ts` nutzt den **falschen 4. fetch endpoint** (`ep.suggestions` statt
  der Deck-Liste `/mtg/suggestions.json`).
- `likedMap`/`givenMap` werden in `updateState` gesetzt, sind aber **nicht im
  `AppState`-Interface**, sondern werden stillschweigend verworfen.
- `loadMtgData`/`loadGeschenkeData` setzen **nie** `currentCards`/`suggested`/`liked`/
  `session`/`archLink`/`personKey`.
- **keine** `save*`-Methoden (`postJSON` wird nie aufgerufen).
- **kein** `fetchCardData` (Server-Proxy `/mtg/card?name=`, Scryfall-Fallback, Cache).
- **kein** error handling/overlay.

---

## 4.5 Geplante UI-Änderungen (Deep Redesign — das vollständige Ziel)

> **Dieser Abschnitt ist die vollständige, detaillierte Spezifikation der geplanten
> UI-Änderungen.** Er muss vor dem Weitereinbau **exakt** umgesetzt werden — die
> unten genannten Entscheidungen sind **nicht verhandelbar** und ersetzen die alte
> „editorial/night"-Thematik (`template.html`) vollständig.

### 4.5.1 Menüführung (rethought)

- **Nummerierte Menüpunkte:** `01 Karten · 02 Commanders` (mtg) bzw. analog für
  geschenke — keine reinen Text-Buttons, sondern **nummerierte** Einträge.
- **Mode-Wahl-Screen beim Start:** ein eigener, vollflächiger Screen, auf dem der
  Nutzer den Mode (mtg / geschenke) und optional den Feature-Tab (cards / commanders)
  wählt, **bevor** die eigentliche App lädt.
- **Draggable, unendliches Raster** für den deck/person picker: kein normales
  Dropdown, sondern ein **horizontal ziehbares, unendliches Raster** (Karten/Personen
  als Kacheln), das sich per Drag/Scroll durch alle Einträge bewegen lässt.
- **Eigens gestalteter Cursor:** ein **dünner Faden mit Glow** ersetzt den
  Standard-Cursor (CSS `cursor: none` + eigener, folgender Cursor-Dom).
- **Dünne schwebende Schicht über der 3D-Welt:** alle UI-Leisten sind **transparente
  Leisten mit Blur** (`backdrop-filter: blur()`), die über der 3D-Welt schweben —
  kein opaker Panel-Hintergrund.

### 4.5.2 Typografie

- **Zwei Schriften in einer Zeile:**
  - **Kursiv-Serif:** `Playfair Display` (italic) für den ersten Teil.
  - **Grotesk:** `Archivo` für den zweiten Teil.
  - Beispiel: *„swipe" (Playfair italic) + „anything" (Archivo)*.
- **Cursor-reactive / blurry typography:** der mode-name verformt sich, „verschmiert"
  und neigt sich wie **Tinte in Wasser** — reagiert auf die Cursor-Position
  (blur, skew, offset), ohne dass der Nutzer etwas klicken muss.
- **Keine separaten Paletten pro Mode:** Modi werden durch **Emoji + Name**
  unterschieden, **nie** durch separate Farbschemata.

### 4.5.3 3D-Szene / Bühne (unseen.co Design-Sprache)

- **Eine stille 3D-Welt als ganze Bühne** — kein gescrollter Side, ein Raum, in dem
  man sich bewegt.
- **Architektonische Welt** — Bögen, Treppen, Wasser, Kugel, Fenster, Gras
  (ersetzt den alten „Fantasie-Nachthimmel": Sterne, Kristalle, Orbs, Feuerfliegen,
  Spires, Nebel, Auroras, Kometen).
- **Cursor-reactive water:**
  - **Planare Reflexion** + **Fluid-Ripple-Simulation** (echte Wellen, nicht nur
    Textur-Versatz).
  - **„click & hold"** drückt in die Oberfläche; **Loslassen** löst eine Welle aus.
  - Die Welle **breitet sich aus** und **dämpft sich** physikalisch korrekt ab.
- **Post-processing (echte Pipeline, kein fake):**
  - **Filmkorn/Grain** (animiertes Korn über dem Render).
  - **Chromatische Aberration** (sichtbar, nicht transparent — RGB-Channels werden
    leicht versetzt).
  - **Vignette** (dunkle Ränder).
  - **Fallende Kirschblütenblätter** (statt Feuerfliegen).
  - Alles über einem **echten EffectComposer** (nicht world-space planes).
- **Ziehen statt Scrollen:** Parallaxe-Kamera folgt der Maus; Karten bleiben swipe-bar.
- **Ruhe & „zurückkommen-Wollen":** pastellfarbene Töne, einfache architektonische
  Strukturen, keine Ablenkung.

### 4.5.4 Layout (alle Komponenten — vollständig)

- **topbar** — Logo (`swipe-anything`), mode-buttons (mtg / geschenke), feature-tabs
  (nur mtg: cards / commanders).
- **stage + stack** — die Karte als zentrales Element; **ghost cards** (die nächsten
  2 Karten als Andeutung im Hintergrund); **badges** like/nope, die beim Drag
  appearing.
- **actions** — like / nope / undo Buttons; **drag/tilt** (die Karte neigt sich beim
  Drag physikalisch).
- **panels** — liked / suggested; **row-interactions**: click = copy (Format
  `1x <card name>` bzw. `- <gift name>`), hover = preview (nur mtg: Kartenbild
  erscheint über der aktuellen Karte).
- **picker** — chip + menü; **keyboard-navigation** (Pfeiltasten, Enter),
  **outside-click** schließt; draggable, unendliches Raster (siehe 4.5.1).
- **zoom overlay** — Space zoomt die aktuelle Karte Vollbild; Pfeiltasten like/nope
  im Zoom; Escape schließt.
- **preview** — Kartenbild beim Hover über eine Zeile (nur mtg; geschenke zeigt
  Text + Emoji, kein Kartenbild).
- **toast** — Benachrichtigungen (z. B. „Karte kopiert", „Fehler beim Speichern").
- **hint** — dezenter Hinweis auf Tastenkürzel.
- **overlay (error)** — Fehler-Overlay, wenn Daten nicht geladen werden können.
- **progress** — Fortschrittsbalken (wie viele Karten übrig).
- **tabs** — nur mtg (cards / commanders).
- **badge** — Counter auf dem match-button (wie viele Karten geliked).
- **empty-state** — Zusammenfassung am Ende des Pools („Alle Karten geswiped").

### 4.5.5 Interaktionen (vollständig)

- **hover = preview** (nur mtg): Kartenbild erscheint über der aktuellen Karte.
- **click = copy**: Klick auf eine Zeile kopiert den Namen (mit `execCommand`-Fallback).
- **drag/tilt**: die Karte neigt sich physikalisch beim Drag; Loslassen entscheidet.
- **keyboard shortcuts:**
  - `←` / `→` entscheiden (like / nope).
  - `Space` zoomt.
  - `Escape` schließt (zoom, panels, picker).
- **mode-switch**: mtg ↔ geschenke, in `swipe-mode` persistiert (localStorage).
- **DataService in Komponenten einbinden:** `ngOnInit` ruft `load`; alle Komponenten
  delegate an den `DataService` (signals-based state).

### 4.5.6 i18n strings pro mode

- **mtg:** englische UI-Strings (`LIKE`, `NOPE`, `suggested`, `liked`, …).
- **geschenke:** deutsche UI-Strings (`Gefällt mir`, `Nö`, `Vorschläge`, `Geschenke`, …).
- **Keine separaten Paletten:** beide Modi teilen die gleiche Design-Sprache
  (pastell, architektonisch), werden aber durch **Emoji + Name** unterschieden.

---

## 5. Referenz-Datenmodell (Source of Truth — exakt nachbilden)

### 5.1 MTG (gekeyt nach Archidekt-Link)
- `/mtg/suggestions.json` → `{ version, current: {link:[cards]}, deck: {link:[cards]},
  meta: {link: {name, commander, colors, colorIdentity}} }`
- `/mtg/suggested.json` → `{ version, suggested: {link:[cards]} }`
- `/mtg/liked.json` → `{ version, liked: {link:[cards]} }`
- `/mtg/commander-*.json` → gleiche Shapes (commanders feature)
- POST-Endpoints: `/mtg/suggestions`, `/mtg/suggested`, `/mtg/liked`
  (bei feature=commanders mit `commander-` Präfix).

### 5.2 Geschenke (gekeyt nach Personen-Slug)
- `/geschenke/suggestions.json` → `{ version, current: {key:[gifts]}, given: {key:[gifts]},
  meta: {key: {name, occasion, budget, ...}} }`
- `/geschenke/suggested.json` → `{ version, suggested: {key:[gifts]} }` (disjunkt zu liked)
- `/geschenke/liked.json` → `{ version, liked: {key:[gifts]} }`
- POST-Endpoints: `/geschenke/suggestions`, `/geschenke/suggested`, `/geschenke/liked`.
- Ein Gift ist `{ name, description? }`.

### 5.3 App-State (fließendes Datenmodell — im neuen Modell als Signal-Store)
`feature` (`cards`|`commanders`), `archLink`, `personKey`, `decks`, `people`, `meta`,
`deckMeta`, `currentMap`, `suggestedMap`, `currentCards`, `deckCards`, `givenCards`,
`suggested`, `liked`, `session`, `undoStack`, `swipeTimer`, `cache` (Map), `animating`,
`zoomed`, `wasZoomed`, `lastOverCard`.

---

## 6. Verbleibende Arbeit

### 6.1 Data-Layer
- [x] 4. Endpoint in `loadMtgData`: **immer** die geteilte Deck-Liste
      `/mtg/suggestions.json` laden (nicht `ep.suggestions`).
- [x] State-Modell: `currentCards`/`suggested`/`liked`/`deckCards`/`givenCards` aus den
      Maps ableiten; nicht existierende Felder `likedMap`/`givenMap` entfernen.
- [x] `buildSession()` pro Mode implementieren (mtg: `{name}`-Objekte; geschenke:
      Gift-Objekte; Exclusions: mtg `{deck, suggested}`, geschenke `{given, suggested}`).
- [x] `saveCurrentCards`/`saveSuggested`/`saveLiked` über den Adapter exponieren.
- [x] `fetchCardData` (Server-Proxy `/mtg/card?name=` + Scryfall-Fallback + Cache).
- [x] Fehler-Handling + Fehler-Overlay.
- [x] `loadModeData()` beim Init aufrufen (wird aktuell nie aufgerufen).

### 6.2 Szene (Three.js)
- [x] Duplikate auflösen: `water.ts` vs `cursor-water.ts`, `post.ts` vs `post-effects.ts`
      (eine Version behalten, `index.ts` korrigieren).
- [x] TS-Fehler fixen: TS2440 (`triggerRipple` import/local collision), TS2308
      (ambivalenter re-export in `index.ts`).
- [x] `SceneService`: Three.js-Szene instantiieren, rAF-Loop, canvas binden
      (`ElementRef`/`@ViewChild`).
- [x] `pointermove`/`resize`/`visibilitychange` handhaben; bei destroy **disposen**.
- [x] `uRippleTime` incrementieren (wird aktuell nie hochgezählt).
- [x] Echte Post-Processing über **EffectComposer** (nicht world-space planes);
      chromatic aberration muss **sichtbar** outputten (nicht transparent).
- [x] Mode-Farbsystem + Pointer-Parallaxe.
- [x] Review-Fixes S1–S15 (Wasser-Rewrite als `Reflector`+Shader, Disposal,
      Licht-Parität, Petals, Pointer-Tracking, WebGL-Fallback, …).
      Offen bleibt nur das optionale S17 (Topbar-Typografie-Lean-Glättung).

### 6.3 UI-Layer (aktuell leer)
- [x] topbar (logo, mode-buttons).
- [x] stage + stack (Karte, ghost cards, badges like/nope).
- [x] actions (like/nope/undo).
- [x] panels (liked / suggested) mit row-interactions (click=copy, hover=preview).
- [x] picker (chip + menü, keyboard-navigation, outside-click).
- [x] zoom overlay.
- [x] preview (hover, nur mtg).
- [x] toast, hint, overlay (error), progress, tabs (nur mtg), badge, empty-state.
- [x] i18n strings pro mode (en für mtg, de für geschenke).
- [x] keyboard shortcuts, drag/tilt, mode-switch.
- [x] DataService in Komponenten einbinden (`ngOnInit` ruft `load`).
- [x] Review-Fixes U1–U25 (copy-Format via `formatCopyText`, aria/labels, keyboard-Gate
      während mode-select, panels/preview/picker schließen beim Switch, Image-Preload,
      Toast-Re-Key, execCommand-Rückgabewert, progressbar-a11y, …).

### 6.4 Tests
- [x] Vitest unit-tests für die core-logik (aktuell 41 grün).
- [x] Playwright-POM-specs (swipe, mode-switch, panel, copy) → **grün machen**.
- [x] Restliche karma/jasmine-deps aus `package.json` entfernen; karma-builder aus
      `angular.json` löschen (auf vitest umstellen).
- [x] `tsconfig.spec.json` + `npm run typecheck` (app + tests strikt typgeprüft).
- [x] E2E-Ausbau: zoom (+Re-Zoom), picker (switch + `swipe-mtg-deck` persist),
      drag-swipe, empty-state, row-click-copy, mode-select key-gating, per-mode strings.

### 6.5 Review & Cleanup
- [x] Subagent-review des gesamten Codes im höchsten Maßstab.
- [x] Alle gefundenen Fehler korrigieren.
- [x] Alte vanilla-js-dateien löschen (`app.js`, `template.html`, `logic.js`, `build.js`,
      alte `test/*.js`, `.ui-harness/`). **`serve.mjs` bleibt** — es ist Teil des neuen
      Stacks (serviert `dist/` + Daten-API auf :4173, e2e hängt daran).
- [ ] **Diese `todo.md` erst am Ende des rebuilds löschen.**

---

## 7. Toolchain & Git

- **node** v26.12.0, **npm** 11.20.0.
- **three** `^0.170.0` (altes `template.html` nutzte `three@0.160.0` via CDN importmap).
- **Angular** `^19.0.0`.
- **Git:** alle Increments werden direkt auf `main` committen und nach
  `https://github.com/FabianSieper/swipe-anything.git` gepusht.
- Die alte vanilla-js-Szene (`app.js`, `logic.js`, `template.html`, `build.js`), die alten
  `test/*.js` und `.ui-harness/` sind gelöscht. `serve.mjs` bleibt (neuer Stack).
- `test/` enthält nur noch TS-Tests (`core/*`, `data/*`); `vitest.config.ts` included
  `test/**/*.test.ts`.
- `angular.json` nutzt keinen karma-builder mehr; `npm run typecheck` prüft app + tests.

---

## 8. Verifikation pro Increment

- [x] `npx ng build` → Build erfolgreich.
- [x] `npx vitest run` → alle tests grün.
- [x] `npx playwright test` → e2e grün.
- [x] Screenshots (1440×900, beide Modi) gesichtet: neues Design-Format sichtbar.
- [x] Increment direkt auf `main` committen/pushen.

---

## 9. Offene Design-Frage (vor dem Weitereinbau klären)

- **Welche Szene ist das Ziel?** Die Anforderungen sagen: unseen.co
  (architektonischer Raum: Bögen, Treppen, Wasser, Kugel, Gras, Himmel). Die **neuen**
  Szenen-Module implementieren das. Aber die **alte** `template.html`-Szene ist eine
  andere „editorial palette"-Nacht-Thematik.
  → **Klarstellung nötig**, bevor die Szene weitergebaut wird: die alte Szene wird
  **ersetzt** (unseen.co ist das Ziel), nicht mitgenommen.
