/**
 * IndexedDB layer — the app's browser-local persistence.
 *
 * Design (browser-only refactor): the server is purely static; pools,
 * swipe state, meta and image assets live exclusively in this browser.
 * The schema mirrors the old server sections 1:1 so the adapters keep
 * their mental model: one record per (family, feature, section) holding
 * a `Record<key, value>` map. `family`/`feature` are plain strings —
 * no family-specific knowledge lives here (the MTG/gifts specifics stay
 * in their adapters).
 *
 * Stores:
 * - sections:  keyed container records (current/deck/given/suggested/liked/meta)
 * - state:     single 'app' record — schema version
 *
 * (R7 Phase A, D88: the `assets` and `cardCache` stores are gone — assets
 * was dormant since D74, Scryfall lookups no longer exist. The upgrade
 * path drops both from older databases.)
 *
 * Versioning: bump DB_VERSION and extend the upgrade path. When another
 * tab requests a higher version, this connection closes instead of
 * blocking the upgrade (versionchange), so stale tabs never deadlock.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export const DB_NAME = 'swipe-anything';

/**
 * Schema version — bump on every store/shape change and add the migration
 * to the upgrade path below. Existing databases upgrade in place.
 * v2 (R5): added the cardCache store (Scryfall card data, browser-side).
 * v3 (R7 Phase A, D88): dropped the cardCache and assets stores.
 */
export const DB_VERSION = 3;

export const SECTIONS_STORE = 'sections';
export const STATE_STORE = 'state';

/**
 * The section vocabulary — the app-wide section names a family may use.
 * Generic on purpose (D30): every family uses the subset it needs
 * (MTG: current/suggested/liked + shared deck/meta; geschenke:
 * current/suggested/liked/given/meta), the layer itself knows no families.
 *
 * `context` (D75) holds the free-text group description (the "groupContext"
 * agents read in the brief and may set on paste), keyed like the other
 * sections but always on the feature-less layer (`family|''|context`) —
 * it describes the whole group, not one MTG feature.
 */
export const SECTION = {
  current: 'current',
  suggested: 'suggested',
  liked: 'liked',
  deck: 'deck',
  given: 'given',
  meta: 'meta',
  context: 'context',
} as const;

/** Id of the single record in the state store. */
export const APP_STATE_ID = 'app';

/**
 * Builds a sections-store id. Feature is family-specific (MTG: cards or
 * commanders; other families: empty string), so ids look like
 * `mtg|cards|current` or `geschenke||current`.
 */
export function sectionId(family: string, feature: string, section: string): string {
  return `${family}|${feature}|${section}`;
}

/** One keyed container: a map from pool key (deck link / person slug) to value. */
export interface SectionRecord {
  id: string;
  data: Record<string, unknown>;
}

/**
 * The single app-state record. The seed marker field (`seedVersion`) was
 * removed with the seed import (D73) — records written by older versions
 * still carry it; the extra field is inert and needs no migration (no DB
 * version bump).
 */
export interface AppStateRecord {
  id: string;
  schemaVersion: number;
}

interface SwipeDb extends DBSchema {
  sections: { key: string; value: SectionRecord };
  state: { key: string; value: AppStateRecord };
}

/**
 * One section write, as accepted by writeSections().
 */
export interface SectionWrite<T> {
  family: string;
  feature: string;
  section: string;
  data: Record<string, T>;
}

let dbPromise: Promise<IDBPDatabase<SwipeDb>> | null = null;

/**
 * Opens (once per page) the app database, creating the stores on first
 * run and running migrations on version bumps.
 */
export function openDatabase(): Promise<IDBPDatabase<SwipeDb>> {
  if (!dbPromise) {
    dbPromise = openDB<SwipeDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(SECTIONS_STORE)) {
          db.createObjectStore(SECTIONS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STATE_STORE)) {
          db.createObjectStore(STATE_STORE, { keyPath: 'id' });
        }
        // v3 (R7 Phase A, D88): drop the retired stores (assets — dormant
        // since D74 — and cardCache, Scryfall gone). They are no longer in
        // SwipeDb, so the typed surface rejects their names; the migration
        // goes through an untyped helper on purpose. Guarded with
        // contains() — legacy databases differ (v1 carried assets but
        // no cardCache), and deleting a missing store throws.
        const dropStore = (name: string): void => {
          if ((db.objectStoreNames as unknown as DOMStringList).contains(name)) {
            (db as unknown as { deleteObjectStore: (n: string) => void }).deleteObjectStore(name);
          }
        };
        dropStore('assets');
        dropStore('cardCache');
      },
    }).then((db) => {
      // Another tab opening a higher version: close so its upgrade can
      // proceed instead of hanging on this connection (blocked).
      db.addEventListener('versionchange', () => {
        db.close();
        dbPromise = null;
      });
      return db;
    });
  }
  return dbPromise;
}

