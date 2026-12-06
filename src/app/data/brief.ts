/**
 * The Agenten-Brief (design §3, D59–D72) — the app's read-back path: one
 * self-contained contract-3 document the user copies to the clipboard and
 * hands to the agent. It carries the full agent guide (the SSOT constant),
 * the group's context note and the four swipe lists plus the dedup basis —
 * an agent that receives it needs neither the app nor any server state.
 *
 * Privacy (D59): structured meta (budget/occasion) never enters the brief;
 * the group note is user-written free text the user shares deliberately.
 */

import { AGENT_INSTRUCTIONS } from './agent-instructions';
import { PASTE_CONTRACT } from './paste-import';
import { computeBriefLists, type BriefFamily } from './brief-lists';
import type { SwipeItem } from '../core/model/item';

export interface BriefInput {
  family: BriefFamily;
  /** MTG: the active feature; geschenke: null (the family has no knob). */
  feature: 'cards' | 'commanders' | null;
  /** The active key — Archidekt link (mtg) or person slug (geschenke). */
  key: string;
  /** The context-section note for the key; null when unset (D75). */
  groupContext: string | null;
  current: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
  /** deckCards (mtg) / givenCards (geschenke) — the dedup basis. */
  basis: SwipeItem[];
}

/**
 * The brief document. Field order follows the design schema (§3.1); the
 * basis rides as `deck` (mtg) or `given` (geschenke) — never both, never
 * `meta` (D59).
 */
export interface BriefDocument {
  contract: number;
  family: BriefFamily;
  feature: 'cards' | 'commanders' | null;
  key: string;
  groupContext: string | null;
  instructions: string;
  unswiped: SwipeItem[];
  swiped: SwipeItem[];
  liked: SwipeItem[];
  disliked: SwipeItem[];
  deck?: SwipeItem[];
  given?: SwipeItem[];
}

/** Assembles the brief from the live state of one active key. */
export function buildBrief(input: BriefInput): BriefDocument {
  const lists = computeBriefLists({
    family: input.family,
    current: input.current,
    suggested: input.suggested,
    liked: input.liked,
    basis: input.basis,
  });

  const brief: BriefDocument = {
    contract: PASTE_CONTRACT,
    family: input.family,
    feature: input.feature,
    key: input.key,
    groupContext: input.groupContext,
    instructions: AGENT_INSTRUCTIONS,
    unswiped: lists.unswiped,
    swiped: lists.swiped,
    liked: lists.liked,
    disliked: lists.disliked,
  };

  // The dedup basis: MTG carries the deck, geschenke the given list.
  if (input.family === 'mtg') {
    brief.deck = lists.basis;
  } else {
    brief.given = lists.basis;
  }

  return brief;
}

/** Clipboard serialization — 2-space indent (server-parity, D42). */
export function serializeBrief(brief: BriefDocument): string {
  return JSON.stringify(brief, null, 2);
}
