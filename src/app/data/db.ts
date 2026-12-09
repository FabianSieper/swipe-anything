/**
 * IndexedDB layer — the app's browser-local persistence.
 *
 * Browser-only: all user data lives in this browser. R7 (D86–D90) replaced
 * the family/feature section namespace with ONE generic group space: every
 * record lives under `app|groups|<section>` and maps each group key to its
 * value. One record per section, value = `Record<key, value>` map.
 *
 * Stores:
 * - sections:  keyed container records (current/suggested/liked/groupContext)
 * - state:     single 'app' record — schema version
 *
 * Versioning: bump DB_VERSION and extend the upgrade path. When another
 * tab requests a higher version, this connection closes instead of
 * blocking the upgrade (versionchange), so stale tabs never deadlock.
 *
 * v4 (R7, D90/N12): the generic group space. The upgrade CLEARS every old
 * sections/state record — the family-shaped data (mtg/geschenke keys, deck/
 * given/meta sections) does not map onto the generic model, and R7 is a
 * deliberate fresh start without migration. This is a documented data-loss
 * action, not a bug: the README and REQUIREMENTS say so.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export const DB_NAME = 'swipe-anything';

/**
 * Schema version — bump on every store/shape change and add the migration
 * to the upgrade path below. Existing databases upgrade in place.
 * v2 (R5): added the cardCache store (Scryfall card data, browser-side).
 * v3 (R7 Phase A, D88): dropped the cardCache and assets stores.
 * v4 (R7, D86–D90): generic group space — clears all old records.
 */
export const DB_VERSION = 4;

export const SECTIONS_STORE = 'sections';
export const STATE_STORE = 'state';

/**
 * The section vocabulary of the generic group space (R7, D86). The former
 * family sections (deck/given/meta) are gone: a group is its pool sections
 * plus the free-text group note.
 *
 * `groupContext` (D75) holds the free-text group description (the
 * "groupContext" agents read in the brief and may set on paste), keyed
 * like the other sections.
 */
export const SECTION = {
  current: 'current',
  suggested: 'suggested',
  liked: 'liked',
  groupContext: 'groupContext',
} as const;

/** Id of the single record in the state store. */
export const APP_STATE_ID = 'app';

/**
 * Builds a sections-store id. R7 (N10): the `app|groups|` namespace was
 * never used by the family-shaped ids (`mtg|cards|current`, ...), so the
 * new records cannot collide with leftovers.
 */
export function sectionId(section: string): string {
  return `app|groups|${section}`;
}

/** One keyed container: a map from group key to value. */
export interface SectionRecord {
  id: string;
  data: Record<string, unknown>;
}

/**
 * The single app-state record. The seed marker field (`seedVersion`) was
 * removed with the seed import (D73); v4 clears the store anyway (D90).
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
      upgrade(db, oldVersion, _newVersion, transaction) {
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
        // v4 (R7, D90/N12): the fresh start — every old record goes. The
        // family-shaped sections do not map onto the generic group space,
        // so the upgrade empties both stores instead of migrating. Runs on
        // every version transition into v4; a fresh database is created
        // empty and skips this entirely.
        if (oldVersion < 4) {
          if (transaction.objectStoreNames.contains(SECTIONS_STORE)) {
            transaction.objectStore(SECTIONS_STORE).clear();
          }
          if (transaction.objectStoreNames.contains(STATE_STORE)) {
            transaction.objectStore(STATE_STORE).clear();
          }
        }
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
 * is decided by the caller (item lists for the pool sections, strings for
 * the group context).
 */
export async function getSection<T>(
  section: string,
): Promise<Record<string, T> | undefined> {
  const db = await openDatabase();
  const record = await db.get(SECTIONS_STORE, sectionId(section));
  return record?.data as Record<string, T> | undefined;
}

/**
 * Writes (replaces) one section record wholesale.
 */
export async function putSection<T>(write: SectionWrite<T>): Promise<void> {
  const db = await openDatabase();
  await db.put(SECTIONS_STORE, {
    id: sectionId(write.section),
    data: write.data,
  });
}

/**
 * Reads several sections in ONE readonly transaction — a consistent
 * snapshot across sections (the paste import reads current + groupContext
 * together, so it can never merge against a half-written state). Unknown
 * ids simply carry no entry in the returned map.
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
 * updates current+suggested+liked together or not at all.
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
          id: sectionId(write.section),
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
