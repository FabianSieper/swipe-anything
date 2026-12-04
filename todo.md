# TODO — Swipe-Anything: Restyle & Rename

> **Stand:** 2026-12-04. Increment 1 (Rename) + Increment 2 (unseen.co-Restyle &
> Media-Query-Migration) umgesetzt & verifiziert (Tests, Build, Grep, 320–760px).
> Diese Datei listet die **ausstehenden** Aufgaben, bis der finale Plan umgesetzt ist:
> vollständige Entfernung des alten Namens + unseen.co-Restyle (helle Editorial-Basis, neutrale
> Monochrom + einzelner Rosé-Akzent, Archivo + Playfair Display, transitions-only).
>
> **Übersprungene Dateien (explizit out of scope — der alte Name darf hier bleiben):**
> `README.md`, `SPEC.md`, `.agents/skills/*`

---

## 1. Umbenennung → neutral (restliche Bezeichner & sichtbarer Text) ✅

Alle sichtbaren Texte und internen Bezeichner wurden auf die `swipe-`-Konvention umgestellt.
**Naming-Konvention:** `swipe-` Präfix (consistent mit dem app.js-Header-Kommentar L5,
der bereits `swipe-mode` nennt). Neue Keys: `swipe-mode`, `swipe-mtg-deck`, `swipe-geschenke-person`.

**Achtung:** Renaming der localStorage-Keys setzt den gespeicherten Zustand bestehender
Nutzer zurück (Modus, aktives Deck/Person) — akzeptiert.

### app.js
- [x] `storageKey: "swipe-mtg-deck"` (Deck-Persistenz, war L118)
- [x] `storageKey: "swipe-geschenke-person"` (Person-Persistenz, war L185)
- [x] `localStorage.setItem("swipe-mode", mode)` (Modus-Persistenz, war L1398)

### template.html
- [x] `<title>MTG</title>` (war L6)
- [x] `localStorage.getItem('swipe-mode')` (war L463)
- [x] `document.title = de ? 'Geschenke' : 'MTG'` (war L468)
- [x] Logo-Text nur `MTG` (ohne `<strong>`-Zusatz, war L477)

### serve.mjs
- [x] Kommentar `Local server for the unified Swipe app` (war L1)
- [x] `console.log(\`Swipe (MTG + Geschenke) running: …\`)` (war L371)

### .ui-harness/shot.mjs
- [x] `localStorage.setItem("swipe-mode", m)` (war L24)

**Abschluss-Check:** ✅ `grep -rin` nach dem alten Markennamen (ohne `dist/`, `node_modules`,
`.agents`) ist leer — außer den oben genannten übersprungenen Dateien.

---

## 2. unseen.co-Restyle (template.html)

Ziel-Look: **helle Editorial-Basis, neutrale Monochrom + einzelner Rosé-Akzent**,
Schriften **Archivo** (sans, ersetzt Neue Montreal) + **Playfair Display** (serif,
ersetzt Saol Display), **transitions-only** (keine keyframes).

### 2a. Palette & Typografie
- [x] `:root` (template.html L12–44): dunkles/Neon-Palette (`#0c0a14`, `#8b6bff`,
      `#ff5fa2`, `#3ddc84`, `#ff4d6d`, …) ersetzt durch neutrale Monochrom + Rosé-Akzent:
      - **Weiß/warm-neutrale Töne:** `#fff`, `#faf6f4`, `#f1edeb`
      - **Grautöne:** `#d6d6d6`, `#cacaca`, `#c5c5c5`, `#424242`, `#e7e7e7`
      - **Dunkler Text:** `#212121`
      - **Einzelner Rosé-Akzent:** `#f6c8c3`
- [x] `body[data-mode="geschenke"]` Override: gleiche neutrale + Rosé-Sprache (ein
      gemeinsames `EDITORIAL_PALETTE`; `MODE_PALETTES` mappt beide Modi darauf).
      Modi bleiben über **Emoji + Name** unterscheidbar, **nicht** über eine separate Palette.
- [x] Schriftarten laden: **Archivo** (sans) + **Playfair Display** (serif) via Google Fonts.

