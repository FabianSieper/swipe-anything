# MIGRATION-PLAN — Swipe → Angular + TypeScript

> Working document. Keep up to date. **Deleted at the end of the migration** (per request).
> Last updated: 2026-12-04 (init).

## 0. Goal & non-negotiables

Rebuild the swipe app (modes `mtg` = card suggestions, `geschenke` = gift ideas) as a
maintainable **Angular + TypeScript** codebase. Preserve **every use case**:

- data loading (suggestions / suggested / liked, per mode + per deck/person)
- swipe / like / dislike / undo
- deck / person picker
- copy list (liked, suggested)
- panels (liked / suggested), overlay (error), preview, zoom, toast, hint
- keyboard shortcuts (← reject, → like, Space zoom), mode switch
- 3D background

Replace the **design language** with the unseen.co language: architectural pastel space
(arches, steps, still water, floating sphere, sky windows, grass), cursor-reactive water
(planar reflection + ripples), cursor-reactive typography (warped title), film grain /
chromatic aberration / vignette, falling petals, reworked menu/navigation.

## 1. Current architecture (source of truth for behaviour)

| File | Role |
|---|---|
| `logic.js` | pure core (no DOM/fetch): `normalizeName`, `itemName`, `normalizeKey`, `buildPool`, `createSession`, `MODES` |
| `app.js` | UI logic: `STRINGS`, `ADAPTERS` (endpoints/storageKey/picker/save), data loading, swipe/like/dislike/undo, picker, panels, preview, zoom, keyboard, copy, mode switch |
| `template.html` | markup + CSS + Three.js 3D background (`buildBackground`, `EDITORIAL_PALETTE`, `MODE_PALETTES`, `applyModeColors`) |
| `build.js` | inlines `logic.js` + `app.js` into `dist/index.html` |
| `serve.mjs` | local server on :4173 |
| `.ui-harness/` | Playwright screenshot/measure harness |

## 2. Target architecture (Angular + TS)

```
src/
  app/
    core/                  # pure logic, typed, unit-tested  (port of logic.js)
      model/               # item, session, mode interfaces
      session.ts           # createSession state machine
      pool.ts              # buildPool
      modes/               # mtg.ts, geschenke.ts (normalizeItem/applySwipe/formatCopyText)
    data/                  # adapters + endpoints + storage (typed), fetch
      adapter.ts           # interface ModeAdapter
      mtg-adapter.ts
      geschenke-adapter.ts
      storage.ts           # localStorage persistence
    scene/                 # Three.js architectural space (typed, framework-agnostic)
      scene.ts             # renderer/camera/lights/loop
      water.ts             # planar reflection + cursor ripples
      arches.ts            # arches, steps, sky windows
      sphere.ts            # floating iridescent sphere
      grass.ts             # instanced wind-blown grass
      petals.ts            # falling petals
      post.ts              # grain, chromatic aberration, vignette
    ui/                    # Angular components (standalone)
      topbar/ stage/ card/ picker/ panel/ preview/ zoom/ toast/
  main.ts
  index.html
  styles/
e2e/                      # Playwright POM tests
  pages/                   # page objects
  *.spec.ts
```

## 3. Testing strategy

- **Unit tests (few, central core logic only):** pure functions — `normalizeName`,
  `itemName`, `normalizeKey`, `buildPool`, `createSession`, `MODES[*].normalizeItem/
  applySwipe/formatCopyText`. Run with the existing `node --test` against the compiled
  core, or Vitest/Karma if available.
- **UI tests (Playwright, Page Object Model):** one page object per surface
  (TopbarPage, StagePage, PickerPage, PanelPage, ...), specs drive real interactions.

## 4. Coding conventions → skill files

Create/update skill files in the project (`.agents/skills/` or `skills/`) capturing:
self-explaining code (descriptive names, no abbreviations, explicit types, no magic
numbers), module layout, naming, comment style, test conventions. See §7.

## 5. Environment (toolchain) — FIXED

The Homebrew node binary was linked to `libllhttp.9.4.dylib`, but `opt/llhttp` had been
moved to 9.5.0 (which only ships `libllhttp.9.5.dylib`), so `node`/`npm` failed to start
(the shebang `/usr/bin/env node` also strips `DYLD_*`, so an env-var workaround was
unreliable).

**Fix applied:** added a compatibility symlink in the active llhttp cellar so the name
node expects resolves:
`/opt/homebrew/Cellar/llhttp/9.5.0/lib/libllhttp.9.4.dylib -> libllhttp.9.5.0.dylib`.
`node`, `npm`, `npx` and the npm registry are now all reachable without any workaround.

## 6. Migration steps (increments; each verified + committed)

- [ ] **I0** — plan file + conventions skill files written.
- [ ] **I1** — project skeleton: `package.json`/`angular.json`/`tsconfig` (strict), `src/` layout, styles.
- [ ] **I2** — port `core/` (pure logic) to TS + unit tests green.
- [ ] **I3** — port `data/` (adapters, storage, fetch) to TS.
- [ ] **I4** — scene: architectural space (arches, steps, water, sphere, grass, sky) in TS.
- [ ] **I5** — scene: cursor-reactive water (planar reflection + ripples) + drag physics.
- [ ] **I6** — UI components (topbar, stage, card, picker, panels, preview, zoom, toast).
- [ ] **I7** — cursor-reactive typography (warped title) + menu/navigation rework.
- [ ] **I8** — post effects (grain, chromatic aberration, vignette) + petals.
- [ ] **I9** — Playwright POM specs green; screenshots reviewed.
- [ ] **I10** — final verify (build, tests, grep for old brand, no keyframes), commit, push.
- [ ] **I11** — delete this plan file.

**Status:** I0 in progress (plan + conventions). Toolchain fixed (see §5).

## 7. Conventions (to encode in skill files)

- Self-explaining code: names describe intent; no single-letter vars outside tight loops;
  no magic numbers (named constants); explicit return types on public APIs.
- Modules: one concern per file; `core/` pure (no DOM); `scene/` framework-agnostic;
  `ui/` thin components delegating to services.
- No `@keyframes`/`animation:` (transitions-only), per existing constraint.
- Tests: unit only for pure core; UI covered by Playwright POM.
