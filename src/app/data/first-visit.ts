/**
 * First-visit detection (REQUIREMENTS.md §2): the app is on its first visit
 * when no category pool carries a single item — nothing has ever been
 * filled, so the start screen shows the how-to card instead of the category
 * tiles and the app stays inert until an agent fills it.
 */

/**
 * True when every current-section is missing, malformed, or carries no
 * items under any key.
 *
 * "Empty" deliberately means the current maps only: a key whose pool is
 * empty but whose deck/meta still exists is a load-error case, not a first
 * visit — the start screen suppresses those errors (REQUIREMENTS §2.5)
 * instead of hiding the category tiles.
 */
export function allPoolsEmpty(pools: Array<Record<string, unknown> | null | undefined>): boolean {
  return pools.every((current) => {
    if (!current || typeof current !== 'object') return true;
    return Object.values(current).every(
      (list) => !Array.isArray(list) || list.length === 0
    );
  });
}
