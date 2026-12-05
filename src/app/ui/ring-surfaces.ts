/**
 * Cursor-ring surface rule (REQUIREMENTS.md §5): every visible UI object is
 * a surface the round ring rides on — as a DOM twin over the object — while
 * the 3D ring only shows over the background. Two exclusions:
 *
 *   - the topbar: chrome, not an object; the ring is not perceived to ride
 *     on it and keeps lying on the water behind;
 *   - layout/background wrappers (app shell, stage, action-bar gaps, the
 *     zoom/overlay backdrops, canvas): they are not objects either.
 *
 * Everything else the pointer hits — the stage card, the empty state, the
 * action buttons, panel rows, mode tiles, toasts — counts as a surface. New
 * UI components inherit the rule for free; only add a selector here when a
 * new container is pure layout and must let the water ring through.
 *
 * The predicate is shared by the scene service (hides the 3D ring) and the
 * app shell (shows the flat DOM twin), so both can never drift apart.
 */
const WRAPPERS =
  '.app-shell, .app-content, .stage, .actions, .vignette, .cursor, .cursor-ring,' +
  '.mode-select, .zoom-backdrop, .overlay, canvas';

/** True when `el` (the topmost element under the pointer) is a ring surface. */
export function isRingSurface(el: Element | null): boolean {
  if (!el) return false;
  // The topbar is chrome: the ring is not perceived to ride on it.
  if (el.closest('.topbar')) return false;
  // Pure layout / background: not an object.
  if (el.matches(WRAPPERS)) return false;
  return true;
}
