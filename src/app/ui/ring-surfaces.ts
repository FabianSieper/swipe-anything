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
 * action buttons, panel rows, toasts — counts as a surface. New
 * UI components inherit the rule for free; only add a selector here when a
 * new container is pure layout and must let the water ring through.
 *
 * Two predicates, because "hide the 3D ring here" and "the flat twin rides
 * here" are not always the same place:
 *
 *   - `isRingSurface` (the scene service): where the 3D water ring hides.
 *     The start screen (`.mode-select`) is deliberately NOT a wrapper: it
 *     is a full-screen modal, and its backdrop letting the water ring
 *     through reads as an oversized, jittering ring near the viewport edges
 *     (user-reported bug — the ring lies on the water plane close to the
 *     camera). The whole modal suppresses the 3D ring.
 *   - `isTwinSurface` (the app shell): where the flat DOM twin shows — a
 *     subset of the ring surfaces. The main card keeps its own tilted twin,
 *     and the start screen keeps the twin OFF over its backdrop (user ask:
 *     the ring only rides the how-to card, not the dark margin beside it) —
 *     over that margin both rings stay hidden.
 */
const WRAPPERS =
  '.app-shell, .app-content, .stage, .actions, .vignette, .cursor, .cursor-ring,' +
  '.zoom-backdrop, .overlay, canvas';

/** True when `el` (the topmost element under the pointer) is a ring surface. */
export function isRingSurface(el: Element | null): boolean {
  if (!el) return false;
  // The topbar is chrome: the ring is not perceived to ride on it.
  if (el.closest('.topbar')) return false;
  // Pure layout / background: not an object.
  if (el.matches(WRAPPERS)) return false;
  return true;
}

/**
 * True when the flat DOM twin should ride here — a subset of the ring
 * surfaces (REQUIREMENTS.md §5 item 3). The scene service keeps using
 * `isRingSurface` to hide the 3D ring; this narrows only the twin.
 */
export function isTwinSurface(el: Element | null): boolean {
  if (!el || !isRingSurface(el)) return false;
  // The main swipe card carries its own tilted twin inside the card.
  if (el.closest('.card.top')) return false;
  // The start screen: the twin rides only the how-to card. Over the modal
  // backdrop both rings stay hidden — the water ring is already suppressed
  // by isRingSurface, and the user asked for no ring in the dark margin.
  if (el.closest('.mode-select') && !el.closest('.howto-card')) return false;
  return true;
}
