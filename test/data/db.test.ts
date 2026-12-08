/**
 * db.ts — IndexedDB layer unit tests.
 *
 * Runs against fake-indexeddb (wired via vitest setupFiles), so the whole
 * store/transaction surface is exercised without a browser.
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
  it('joins family, feature and section with pipes', () => {
    expect(sectionId('mtg', 'cards', 'current')).toBe('mtg|cards|current');
  });

  it('keeps an empty feature for families without one (geschenke)', () => {
    expect(sectionId('geschenke', '', 'current')).toBe('geschenke||current');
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

  it('drops the retired stores on the v2 → v3 upgrade, keeping the data', async () => {
    // Hand-build a v2-era database (sections + the two retired stores,
    // each carrying a record), then let the app's versioned open run the
    // migration (R7 Phase A, D88).
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('sections', { keyPath: 'id' });
        db.createObjectStore('assets', { keyPath: 'id' });
        db.createObjectStore('cardCache', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['sections', 'assets', 'cardCache'], 'readwrite');
        tx.objectStore('sections').put({ id: 'mtg|cards|current', data: { K1: ['a'] } });
        tx.objectStore('assets').put({
          id: 'asset-1',
          blob: new Blob(['x']),
          contentType: 'image/png',
        });
        tx.objectStore('cardCache').put({
          id: 'sol ring',
          card: { name: 'Sol Ring' },
          fetchedAt: 1,
        });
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
    const stores = db.objectStoreNames as unknown as DOMStringList;
    expect(stores.contains('assets')).toBe(false);
    expect(stores.contains('cardCache')).toBe(false);
    // The upgrade drops stores, not records — the surviving store kept
    // its data.
    const record = await db.get(SECTIONS_STORE, 'mtg|cards|current');
    expect(record?.data).toEqual({ K1: ['a'] });
  });
});

describe('sections', () => {
  it('round-trips a section record', async () => {
    await putSection({
      family: 'mtg',
      feature: 'cards',
      section: 'current',
      data: { 'https://archidekt.com/decks/test-deck': ['Sol Ring', 'Counterspell'] },
    });
    const loaded = await getSection<string[]>('mtg', 'cards', 'current');
    expect(loaded).toEqual({ 'https://archidekt.com/decks/test-deck': ['Sol Ring', 'Counterspell'] });
  });

  it('returns undefined for a section that was never written', async () => {
    expect(await getSection('mtg', 'cards', 'suggested')).toBeUndefined();
  });

  it('writes several sections in one call', async () => {
    await writeSections([
      { family: 'geschenke', feature: '', section: 'current', data: { 'oma-erika': [{ name: 'Puzzle' }] } },
      { family: 'geschenke', feature: '', section: 'liked', data: { 'oma-erika': [{ name: 'Buch' }] } },
    ]);
    expect(await getSection('geschenke', '', 'current')).toEqual({ 'oma-erika': [{ name: 'Puzzle' }] });
    expect(await getSection('geschenke', '', 'liked')).toEqual({ 'oma-erika': [{ name: 'Buch' }] });
  });

  it('keeps a multi-section write atomic: one bad section rolls back the whole transaction', async () => {
    // A function value cannot be structured-cloned — the put fails and the
    // transaction must abort, leaving the first section untouched.
    const bad = { 'oma-erika': [{ name: () => 'nope' }] } as unknown as Record<string, unknown[]>;
    await expect(
      writeSections([
        { family: 'geschenke', feature: '', section: 'current', data: { 'oma-erika': [{ name: 'Puzzle' }] } },
        { family: 'geschenke', feature: '', section: 'liked', data: bad },
      ]),
    ).rejects.toThrow();
    expect(await getSection('geschenke', '', 'current')).toBeUndefined();
    expect(await getSection('geschenke', '', 'liked')).toBeUndefined();
  });

  it('survives a close and reopen', async () => {
    await putSection({ family: 'mtg', feature: 'commanders', section: 'liked', data: { k: ['Rhystic Study'] } });
    await closeDatabase();
    expect(await getSection<string[]>('mtg', 'commanders', 'liked')).toEqual({ k: ['Rhystic Study'] });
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
    await putSection({ family: 'mtg', feature: 'cards', section: SECTION.current, data: { a: ['x'] } });
    await putSection({ family: 'geschenke', feature: '', section: SECTION.context, data: { oma: 'Hallo' } });

    const snapshot = await readSections([
      sectionId('mtg', 'cards', SECTION.current),
      sectionId('geschenke', '', SECTION.context),
      sectionId('mtg', 'cards', SECTION.liked), // never written
    ]);

    expect(snapshot.get(sectionId('mtg', 'cards', SECTION.current))).toEqual({ a: ['x'] });
    expect(snapshot.get(sectionId('geschenke', '', SECTION.context))).toEqual({ oma: 'Hallo' });
    // Unknown ids carry no entry — readers fall back to an empty record.
    expect(snapshot.has(sectionId('mtg', 'cards', SECTION.liked))).toBe(false);
  });

  it('round-trips the group-context section (D75)', async () => {
    await putSection({ family: 'geschenke', feature: '', section: SECTION.context, data: { oma: 'ertext' } });
    expect(await getSection('geschenke', '', SECTION.context)).toEqual({ oma: 'ertext' });
    const snapshot = await readSections([sectionId('geschenke', '', SECTION.context)]);
    expect(snapshot.get(sectionId('geschenke', '', SECTION.context))).toEqual({ oma: 'ertext' });
  });

  it('returns an empty map for an empty id list', async () => {
    expect((await readSections([])).size).toBe(0);
  });
});