### 2b. Transitions-only Animationsmodell
unseen.co verwendet **transitions, keine keyframes** (0 `@keyframes`, 0 `animation:`).
- [x] Die **14 `@keyframes`** in template.html konvertiert oder entfernt (0 `@keyframes`,
      0 `animation:` verbleiben): `stage-in`, `topbar-in`, `mode-fade`, `picker-menu-in`,
      `emoji-float`, `card-pop`, `pulse`, `btn-pulse`, `logo-glow`, `toast-in`,
      `panel-row-in`, `overlay-in`, `zoom-in`, `preview-in` — auf transitions-only
      (class-based `.open`/`.show`) umgestellt; ambient Endlos-Animationen entfernt.
- [x] Bestehende `transition`-Dauern/Easings an unseen.co angepasst:
      - **Easings:** `cubic-bezier(.87,0,.13,1)`, `cubic-bezier(.16,1,.3,1)`, `cubic-bezier(.19,1,.22,1)`
        als `--ease-swing` / `--ease-out-expo` / `--ease-out-quart`.
      - **Dauer:** `.5s` / `.7s` / `1s`-Skala (`--dur-s` / `--dur-m` / `--dur-l`).

### 2c. Struktur-Regeln (von unseen.co)
Die Regeln werden mit der eigenen Klassenstruktur des Projekts umgesetzt
(`.stage`/`.stack` statt `.container`, `.act`/`.icon-btn` statt `.btn--*`):
- [x] Container-Breite begrenzt: `.stack { width: min(420px, 92vw); }`, Topbar/Stage mit
      festem Padding statt offener `max-width` (kein freier Überlauf).
- [x] Buttons mit eigenem Radius/Polster: `.act`/`.icon-btn`/`.picker-btn` mit
      `border-radius` + `padding` (analog `.btn--regular .btn__inner`).
- [x] Runde Aktionen mit fester Höhe: `.act.like { width/height: 74px; }`,
      `.icon-btn { 42px; }` (analog `.btn--circle { height: 3.7rem; }`).
- [x] `html { font-size: clamp(14px, 1vw, 38px); }`
- [x] `html { scrollbar-width: none; }`; body `overflow-x: hidden` + ausgeblendte Scrollbars
- [x] `::selection { background: #fff; color: #212121; }`

### 2d. 3D-Hintergrund (Three.js) umpaletten
- [x] Ein gemeinsames `EDITORIAL_PALETTE` (template.html) speist `MODE_PALETTES`
      (`{ mtg: EDITORIAL_PALETTE, geschenke: EDITORIAL_PALETTE }`) und `applyModeColors` —
      neutrale Monochrom + einzelner Rosé-Akzent, Glow/Aurora-Texturen grayscale.

---

## 3. Media-Query-Migration (Topbar darf nie überlaufen)

- [x] `@media (max-width: 760px)`-Block auf das **Fixed-Slot-Modell** migrieren, damit die
      Topbar bei ≤760px nie überläuft (gestaffelte Breakpoints 760/740/560/480/380/340):
      - `.picker-btn-text { max-width: 108px; }` → durch Fixed-Slot-Modell ersetzt
        (feste Breiten-Slots pro Breakpoint, Textspalte `flex: 1; min-width: 0` + Ellipsis).
      - Zähler/Pickers/Panelen haben **feste Breiten-Slots**
        (`width`-Slots + `font-variant-numeric: tabular-nums` für `.progress-label`/`.badge-count`).
      - Textspalte `flex: 1; min-width: 0`, damit sie schrumpft/ellipsiert statt Überlauf zu erzwingen.

---

## 4. Verifikation

- [x] `node build.js` ausgeführt (baut `dist/index.html` aus `template.html`) — erfolgreich.
- [x] `node --test` ausgeführt — **56 Tests** bestehen (0 fail).
- [x] Topbar bei 390px verifiziert (und 320–760px gestaffelt): kein Überlauf
      (`scrollWidth === clientWidth`), beide Modi per `shot.mjs` gesichtet.
- [x] Ganzes Repo nach dem alten Markennamen durchsuchen (ohne `dist/`, `node_modules`) —
      leer (außer den übersprungenen Dateien).

---

## 5. Commit & Push

- [ ] Fertiges Increment direkt auf `main` committen/pushen.
