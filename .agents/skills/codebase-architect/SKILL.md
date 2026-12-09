---
name: codebase-architect
description: Coding standards and architectural patterns for the swipe-anything repo (naming, layering, components, testing, comments). Use when writing or reviewing code in this repository; the workflow and ground-truth rules live in the repo-work skill.
---

# Code conventions for the swipe-anything project

This skill captures the coding standards and architectural patterns expected in this project.
The workflow around it (verification gates, `REQUIREMENTS.md` ground truth, docs
policy) lives in the `repo-work` skill.

## Core principles

- **Self-explaining code**: Names should describe intent; no magic numbers or abbreviations.
- **Pure core logic**: The `core/` module has no DOM or side effects — only pure functions and data structures.
- **Framework-agnostic scene**: The `scene/` module manages Three.js; it knows nothing about Angular.
- **Thin UI components**: Angular components delegate all logic to services and stores.
- **Explicit types**: No `any` unless absolutely necessary; prefer generics and type guards.

## Naming conventions

- **Files**: kebab-case for multi-word names (e.g., `card-data.service.ts`).
- **Classes/Interfaces**: PascalCase (e.g., `SwipeSession`, `CardData`).
- **Functions/Variables**: camelCase (e.g., `buildPool`, `normalizeName`).
- **Constants**: SCREAMING_SNAKE_CASE for true constants (e.g., `MAX_POOL_SIZE`).

## Module structure

```
src/app/
  core/           # Pure logic, typed, unit-tested (no DOM, no API calls)
  data/           # Generic adapter, paste import (contract 4), brief, IndexedDB, delete core, DataService
  scene/          # Three.js architectural space (framework-agnostic)
  ui/             # Angular components (thin, delegating to services)
  i18n/           # The single English string table (D89)
```

## Import style

- Use relative imports for internal modules (`./core`, `../data`).
- Path aliases exist in tsconfig (`@app/*`) but the codebase imports
  relatively — stay consistent.
- Barrel files (`index.ts`) only where several consumers import the module
  (e.g. `core`); single-consumer modules import the submodule directly.

## Component patterns

- **Standalone components** by default (no NgModule).
- **Signals** for state management (Angular 19+).
- **OnPush** change detection strategy.
- **Service injection** via constructor.

## Testing strategy

- **Unit tests (Vitest)**: pure core logic (`test/core`) and the data layer —
  the generic adapter, storage keys, pool/session bookkeeping, copy formats,
  the paste contract. No DOM.
- **UI tests**: Playwright with Page Object Model (`e2e/`) for user flows.
- **No unit tests** for scene or UI — those are covered by E2E plus visual
  probes (serve the build, screenshot the flows).

## Comment style

- **Self-explaining code** first: intent-revealing names, `SCREAMING_SNAKE_CASE`
  constants whose comment explains *why* the value is what it is.
- Module headers explain the design (what the file is, how it fits); inline
  comments explain non-obvious *why*, never the obvious *what*.
- Comments are written in English; UI copy is English too — one string
  table, no language picker (D89).
- No redundant comments ("// increment i").

## Angular-specific

- **Strict templates** enabled.
- **Standalone components** only.
- **Signals** for reactive state.
- **Service injection via constructor** (the codebase's uniform pattern).

## Behaviour changes

- Behavior lives in `REQUIREMENTS.md` — update it in the same commit as the
  change (see the `repo-work` skill).
- Perf/cleanup work must not change behavior.
