# TODO — Swipe-Anything: Restyle & Rename

> **Stand:** 2026-12-04. Die laufenden Änderungen sind gepusht (bis Commit `a594f34`).
> Diese Datei listet die **ausstehenden** Aufgaben, bis der finale Plan umgesetzt ist:
> vollständige "tinder"-Entfernung + unseen.co-Restyle (helle Editorial-Basis, neutrale
> Monochrom + einzelner Rosé-Akzent, Archivo + Playfair Display, transitions-only).
>
> **Übersprungene Dateien (explizit out of scope — "Tinder" darf hier bleiben):**
> `README.md`, `SPEC.md`, `.agents/skills/*`

---

## 1. "tinder" → neutral (restliche Bezeichner & sichtbarer Text)

Alle sichtbaren Texte und internen Bezeichner müssen frei von "tinder" sein.
**Naming-Konvention:** `swipe-` Präfix (consistent mit dem app.js-Header-Kommentar L5,
der bereits `swipe-mode` nennt). Neue Keys: `swipe-mode`, `swipe-mtg-deck`, `swipe-geschenke-person`.

**Achtung:** Renaming der localStorage-Keys setzt den gespeicherten Zustand bestehender
Nutzer zurück (Modus, aktives Deck/Person) — akzeptiert.

### app.js
- [ ] L118: `storageKey: "mtg-tinder-deck"` → `storageKey: "swipe-mtg-deck"`
- [ ] L185: `storageKey: "geschenke-tinder-person"` → `storageKey: "swipe-geschenke-person"`
- [ ] L1398: `localStorage.setItem("tinder-mode", mode)` → `localStorage.setItem("swipe-mode", mode)`

### template.html
- [ ] L6: `<title>MTG Tinder</title>` → `<title>MTG</title>`
- [ ] L463: `localStorage.getItem('tinder-mode')` → `localStorage.getItem('swipe-mode')`
- [ ] L468: `document.title = de ? 'Geschenke-Tinder' : 'MTG Tinder'` → `'Geschenke' : 'MTG'`
- [ ] L477: Logo-Text `MTG <strong>Tinder</strong>` → nur `MTG` (ohne `<strong>Tinder</strong>`)

### serve.mjs
- [ ] L1: Kommentar `Local server for the unified Tinder app` → `…unified Swipe app`
- [ ] L371: `console.log(\`Tinder (MTG + Geschenke) running: …\`)` → `Swipe (MTG + Geschenke) running: …`

### .ui-harness/shot.mjs
- [ ] L24: `localStorage.setItem("tinder-mode", m)` → `localStorage.setItem("swipe-mode", m)`

**Abschluss-Check:** `grep -rin "tinder" .` (ohne `dist/`, `node_modules`, `/tmp`) muss
leer sein — außer den oben genannten übersprungenen Dateien.

---

## 2. unseen.co-Restyle (template.html)

Ziel-Look: **helle Editorial-Basis, neutrale Monochrom + einzelner Rosé-Akzent**,
Schriften **Archivo** (sans, ersetzt Neue Montreal) + **Playfair Display** (serif,
ersetzt Saol Display), **transitions-only** (keine keyframes).

### 2a. Palette & Typografie
- [ ] `:root` (template.html L12–44): dunkles/Neon-Palette (`#0c0a14`, `#8b6bff`,
      `#ff5fa2`, `#3ddc84`, `#ff4d6d`, …) ersetzen durch neutrale Monochrom + Rosé-Akzent:
      - **Weiß/warm-neutrale Töne:** `#fff`, `#faf6f4`, `#f1edeb`
      - **Grautöne:** `#d6d6d6`, `#cacaca`, `#c5c5c5`, `#424242`, `#e7e7e7`
      - **Dunkler Text:** `#212121`
      - **Einzelner Rosé-Akzent:** `#f6c8c3`
- [ ] `body[data-mode="geschenke"]` Override (L45–73): gleiche neutrale + Rosé-Sprache.
      Modi bleiben über **Emoji + Name** unterscheidbar, **nicht** über eine separate Palette.
- [ ] Schriftarten laden: **Archivo** (sans) + **Playfair Display** (serif) via Google Fonts.

### 2b. Transitions-only Animationsmodell
unseen.co verwendet **transitions, keine keyframes** (0 `@keyframes`, 0 `animation:`).
- [ ] Die **14 `@keyframes`** in template.html konvertieren oder entfernen:
      `stage-in` (L104), `topbar-in` (L105), `mode-fade` (L106), `picker-menu-in` (L202),
      `emoji-float` (L270), `card-pop` (L388), `pulse` (L390), `btn-pulse` (L391),
      `logo-glow` (L397), `toast-in` (L401), `panel-row-in` (L406), `overlay-in` (L417),
      `zoom-in` (L422), `preview-in` (L427).
- [ ] Bestehende `transition`-Dauern/Easings an unseen.co anpassen:
      - **Easings:** `cubic-bezier(.87,0,.13,1)`, `cubic-bezier(.16,1,.3,1)`, `cubic-bezier(.19,1,.22,1)`
      - **Dauer:** `.5s` / `.7s` / `1s` (in der Referenz dominieren `.4s` und `.5s`)

### 2c. Struktur-Regeln (von unseen.co)
- [ ] `.container { max-width: 80rem; padding: 0 1rem/2rem; }`
- [ ] `.btn--regular .btn__inner { border-radius: 1.5rem; padding: calc(.8rem - 2px) 1.5rem; }`
- [ ] `.btn--circle { height: 3.7rem; }`
- [ ] `html { font-size: clamp(14px, 1vw, 38px); }`
- [ ] `html { scrollbar-width: none; }`; body `overflow-x: hidden` + ausgeblendte Scrollbars
- [ ] `::selection { background: #fff; color: #212121; }`

### 2d. 3D-Hintergrund (Three.js) umpaletten
- [ ] `MODE_PALETTES` (template.html L607–620) + `applyModeColors` (L795–812) auf die
      neutrale Editorial-Sprache umstellen (aktuell dunkel/Neon).

---

## 3. Media-Query-Migration (Topbar darf nie überlaufen)

- [ ] `@media (max-width: 760px)`-Block (template.html L434–447) auf das **Fixed-Slot-Modell**
      migrieren, damit die Topbar bei ≤760px nie überläuft:
      - `.picker-btn-text { max-width: 108px; }` (L443) → durch Fixed-Slot-Modell ersetzen.
      - Zähler/Pickers/Panelen sollen **feste Breiten-Slots** bekommen
        (`min-width`/`flex-basis` + `font-variant-numeric: tabular-nums`).
      - Textspalte `flex: 1; min-width: 0`, damit sie schrumpft/ellipsiert statt Überlauf zu erzwingen.

---

## 4. Verifikation

- [ ] `node build.js` ausführen (baut `dist/index.html` aus `template.html`).
- [ ] `node --test` ausführen (aktuell **56 Tests**, müssen bestehen bleiben).
- [ ] Topbar bei 390px verifizieren:
      `node .ui-harness/shot.mjs <out.png> --width=390 --height=844 --mode=mtg`
      (und `--mode=geschenke`).
- [ ] Ganzes Repo nach `tinder|Tinder` durchsuchen (ohne `dist/`, `node_modules`, `/tmp`) —
      muss leer sein (außer den übersprungenen Dateien).

---

## 5. Commit & Push

- [ ] Fertiges Increment direkt auf `main` committen/pushen.