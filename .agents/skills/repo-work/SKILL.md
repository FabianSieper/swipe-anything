---
name: repo-work
description: How to work in the swipe-anything repo — reading and maintaining the REQUIREMENTS.md ground truth, the verification gates, the layering rules and the code conventions. Use for ANY change to this repository (features, fixes, docs, tests).
---

# Working in swipe-anything

This repo is a browser-only Angular 19 + Three.js app with a local static
Node server ("Tinder" for generic suggestions — any topic the user can
name). This skill is the entry point for any agent working here.

## 1. Ground truth first

`REQUIREMENTS.md` (repo root) documents every user flow and functional
requirement as the app behaves today. **It is authoritative.**

- Before changing behavior, read the relevant section of `REQUIREMENTS.md`.
- When your change alters behavior (flows, bookkeeping, copy formats,
  endpoints, keyboard, stage interaction, data model), update
  `REQUIREMENTS.md` **in the same commit**.
- If code and `REQUIREMENTS.md` disagree, treat the file as the intent: fix
  the code or the file deliberately — never leave the gap open.

## 2. Verification gates (before every push)

```bash
npm run build        # Angular production build
npm run typecheck    # tsc strict
npm test             # Vitest unit tests (test/core, test/data)
npm run test:e2e     # Playwright suite against serve.mjs + dist
```

All four must pass — with one exception: **docs-only changes** (Markdown
no build consumes: README.md, REQUIREMENTS.md, `.agents/skills/`) run
`typecheck` + `test` + `build` as a sanity check, skip `test:e2e`, and
name the exception in the commit message. `agent.md` is a build input
(generator → bundled constant, served copy) — changes there are never
docs-only. For visual/scene changes, additionally serve the build
(`node serve.mjs`, port 4173) and screenshot the affected flows with
Playwright before pushing.

## 3. Layering rules

```
src/app/core/    pure logic — no DOM, no fetch; unit-tested (the seam)
src/app/data/    generic adapter, paste import (contract 4), brief,
                 IndexedDB (db.ts), delete core, storage keys, DataService
src/app/scene/   Three.js world — framework-agnostic, knows nothing about Angular
src/app/ui/      thin Angular components + services; delegates logic to services
src/app/i18n/    the single English string table (D89)
serve.mjs        local static server: serves dist/ only (R5 — no API)
.agents/skills/  repo skills (this directory)
```

- The scene never queries the DOM on its own; the UI hands it what it needs
  (e.g. `SceneService.setCardElement`).
- The app is **generic** (R7, D86): there is no category registry and no
  per-topic adapter — a new topic is just a new group `key` filled through
  the paste contract. Do not reintroduce family/feature layering.

## 4. Conventions

Full standards live in `.agents/skills/codebase-architect/SKILL.md`. The
non-negotiables:

- **Self-documenting code**: intent-revealing names, constants with a comment
  explaining *why*, module headers explaining the design. Comments stay in
  English; UI copy is English too — one string table, no language picker
  (D89).
- **Perf work must not change behavior** — optimize allocation/fill rate,
  never the visible result.
- Strict types, standalone components, signals; no `any` without justification.
- Every behavior-affecting change gets e2e coverage where a flow exists.

## 5. Docs policy

- `README.md` — how to run/develop; kept current with the real scene and
  tooling.
- `REQUIREMENTS.md` — the behavioral ground truth (see §1).
- No other spec documents: anything describing app behavior lives in
  `REQUIREMENTS.md`; stale descriptions of removed features are deleted on
  sight (they rot faster than they help).
- LLM-fill skills (`mtg-tinder-*`, `geschenke-tinder-suggestions`) must
  tell the **current** story — the paste contract (`agent.md`, contract 4;
  generic object items, no family/feature fields) and the brief; never the
  contract-3 family payload and never the legacy `data/<family>/…` file
  story (the app has not read it since R1b).