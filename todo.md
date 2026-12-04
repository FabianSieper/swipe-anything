# TODO — Swipe-Anything: Deep redesign (unseen.co design language)

> **Stand:** 2026-12-04. Increment 1 (Rename) + 2 (Restyle) sind fertig, aber der
> visuelle результат wurde abgelehnt: „nur die Farben geändert". Diese Datei ist der
> **Deep-Redesign-Plan**: nicht nur Farben tauschen, sondern das gesamte
> Design-Format — 3D-Raum, cursor-adaptive Oberfläche, cursor-reactive Typografie,
> Menüführung, visuelle Effekte.
>
> **Was bleibt (Use-Cases, nicht verhandelbar):** Daten laden, swipe/like/dislike/undo,
> deck/person picker, copy list, panels, preview, zoom, keyboard, mode-switch.
> **Was ersetzt wird:** die 3D-Szene („Fantasie-Nachthimmel"), die Typografie-Inszenierung,
> die Menüführung, die Effekte.

---

## 0. Design-Prinzipien (von unseen.co)

- **Eine stille 3D-Welt als ganze Bühne** — kein gescrollter Side, ein Raum, in dem man sich bewegt.
- **Ziehen statt Scrollen** — Parallaxe-Kamera folgt der Maus; Karten bleiben swipe-bar.
- **Ruhe & „zurückkommen-Wollen"** — pastellfarbene Töne, einfache architektonische Strukturen, keine Ablenkung.
- **Typografie als Material** — der Titel verwandelt Lesen in Berühren (cursor-reactive).
- **Zwei Schriften in einer Zeile** — Kursiv-Serif (`Playfair`) + Grotesk (`Archivo`).
- **Filmkorn über dem Render** — die 3D-Szene wirkt wie ein Foto eines gebauten Sets.

---

## 1. 3D-Raum: architektonische Pastell-Welt (ersetzt „Fantasie-Nachthimmel")

Aktuell: Sterne, Kristalle, Orbs, Feuerfliegen, Spires, Nebel, Auroras, Kometen.
Neu: eine **architektonische Welt** — Bögen, Treppen, Wasser, Kugel, Fenster, Gras.

- [ ] **Entfernen:** `makeGlowTexture`-Sterne-Field, wireframe-Kristalle, orb-sprites,
      fireflies-points, spires (cones), nebula, auroras, comet.
- [ ] **Bogenarkaden** — zwei bis drei große Bögen, die den Raum rahmen und den Blick
      auf die Karte lenken. (Torus-Halbe / Box-Segmente.)
- [ ] **Treppen, die in Wasser hinabführen** — die Karte „steigt aus dem Wasser auf".
      Gestapelte Boxen als Stufen.
- [ ] **Stille Wasserfläche** als Ebene **unter** der Karte — die Oberfläche, auf der sich
      der Cursor auswirkt.
- [ ] **Helle Fenster „Himmel"** — harte Lichtquellen, die den Raum durchfluten.
- [ ] **Eine einzelne, schwebende Kugel** (iridescent) als ruhiger Anker — kein Wirbel
      aus Partikeln.
- [ ] **Instanzierte, „vom Wind bewegte" Grashalme** am Boden — statt Feuerfliegen.

---

## 2. Cursor-adaptive Oberfläche (Wasser)

- [ ] **Planare Reflexion** auf der Wasserfläche (Spiegelung der Bögen/Karte).
- [ ] **Fluid-Simulation** — Wellen, die sich vom Cursor ausbreiten und überschlagen.
- [ ] **„Click & Hold"** — gedrückter Cursor drückt in die Oberfläche (Raycast auf die
      Welle), Loslassen löst eine kurze Ripple-Welle aus.
- [ ] **Drag-Physik** — Karten kippen mit der Maus (`rotateX/rotateY`) mitVelocity-Kurven.

---

## 3. Cursor-reactive Typografie

- [ ] Der Mode-Name (MTG/Geschenke) **verformt sich, „verschmiert" und neigt sich** wie
      Tinte in Wasser, wenn der Cursor darüber fährt (SVG-Filter / canvas-overlay).
- [ ] **Zwei Schriften in einer Zeile** — Mode-Name in Serif, Label in Grotesk.

---

## 4. Visuelle Effekte & Post-Processing

- [ ] **Filmkorn/Grain** über dem gesamten Render.
- [ ] **Chromatische Aberration** an den Rändern.
- [ ] **Vignette** — sanfte Abdunkelung an den Ecken.
- [ ] **Partikel** — fallende **Kirschblütenblätter** statt Feuerfliegen.
- [ ] **Noise + Überlagerung** in der letzten Post-Pass.

---

## 5. Menüführung

- [ ] **Nummerierte Menüpunkte** — z. B. `01 Karten · 02 Commanders`.
- [ ] **Mode-Wahl-Screen** beim Start (MTG vs. Geschenke) statt klassischem Dropdown.
- [ ] **Horizontal ziehbares, unendliches Raster** für den deck/person picker.
- [ ] **Eigener, gestalteter Cursor** (dünner Faden mit Glow) als Signatur.
- [ ] **Dünne, schwebende Schicht** über der 3D-Welt — transparente Leisten mit Blur.

---

## 6. Verifikation & Commit (pro Increment)

- [ ] `node build.js` → `dist/index.html` baut.
- [ ] `node --test` → 56 Tests bestehen.
- [ ] Screenshots (1440×900, beide Modi) gesichtet: neues Design-Format sichtbar.
- [ ] Kein altes Brand, keine `@keyframes`/`animation:`, Transitions-only.
- [ ] Increment direkt auf `main` committen/pushen.
