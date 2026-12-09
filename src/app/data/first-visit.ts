/**
 * First-visit detection (REQUIREMENTS.md §2): the app is on its first visit
 * when the current section carries no items under any key — nothing has
 * ever been filled, so the start screen shows the how-to card instead of
 * the swipe UI until an agent fills a section.
 *
 * R7 (D86): one generic section — the family-shaped multi-pool check is
 * gone. "Empty" deliberately means the current section only: a key whose
 * pool is empty but which still carries bookkeeping is a load-error case,
 * not a first visit — the start screen suppresses those errors
 * (REQUIREMENTS §2.5) instead of hiding the app.
 */

/**
 * True when the current-section record is missing, malformed, or carries
 * no items under any key.
 */
export function currentSectionIsEmpty(current: Record<string, unknown> | null | undefined): boolean {
  if (!current || typeof current !== 'object') return true;
  return Object.values(current).every(
    (list) => !Array.isArray(list) || list.length === 0
  );
}
