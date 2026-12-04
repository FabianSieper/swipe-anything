/**
 * Storage layer — localStorage persistence for mode and key state.
 */

/**
 * Storage keys for persistent state.
 */
export const STORAGE_KEYS = {
  mode: 'swipe-mode',
  mtgDeck: 'swipe-mtg-deck',
  geschenkePerson: 'swipe-geschenke-person',
} as const;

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
    // Ignore
  }
}

/**
 * Gets the current mode from storage.
 */
export function getStoredMode(): string | null {
  return getItem(STORAGE_KEYS.mode);
}

/**
 * Sets the current mode in storage.
 */
export function setStoredMode(mode: string): void {
  setItem(STORAGE_KEYS.mode, mode);
}

/**
 * Gets the stored MTG deck key.
 */
export function getStoredMtgDeck(): string | null {
  return getItem(STORAGE_KEYS.mtgDeck);
}

/**
 * Sets the stored MTG deck key.
 */
export function setStoredMtgDeck(key: string): void {
  setItem(STORAGE_KEYS.mtgDeck, key);
}

/**
 * Gets the stored Geschenke person key.
 */
export function getStoredGeschenkePerson(): string | null {
  return getItem(STORAGE_KEYS.geschenkePerson);
}

/**
 * Sets the stored Geschenke person key.
 */
export function setStoredGeschenkePerson(key: string): void {
  setItem(STORAGE_KEYS.geschenkePerson, key);
}
