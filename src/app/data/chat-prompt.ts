/**
 * The composed ChatGPT prompt (D98, D99) — pure composition for the
 * "Ask ChatGPT" jump. No DOM, no clipboard, no navigation: those live in
 * the data service / UI layer (the anchor click copies + opens the tab).
 *
 * The agent guide rides BYTE FOR BYTE (P1): the constant is the SSOT
 * (`agent.md` → generated), so composition references it and never a
 * retyped copy — agent.md's stale-guide detection relies on that identity.
 *
 * Privacy / scoping (P2): only the ACTIVE group's key and items ride
 * along. The composer reads one key's state and is handed one key's items
 * by the caller — other groups' items, keys and notes can never reach the
 * prompt. The group note is brief-only (P3) and never appears here.
 *
 * The four prompt rules P1–P4 are defined inline in REQUIREMENTS.md
 * (D98 record) — the P-prefix keeps them distinct from the R-numbered
 * hard requirements.
 */

import { AGENT_INSTRUCTIONS } from './agent-instructions';
import { genericMode } from '../core';
import type { SwipeItem } from '../core/model/item';

/**
 * The five prompt shapes: fresh group, liked list, swiped list, the active
 * group's context (the fill dialog's append frame, D101), and the drained
 * group (the append frame with an exhausted pool, D102).
 */
export type ChatPromptVariant = 'new-group' | 'liked' | 'suggested' | 'group' | 'drained';

/** What the composer reads — one active key's state (never another key's). */
export interface ChatPromptState {
  /** The active group key. */
  key: string;
  /**
   * The active group's items: the single list the liked/suggested/group
   * variants steer from; for `drained` (D102), the group's swiped items.
   * Unused for new-group.
   */
  items: SwipeItem[];
  /**
   * `drained` only (D102): the group's liked subset — the orientation
   * signal. The composer omits the liked section when it is empty.
   */
  liked?: SwipeItem[];
}

/**
 * Agent-facing framing text. English, agent-facing — NOT UI chrome, so it
 * stays here as constants and is deliberately kept out of `strings.ts`
 * (D89's table is the user-visible English surface).
 */
const NEW_GROUP_ASK =
  'I want to create a new group — propose a fresh set of items from scratch. Nothing exists in the app yet.';

const CONTEXT_HEADING = '## Context from the app';
const LIKED_HEADING = "The user's liked items:";
const SWIPED_HEADING = "The user's swiped items:";
const GROUP_HEADING = "The group's items:";

/** `drained` only (D102): names the exhaustion — why this prompt differs. */
const DRAINED_NOTE = 'The group has been swiped through completely — its pool is empty.';

/** `drained` only (D102): steers future suggestions at the liked signal. */
const ORIENTATION_HINT =
  'The liked items are the strongest signal: orient future suggestions toward them.';

/**
 * The heading each SINGLE-LIST context variant puts above its item list —
 * a Record, so a fifth single-list variant is a compile error until it
 * names its heading. `drained` carries TWO lists (swiped + liked) and is
 * composed by its own branch instead.
 */
const CONTEXT_HEADINGS: Record<Exclude<ChatPromptVariant, 'new-group' | 'drained'>, string> = {
  liked: LIKED_HEADING,
  suggested: SWIPED_HEADING,
  group: GROUP_HEADING,
};

/**
 * Composes the clipboard prompt for a jump to ChatGPT.
 *
 * - `new-group` (start card, D99; fill dialog's create-group frame, D101;
 *   the append frame without an active group, D102): the guide + the
 *   fresh-group ask. No item section (P4) — nothing exists to append;
 *   `state` is not read.
 * - `liked` / `suggested` (panel foot): the guide + the active key + the
 *   panel's D91 names (one bare name per line), under a heading naming the
 *   panel.
 * - `group` (fill dialog's append frame, D101): the guide + the active key +
 *   the group's current items, under the group heading — the active group's
 *   context, so the agent can propose more for THIS group.
 * - `drained` (fill dialog's append frame with an exhausted pool, D102):
 *   the guide + the active key + the exhaustion note + the group's swiped
 *   items (what the agent must not repeat) + the liked subset with the
 *   orientation hint. The liked section and the hint appear only when the
 *   liked list is non-empty.
 *
 * The group note never rides along (P3 — brief-only).
 */
export function composeChatPrompt(
  variant: ChatPromptVariant,
  state?: ChatPromptState,
): string {
  if (variant === 'new-group') {
    return AGENT_INSTRUCTIONS + '\n\n' + NEW_GROUP_ASK;
  }

  // Context variants always carry the active key's state — the service hands
  // exactly one key's data (P2); the fallback keeps the type honest.
  const { key, items } = state ?? { key: '', items: [] };
  const names = genericMode.formatCopyText(items);

  if (variant === 'drained') {
    // D102: the exhausted group — everything it produced rides along: the
    // swiped list (the block-list the agent must not repeat), the liked
    // subset (the orientation signal) and the hint tying the two together.
    const liked = state?.liked ?? [];
    const sections = [
      AGENT_INSTRUCTIONS,
      '',
      CONTEXT_HEADING,
      'Group key: ' + key,
      DRAINED_NOTE,
      SWIPED_HEADING,
      names,
    ];
    if (liked.length > 0) {
      sections.push('', LIKED_HEADING, genericMode.formatCopyText(liked), ORIENTATION_HINT);
    }
    return sections.join('\n');
  }

  const heading = CONTEXT_HEADINGS[variant];

  return [
    AGENT_INSTRUCTIONS,
    '',
    CONTEXT_HEADING,
    'Group key: ' + key,
    heading,
    names,
  ].join('\n');
}