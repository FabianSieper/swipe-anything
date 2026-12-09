/**
 * db.ts — IndexedDB layer unit tests.
 *
 * Runs against fake-indexeddb (wired via vitest setupFiles), so the whole
 * store/transaction surface is exercised without a browser. R7
 * (D86–D90): ONE generic group space — the `app|groups|` namespace, the
 * v4 fresh-start clear and the single state record.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  APP_STATE_ID,
  DB_NAME,
  DB_VERSION,
  SECTIONS_STORE,
  SECTION,
  STATE_STORE,
  closeDatabase,
  getAppState,
  getSection,
  openDatabase,
  putAppState,
  putSection,
  readSections,
  sectionId,
  writeSections,
} from '../../src/app/data/db';

/** Drops the cached connection and the database, so tests start clean. */
async function resetDatabase(): Promise<void> {
  await closeDatabase();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
    request.onerror = () => resolve();
  });
}

beforeEach(resetDatabase);

describe('sectionId', () => {
  it('prefixes every section with the app|groups| namespace (R7/N10)', () => {
    // One generic group space: the family-shaped ids (mtg|cards|current,
    // ...) are gone, so the new namespace can never collide with leftovers.
    expect(sectionId(SECTION.current)).toBe('app|groups|current');
    expect(sectionId(SECTION.suggested)).toBe('app|groups|suggested');
    expect(sectionId(SECTION.liked)).toBe('app|groups|liked');
    expect(sectionId(SECTION.groupContext)).toBe('app|groups|groupContext');
  });
});

describe('openDatabase', () => {
  it('creates the two stores on a fresh database (retired stores stay gone)', async () => {
    const db = await openDatabase();
    expect(db.objectStoreNames.contains(SECTIONS_STORE)).toBe(true);
    expect(db.objectStoreNames.contains(STATE_STORE)).toBe(true);
    // R7 Phase A (D88): the retired stores are not recreated. (Cast:
    // the typed surface only knows the current schema's store names.)
    const stores = db.objectStoreNames as unknown as DOMStringList;
    expect(stores.contains('assets')).toBe(false);
    expect(stores.contains('cardCache')).toBe(false);
  });

  it('clears every old record on the v3 → v4 upgrade (fresh start, D90/N12)', async () => {
    // Hand-build a v3-era database (family-shaped section ids + the state
    // record), then let the app's versioned open run the migration: the v4
    // upgrade EMPTIES both stores — the family data does not map onto the
    // generic group space, so R7 is a deliberate fresh start without
    // migration (a documented data-loss action, not a bug).
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 3);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('sections', { keyPath: 'id' });
        db.createObjectStore('state', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['sections', 'state'], 'readwrite');
        tx.objectStore('sections').put({ id: 'mtg|cards|current', data: { K1: [{ name: 'Sol Ring' }] } });
        tx.objectStore('sections').put({ id: 'mtg|cards|suggested', data: { K1: [{ name: 'Teferi' }] } });
        tx.objectStore('sections').put({ id: 'mtg||deck', data: { K1: [] } });
        tx.objectStore('sections').put({ id: 'mtg||meta', data: { K1: { name: 'x' } } });
        tx.objectStore('sections').put({ id: 'geschenke||current', data: { 'oma-erika': [{ name: 'Puzzle' }] } });
        tx.objectStore('sections').put({ id: 'geschenke||context', data: { 'oma-erika': 'ctx' } });
        tx.objectStore('state').put({ id: 'app', schemaVersion: 3 });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });

    const db = await openDatabase();
    expect(db.objectStoreNames.contains(SECTIONS_STORE)).toBe(true);
    expect(db.objectStoreNames.contains(STATE_STORE)).toBe(true);
    // The clear is total: not one old sections record and not the old
    // state record survives the upgrade — under any id, family-shaped or
    // not.
    expect(await db.getAll(SECTIONS_STORE)).toEqual([]);
    expect(await db.getAll(STATE_STORE)).toEqual([]);
    // The generic namespace starts empty too (it never collided anyway).
    expect(await getSection(SECTION.current)).toBeUndefined();
    // getAppState falls back to its default after the state clear.
    expect(await getAppState()).toEqual({ id: APP_STATE_ID, schemaVersion: DB_VERSION });
  });
});

