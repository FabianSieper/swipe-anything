/**
 * Seed import — fills a fresh (or seed-updated) browser database from the
 * shipped seed assets (`/seed/**`, mapped from data/seed at build time).
 *
 * Idempotency works over a content-hash marker: `seed-version.json` (built
 * by tools/gen-seed-version.mjs) is compared against the marker stored in
 * the app state; only a mismatch triggers an import.
 *
 * Import semantics (D33): merge-safe PER KEY, never a whole-record
 * replacement. Existing keys keep their values — user swipes and imported
 * agent data always win — and the seed only ADDS keys the database does not
 * have yet. Consequences (documented in REQUIREMENTS): a seed change to an
 * already-present key does not take effect (clear the database to re-seed
 * from scratch), and a key deleted via the delete-UI can reappear when a
 * later seed update arrives.
 */

import type { ModeAdapter, SeedImport } from './adapter';
import {
  getAppState,
  getSection,
  putAppState,
  sectionId,
  writeSections,
  type SectionWrite,
} from './db';

/** Root of the shipped seed assets (angular.json maps data/seed → /seed). */
const SEED_ROOT = '/seed';

/** The marker file's shape. */
interface SeedMarker {
  seedVersion: string;
}

/**
 * Fetches and validates the seed version marker.
 */
async function fetchSeedMarker(): Promise<SeedMarker> {
  const res = await fetch(`${SEED_ROOT}/seed-version.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`seed-version.json: ${res.status}`);
  const marker = (await res.json()) as SeedMarker | null;
  if (!marker || typeof marker.seedVersion !== 'string') {
    throw new Error('seed-version.json: malformed marker');
  }
  return marker;
}

/**
 * Ensures the database carries the shipped seed — awaited before the first
 * load and the first first-visit check (no race → no empty-pool flash).
 *
 * No-op when the stored marker matches the build's marker. Otherwise every
 * family's seed files are imported (one fetch per file, all sections in one
 * transaction) and the marker is stored.
 */
export async function ensureSeeded(adapters: readonly ModeAdapter[]): Promise<void> {
  const state = await getAppState();
  const marker = await fetchSeedMarker();
  if (state.seedVersion === marker.seedVersion) return;

  // Group the imports by seed file so every file is fetched exactly once.
  const files = new Map<string, Array<{ adapter: ModeAdapter; imp: SeedImport }>>();
  for (const adapter of adapters) {
    for (const imp of adapter.seedImports()) {
      const list = files.get(imp.file) ?? [];
      list.push({ adapter, imp });
      files.set(imp.file, list);
    }
  }

  // Accumulate per section: several imports may feed one section; they are
  // merged into one seed payload before the existing-data merge below.
  const plan = new Map<string, { family: string; feature: string; section: string; seedData: Record<string, unknown> }>();
  for (const [file, entries] of files) {
    const res = await fetch(`${SEED_ROOT}/${file}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`seed ${file}: ${res.status}`);
    const seedFile = (await res.json()) as Record<string, unknown> | null;
    for (const { adapter, imp } of entries) {
      const id = sectionId(adapter.id, imp.feature, imp.section);
      const entry = plan.get(id) ?? {
        family: adapter.id,
        feature: imp.feature,
        section: imp.section,
        seedData: {},
      };
      const fieldData = seedFile && seedFile[imp.field];
      // Arrays are objects too (typeof [] === 'object') — a list-shaped
      // field would copy its indices as phantom pool keys. Sections only
      // ever carry key→value maps, so arrays are skipped.
      if (fieldData && typeof fieldData === 'object' && !Array.isArray(fieldData)) {
        Object.assign(entry.seedData, fieldData as Record<string, unknown>);
      }
      plan.set(id, entry);
    }
  }

  // Merge-safe write (D33): existing keys win, the seed only adds.
  const writes: SectionWrite<unknown>[] = [];
  for (const entry of plan.values()) {
    const existing = (await getSection(entry.family, entry.feature, entry.section)) ?? {};
    writes.push({
      family: entry.family,
      feature: entry.feature,
      section: entry.section,
      data: { ...entry.seedData, ...existing },
    });
  }
  await writeSections(writes);
  await putAppState({ seedVersion: marker.seedVersion });
}
