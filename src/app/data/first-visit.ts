/**
 * First-visit detection (REQUIREMENTS.md §2): the app is on its first visit
 * when NO item pool carries an item — nothing has ever been filled and
 * nothing has ever been swiped — so the start screen shows the how-to card
 * instead of the swipe UI until an agent fills a section.
 *
 * R7 (D86): one generic space — the family-shaped multi-pool check is gone.
 * D95 (user bug report): "empty" means ALL THREE item pools, not just the
 * current one. Swiping everything away drains `current`, but suggested and
 * liked carry the history — that drained state is the last stand (§3 item
 * 6), not a first visit, and the card must not come back. A key whose pool
 * is empty but which still carries bookkeeping is a load-error case, not a
 * first visit — the start screen suppresses those errors (REQUIREMENTS
 * §2.5) instead of hiding the app.
 */

/**
 * True when the section record is missing, malformed, or carries no items
 * under any key.
 */
function sectionIsEmpty(section: Record<string, unknown> | null | undefined): boolean {
  if (!section || typeof section !== 'object') return true;
  return Object.values(section).every(
    (list) => !Array.isArray(list) || list.length === 0
  );
}

/**
 * True when the how-to card is due: current, suggested AND liked are all
 * empty — the browser database carries no fill and no swipe history.
 */
export function allItemPoolsEmpty(
  current: Record<string, unknown> | null | undefined,
  suggested: Record<string, unknown> | null | undefined,
  liked: Record<string, unknown> | null | undefined,
): boolean {
  return sectionIsEmpty(current) && sectionIsEmpty(suggested) && sectionIsEmpty(liked);
}
