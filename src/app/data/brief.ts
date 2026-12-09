/**
 * The agent brief (design §3, D59–D72; R7 contract 4, D60) — the app's
 * read-back path: one self-contained document the user copies to the
 * clipboard and hands to the agent. It carries the full agent guide (the
 * SSOT constant), the group's context note and the four swipe lists — an
 * agent that receives it needs neither the app nor any server state.
 *
 * D60 changed the read-back contract: the family/feature fields and the
 * deck/given dedup basis are GONE (the generic model has neither). The
 * agent tracks exclusions itself from the four lists.
 *
 * Privacy (D59): the group note is user-written free text the user shares
 * deliberately; nothing structured rides along (there is nothing
 * structured left to leak).
 */

import { AGENT_INSTRUCTIONS } from './agent-instructions';
import { PASTE_CONTRACT } from './paste-import';
import { computeBriefLists } from './brief-lists';
import type { SwipeItem } from '../core/model/item';

export interface BriefInput {
  /** The active group key. */
  key: string;
  /** The group-context note for the key; null when unset (D75). */
  groupContext: string | null;
  current: SwipeItem[];
  suggested: SwipeItem[];
  liked: SwipeItem[];
}

/**
 * The brief document. Field order follows the contract-4 shape: the
 * self-identifying fields first, the guide, then the four swipe lists.
 */
export interface BriefDocument {
  contract: number;
  key: string;
  groupContext: string | null;
  instructions: string;
  unswiped: SwipeItem[];
  swiped: SwipeItem[];
  liked: SwipeItem[];
  disliked: SwipeItem[];
}

/** Assembles the brief from the live state of one active key. */
export function buildBrief(input: BriefInput): BriefDocument {
  const lists = computeBriefLists({
    current: input.current,
    suggested: input.suggested,
    liked: input.liked,
  });

  return {
    contract: PASTE_CONTRACT,
    key: input.key,
    groupContext: input.groupContext,
    instructions: AGENT_INSTRUCTIONS,
    unswiped: lists.unswiped,
    swiped: lists.swiped,
    liked: lists.liked,
    disliked: lists.disliked,
  };
}

/** Clipboard serialization — 2-space indent (server-parity, D42). */
export function serializeBrief(brief: BriefDocument): string {
  return JSON.stringify(brief, null, 2);
}
