/**
 * First-visit detection (REQUIREMENTS.md §2): the app is on its first visit
 * when no category pool carries a single item — nothing has ever been
 * filled, so the start screen shows the how-to card instead of the category
 * tiles and the app stays inert until an agent fills it.
 */

/**
 * True when every suggestions file is missing, malformed, or carries no
 * items under any key of `current`.
 *
 * "Empty" deliberately means `current` only: a key whose pool is empty but
 * whose deck/meta still exists is a load-error case, not a first visit —
 * the start screen suppresses those errors (REQUIREMENTS §2.5) instead of
 * hiding the category tiles.
 */
export function allPoolsEmpty(sources: Array<Record<string, unknown> | null | undefined>): boolean {
  return sources.every((file) => {
    const current = file && typeof file === 'object' ? file['current'] : null;
    if (!current || typeof current !== 'object') return true;
    return Object.values(current as Record<string, unknown>).every(
      (list) => !Array.isArray(list) || list.length === 0
    );
  });
}
