import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getStoredMode,
  setStoredMode,
  getStoredMtgDeck,
  setStoredMtgDeck,
  getStoredSoundMuted,
  setStoredSoundMuted,
} from '../../src/app/data/storage';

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

  it('getStoredMode returns null when no mode is stored', () => {
    expect(getStoredMode()).toBeNull();
  });

  it('setStoredMode stores the mode', () => {
    setStoredMode('mtg');
    expect(getStoredMode()).toBe('mtg');
  });

  it('getStoredMtgDeck returns null when no deck is stored', () => {
    expect(getStoredMtgDeck()).toBeNull();
  });

  it('setStoredMtgDeck stores the deck key', () => {
    setStoredMtgDeck('https://archidekt.com/decks/123');
    expect(getStoredMtgDeck()).toBe('https://archidekt.com/decks/123');
  });

  it('setStoredSoundMuted stores the mute flag', () => {
    expect(getStoredSoundMuted()).toBe(false);
    setStoredSoundMuted(true);
    expect(getStoredSoundMuted()).toBe(true);
    setStoredSoundMuted(false);
    expect(getStoredSoundMuted()).toBe(false);
  });
});
