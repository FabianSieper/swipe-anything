/**
 * storage.ts — localStorage persistence unit tests (R7 Phase B).
 *
 * The pre-R7 mode/deck/person trio is gone: ONE group key (D87) replaces it,
 * the sound keys stay untouched (N5), and the legacy keys are cleaned up
 * ONCE at module init (N6). Because that cleanup runs at import time, every
 * test loads a fresh module copy via vi.resetModules() AFTER seeding the
 * mock storage — a static import would run the cleanup before the window
 * mock exists.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

type StorageModule = typeof import('../../src/app/data/storage');

/**
 * Loads a FRESH copy of the storage module (module init re-runs the
 * legacy-key cleanup against the currently mocked window).
 */
async function loadStorage(): Promise<StorageModule> {
  vi.resetModules();
  return (await import('../../src/app/data/storage')) as StorageModule;
}

describe('Storage', () => {
  let mockStorage: { [key: string]: string };

  beforeEach(() => {
    mockStorage = {};
    globalThis.window = {
      localStorage: {
        getItem: vi.fn((key: string) => mockStorage[key] || null),
        setItem: vi.fn((key: string, value: string) => {
          mockStorage[key] = value;
        }),
        removeItem: vi.fn((key: string) => {
          delete mockStorage[key];
        }),
      },
    } as unknown as Window & typeof globalThis;
  });

  it('exposes the R7 storage key names', async () => {
    const { STORAGE_KEYS } = await loadStorage();
    expect(STORAGE_KEYS.group).toBe('swipe-group');
    expect(STORAGE_KEYS.soundMuted).toBe('swipe-sound-muted');
  });

  describe('group key (R7, D87)', () => {
    it('getStoredGroup returns null when no group is stored', async () => {
      const { getStoredGroup } = await loadStorage();
      expect(getStoredGroup()).toBeNull();
    });

    it('setStoredGroup round-trips the group key', async () => {
      const { getStoredGroup, setStoredGroup } = await loadStorage();
      setStoredGroup('oma-erika');
      expect(getStoredGroup()).toBe('oma-erika');
      // The write lands under the documented key, not a legacy one.
      expect(mockStorage['swipe-group']).toBe('oma-erika');
    });

    it('clearStoredGroup removes the remembered group', async () => {
      const { setStoredGroup, clearStoredGroup, getStoredGroup } = await loadStorage();
      setStoredGroup('oma-erika');
      clearStoredGroup();
      expect(getStoredGroup()).toBeNull();
    });
  });

  describe('sound preference (N5 — untouched by R7)', () => {
    it('defaults to unmuted when nothing is stored', async () => {
      const { getStoredSoundMuted } = await loadStorage();
      expect(getStoredSoundMuted()).toBe(false);
    });

    it('setStoredSoundMuted stores the mute flag', async () => {
      const { getStoredSoundMuted, setStoredSoundMuted } = await loadStorage();
      setStoredSoundMuted(true);
      expect(getStoredSoundMuted()).toBe(true);
      setStoredSoundMuted(false);
      expect(getStoredSoundMuted()).toBe(false);
    });
  });

  describe('legacy-key cleanup at module init (N6)', () => {
    it('removes the pre-R7 keys on import', async () => {
      mockStorage['swipe-mode'] = 'mtg';
      mockStorage['swipe-mtg-deck'] = 'https://archidekt.com/decks/123';
      mockStorage['swipe-geschenke-person'] = 'oma-erika';
      await loadStorage();
      expect(mockStorage['swipe-mode']).toBeUndefined();
      expect(mockStorage['swipe-mtg-deck']).toBeUndefined();
      expect(mockStorage['swipe-geschenke-person']).toBeUndefined();
    });

    it('leaves the current keys alone', async () => {
      mockStorage['swipe-group'] = 'keep-me';
      mockStorage['swipe-sound-muted'] = '1';
      const { getStoredGroup, getStoredSoundMuted } = await loadStorage();
      expect(getStoredGroup()).toBe('keep-me');
      expect(getStoredSoundMuted()).toBe(true);
    });
  });
});
