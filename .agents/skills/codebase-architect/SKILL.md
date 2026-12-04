# Code conventions for the swipe-anything project

This skill captures the coding standards and architectural patterns expected in this project.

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
  data/         # Adapters + storage + fetch (API layer)
  scene/        # Three.js architectural space (framework-agnostic)
  ui/           # Angular components (thin, delegating to services)
```

## Import style

- Use relative imports for internal modules (`./core`, `../data`).
- Use path aliases only if configured in tsconfig (e.g., `@app/core`).
- Barrel files (`index.ts`) for public APIs of each module.

## Component patterns

- **Standalone components** by default (no NgModule).
- **Signals** for state management (Angular 19+).
- **OnPush** change detection strategy.
- **Service injection** via constructor.

## Testing strategy

- **Unit tests**: Only for pure core logic (`core/` module) — no DOM, no side effects.
- **UI tests**: Playwright with Page Object Model (POM) for user flows.
- **No unit tests** for scene, data, or UI — those are covered by E2E.

## Comment style

- **Self-explaining code** over comments.
- JSDoc for public APIs only (`/** ... */`).
- No redundant comments ("// increment i").

## Angular-specific

- **Strict templates** enabled.
- **Standalone components** only.
- **Signals** for reactive state.
- **Inject** for dependency injection (not `constructor`).
