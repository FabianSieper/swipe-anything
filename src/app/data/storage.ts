/**
 * Storage layer — localStorage persistence for the active group and the
 * sound preference.
 *
 * R7 (D87): ONE group key replaces the old mode/deck/person trio. The
 * legacy keys are cleaned up once at module init (N6: there is no
 * localStorage upgrade path — the DB upgrade is the wrong place, the
 * storage-gate probe runs before the DB open; cleanup here is the only
 * spot that fits, and it is fail-tolerant).
 */

/**
 * Storage keys for persistent state. `swipe-sound-muted` stays exactly
 * as it was (N5 — the sound preference survives R7 untouched).
 */
export const STORAGE_KEYS = {
  group: 'swipe-group',
  soundMuted: 'swipe-sound-muted',
} as const;

/**
 * The pre-R7 keys — removed once at module init (see the file header).
 */
const LEGACY_KEYS = ['swipe-mode', 'swipe-mtg-deck', 'swipe-geschenke-person'] as const;

/**
 * Gets a value from localStorage.
 */
function getItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Sets a value in localStorage.
 */
function setItem(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore write errors (e.g., private browsing, quota exceeded)
  }
}

/**
 * Removes a value from localStorage.
 */
function removeItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore removal errors (e.g., private browsing)
  }
}

// One-time legacy cleanup (N6): the remembered category/deck/person point
// at data the R7 upgrade cleared anyway — dropping the keys keeps the
// storage honest. Fail-tolerant by construction (removeItem swallows).
for (const legacyKey of LEGACY_KEYS) {
  removeItem(legacyKey);
}

/**
 * Gets the remembered group key.
 */
export function getStoredGroup(): string | null {
  return getItem(STORAGE_KEYS.group);
}

/**
 * Remembers the group key.
 */
export function setStoredGroup(key: string): void {
  setItem(STORAGE_KEYS.group, key);
}

/**
 * Clears the stored group key — the wipe-all (D85) returns the app to its
 * factory state: no remembered group.
 */
export function clearStoredGroup(): void {
  removeItem(STORAGE_KEYS.group);
}

/**
 * Gets whether the hover sounds are muted.
 */
export function getStoredSoundMuted(): boolean {
  return getItem(STORAGE_KEYS.soundMuted) === '1';
}

/**
 * Sets whether the hover sounds are muted.
 */
export function setStoredSoundMuted(muted: boolean): void {
  setItem(STORAGE_KEYS.soundMuted, muted ? '1' : '0');
}