/**
 * Closes the cached connection (and forgets it, so the next openDatabase()
 * reconnects). Used by the unit tests.
 */
export async function closeDatabase(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (pending) {
    const db = await pending;
    db.close();
  }
}

/**
 * Reads one section; undefined when it was never written. The value type
 * is decided by the caller's adapter (strings for MTG, gift objects for
 * geschenke, meta objects for the meta sections).
 */
export async function getSection<T>(
  family: string,
  feature: string,
  section: string,
): Promise<Record<string, T> | undefined> {
  const db = await openDatabase();
  const record = await db.get(SECTIONS_STORE, sectionId(family, feature, section));
  return record?.data as Record<string, T> | undefined;
}

/**
 * Writes (replaces) one section record wholesale.
 */
export async function putSection<T>(write: SectionWrite<T>): Promise<void> {
  const db = await openDatabase();
  await db.put(SECTIONS_STORE, {
    id: sectionId(write.family, write.feature, write.section),
    data: write.data,
  });
}

/**
 * Reads several sections in ONE readonly transaction — a consistent
 * snapshot across sections (the paste import reads current + registration
 * targets + context together, so it can never merge against a half-written
 * state). Unknown ids simply carry no entry in the returned map.
 */
export async function readSections(
  ids: string[],
): Promise<Map<string, Record<string, unknown>>> {
  const db = await openDatabase();
  const tx = db.transaction(SECTIONS_STORE, 'readonly');
  // Every get is created synchronously (the async callbacks run up to their
  // first await inside map), so the transaction cannot auto-commit early.
  const reads = ids.map(async (id) => {
    const record = await tx.store.get(id);
    return [id, record?.data] as const;
  });
  const entries = await Promise.all(reads);
  await tx.done;
  // Unknown ids carry no entry — readers fall back to an empty record.
  const result = new Map<string, Record<string, unknown>>();
  for (const [id, data] of entries) {
    if (data !== undefined) result.set(id, data);
  }
  return result;
}

/**
 * Writes several sections in ONE readwrite transaction — a swipe decision
 * updates current+suggested+liked together or not at all. This replaces
 * the old server-side persist ordering machinery (which existed only
 * because file writes were not atomic).
 *
 * All puts are created synchronously before anything is awaited: awaiting
 * between puts would let the transaction auto-commit after the first one
 * (and a failure would then leave a partial write behind).
 */
export async function writeSections<T>(writes: SectionWrite<T>[]): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(SECTIONS_STORE, 'readwrite');
  const requests: Array<Promise<unknown>> = [];
  try {
    for (const write of writes) {
      requests.push(
        tx.store.put({
          id: sectionId(write.family, write.feature, write.section),
          data: write.data,
        }),
      );
    }
    await Promise.all(requests);
  } catch (err) {
    // Roll back everything this transaction wrote before the failure.
    tx.abort();
    // Aborting rejects the still-pending requests; settle them so nothing
    // floats as an unhandled rejection. tx.done rejects with the abort —
    // expected here, so it gets a no-op handler.
    await Promise.allSettled(requests);
    tx.done.catch(() => {});
    throw err;
  }
  await tx.done;
}

/**
 * The app state record — defaults (never persisted) when the database is
 * fresh, so callers always get a usable shape.
 */
export async function getAppState(): Promise<AppStateRecord> {
  const db = await openDatabase();
  const existing = await db.get(STATE_STORE, APP_STATE_ID);
  return existing ?? { id: APP_STATE_ID, schemaVersion: DB_VERSION };
}

/**
 * Persists the app state record (merged over the current one).
 */
export async function putAppState(patch: Partial<Omit<AppStateRecord, 'id'>>): Promise<void> {
  const db = await openDatabase();
  const current = await getAppState();
  await db.put(STATE_STORE, { ...current, ...patch, id: APP_STATE_ID });
}