describe('sections', () => {
  it('round-trips a section record under the namespaced id', async () => {
    await putSection({
      section: SECTION.current,
      data: { 'https://archidekt.com/decks/test-deck': [{ name: 'Sol Ring' }] },
    });
    const loaded = await getSection<{ name: string }[]>(SECTION.current);
    expect(loaded).toEqual({ 'https://archidekt.com/decks/test-deck': [{ name: 'Sol Ring' }] });
    // The stored record carries the namespaced id + the data map.
    const db = await openDatabase();
    expect(await db.get(SECTIONS_STORE, 'app|groups|current')).toEqual({
      id: 'app|groups|current',
      data: { 'https://archidekt.com/decks/test-deck': [{ name: 'Sol Ring' }] },
    });
  });

  it('returns undefined for a section that was never written', async () => {
    expect(await getSection(SECTION.suggested)).toBeUndefined();
  });

  it('writes several sections in one call', async () => {
    await writeSections([
      { section: SECTION.current, data: { g1: [{ name: 'Puzzle' }] } },
      { section: SECTION.liked, data: { g1: [{ name: 'Buch' }] } },
    ]);
    expect(await getSection(SECTION.current)).toEqual({ g1: [{ name: 'Puzzle' }] });
    expect(await getSection(SECTION.liked)).toEqual({ g1: [{ name: 'Buch' }] });
  });

  it('keeps a multi-section write atomic: one bad section rolls back the whole transaction', async () => {
    // A function value cannot be structured-cloned — the put fails and the
    // transaction must abort, leaving the first section untouched.
    const bad = { g1: [{ name: () => 'nope' }] } as unknown as Record<string, unknown[]>;
    await expect(
      writeSections([
        { section: SECTION.current, data: { g1: [{ name: 'Puzzle' }] } },
        { section: SECTION.liked, data: bad },
      ]),
    ).rejects.toThrow();
    expect(await getSection(SECTION.current)).toBeUndefined();
    expect(await getSection(SECTION.liked)).toBeUndefined();
  });

  it('survives a close and reopen', async () => {
    await putSection({ section: SECTION.liked, data: { g1: [{ name: 'Rhystic Study' }] } });
    await closeDatabase();
    expect(await getSection<{ name: string }[]>(SECTION.liked)).toEqual({ g1: [{ name: 'Rhystic Study' }] });
  });
});

describe('app state', () => {
  it('defaults on a fresh database', async () => {
    expect(await getAppState()).toEqual({ id: APP_STATE_ID, schemaVersion: DB_VERSION });
  });

  it('persists patches merged over the current record', async () => {
    // The seed marker field was removed with the seed import (D73) — the
    // record is just id + schema version now.
    await putAppState({ schemaVersion: 42 });
    expect(await getAppState()).toEqual({ id: APP_STATE_ID, schemaVersion: 42 });
    // A later patch must not drop the record id.
    await putAppState({ schemaVersion: 43 });
    expect(await getAppState()).toEqual({ id: APP_STATE_ID, schemaVersion: 43 });
  });
});

describe('readSections', () => {
  it('reads several sections as one snapshot map', async () => {
    await putSection({ section: SECTION.current, data: { g1: [{ name: 'x' }] } });
    await putSection({ section: SECTION.groupContext, data: { oma: 'Hallo' } });

    const snapshot = await readSections([
      sectionId(SECTION.current),
      sectionId(SECTION.groupContext),
      sectionId(SECTION.liked), // never written
    ]);

    expect(snapshot.get(sectionId(SECTION.current))).toEqual({ g1: [{ name: 'x' }] });
    expect(snapshot.get(sectionId(SECTION.groupContext))).toEqual({ oma: 'Hallo' });
    // Unknown ids carry no entry — readers fall back to an empty record.
    expect(snapshot.has(sectionId(SECTION.liked))).toBe(false);
  });

  it('round-trips the group-context section (D75)', async () => {
    await putSection({ section: SECTION.groupContext, data: { oma: 'ertext' } });
    expect(await getSection(SECTION.groupContext)).toEqual({ oma: 'ertext' });
    const snapshot = await readSections([sectionId(SECTION.groupContext)]);
    expect(snapshot.get(sectionId(SECTION.groupContext))).toEqual({ oma: 'ertext' });
  });

  it('returns an empty map for an empty id list', async () => {
    expect((await readSections([])).size).toBe(0);
  });
});