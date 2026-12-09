/**
 * UI strings (i18n) — R7 (D89): ENGLISH ONLY.
 *
 * The family string tables (mtg English / geschenke German) are gone with
 * the families: ONE app table shared by the data layer (error/save toasts)
 * and the UI layer, plus the three pre-app surfaces (how-to card, storage
 * gate, paste modal, data dialog) as single tables. The `*ForLang()`
 * pickers and the `Lang` type are gone — there is no second language to
 * pick. (`swipe-sound-muted` and the sound UI are untouched, N5.)
 */

import type { PasteImportErrorCode } from '../data/paste-import';
import type { DeleteOp } from '../data/delete';

/**
 * The app string table. Function entries produce dynamic messages (counts,
 * names, error texts).
 */
export interface AppStrings {
  badgeLike: string;
  badgeNope: string;
  emptyTitle: string;
  emptyHint: string;
  /** The empty state's group item count (plan step 12, N13). */
  emptySummary: (liked: number, rejected: number) => string;
  progressUnit: string;
  panelLikedTitle: string;
  panelSuggestedTitle: string;
  panelEmptyLiked: string;
  panelEmptySuggested: string;
  copyButton: string;
  closeButton: string;
  copyToast: (n: number) => string;
  noLikedToast: string;
  noSuggestedToast: string;
  copyFailed: string;
  copiedOne: (n: string) => string;
  /** Brief button (R2b): privacy note as title/aria-label (D59 — active sharing). */
  briefTitle: string;
  briefCopied: string;
  undoNothing: string;
  undoToast: (n: string) => string;
  saveFailed: (m: string) => string;
  /** Dedicated hint for a full browser disk (IDB QuotaExceededError). */
  saveFailedQuota: string;
  overlayTitle: string;
  pickerTitle: string;
  pickerLabel: string;
  pickerAria: string;
  /** Menu entry that opens the paste dialog in its create-group frame. */
  pickerNewGroup: string;
  btnSuggestedTitle: string;
  btnMatchesTitle: string;
  btnLikeTitle: string;
  btnNopeTitle: string;
  btnUndoTitle: string;
  btnSoundOnTitle: string;
  btnSoundOffTitle: string;
}

export const STRINGS: AppStrings = {
  badgeLike: 'LIKE',
  badgeNope: 'NOPE',
  emptyTitle: 'All done',
  emptyHint:
    'Want more? Ask your AI agent for a new JSON payload and paste it into the app — no reload needed.',
  emptySummary: (liked, rejected) => liked + ' liked · ' + rejected + ' rejected',
  progressUnit: 'items',
  panelLikedTitle: 'Liked items',
  panelSuggestedTitle: 'Already suggested',
  panelEmptyLiked: 'No liked items yet.<br>Swipe right or tap the heart.',
  panelEmptySuggested: 'No suggested items yet.',
  copyButton: 'Copy list',
  closeButton: 'Close',
  copyToast: (n) => 'Copied: ' + n + ' items',
  noLikedToast: 'No liked items',
  noSuggestedToast: 'No suggested items',
  copyFailed: 'Copy failed — please copy manually',
  copiedOne: (n) => 'Copied: ' + n,
  briefTitle:
    'Copies the group context + swipe state to the clipboard — you are sharing it actively',
  briefCopied: 'Brief copied — group context + swipe state are in the clipboard',
  undoNothing: 'Nothing to undo',
  undoToast: (n) => 'Undo: ' + n,
  saveFailed: (m) => 'Save failed: ' + m,
  saveFailedQuota: 'Save failed: browser storage is full',
  overlayTitle: 'App unreachable',
  pickerTitle: 'Active group',
  pickerLabel: 'Groups',
  pickerAria: 'Groups',
  pickerNewGroup: 'New group',
  btnSuggestedTitle: 'Already-suggested items',
  btnMatchesTitle: 'Liked items',
  btnLikeTitle: 'Like (→)',
  btnNopeTitle: 'Reject (←)',
  btnUndoTitle: 'Undo (last swipe)',
  btnSoundOnTitle: 'Mute hover sounds',
  btnSoundOffTitle: 'Unmute hover sounds',
};

/* ── First-visit how-to card ─────────────────────────────────── */

/**
 * The first-visit how-to card (REQUIREMENTS.md §2). It shows before any
 * group exists, so it is not part of the app table.
 */
export interface HowToStrings {
  title: string;
  /** The fill flow in one breath: copy instructions → agent → paste JSON. */
  hint: string;
  /** Start-card button: copies the agent guide (the /agent.md content). */
  copyInstructionsButton: string;
  /** Toast after the instructions copy succeeded. */
  instructionsCopied: string;
  /** Copy-failure toast. */
  copyFailed: string;
}

export const HOWTO: HowToStrings = {
  title: 'Nothing to swipe yet',
  hint: 'Copy the instructions to your AI agent, describe roughly what you want to swipe, and paste the JSON it gives you back — the app fills instantly, no reload.',
  copyInstructionsButton: 'Copy instructions for the agent',
  instructionsCopied: 'Instructions copied — hand them to your agent',
  copyFailed: 'Copy failed — please copy manually',
};

/* ── Storage-gate card ───────────────────────────────────────── */

/**
 * The storage-gate card (R4, D84): the full-screen replacement for the
 * app when the pre-boot storage check fails.
 */
export interface GateStrings {
  title: string;
  /** What happened + what to do: allow site data, close other tabs. */
  hint: string;
  /** The single recovery action — reloads, which re-runs the gate. */
  retry: string;
}

export const GATE: GateStrings = {
  title: 'Storage unavailable',
  hint: 'The app keeps your swipes in this browser, but storage is blocked or unavailable here. Allow site data (cookies) for this page, close other tabs of the app, then try again.',
  retry: 'Try again',
};

/* ── Paste modal (contract 4, the fill entry) ────────────────── */

/**
 * The paste-import modal's strings. The payload is family-free (contract
 * 4), and the modal can open before any group exists (start card, D64).
 */
export interface PasteStrings {
  /** Dialog heading (the aria-labelledby target). */
  title: string;
  /** One-line explanation of what pasting does. */
  hint: string;
  /**
   * The create-group frame (the picker's «new group» entry, D80c): its own
   * heading and explanation; the payload handling, placeholder, buttons and
   * errors stay the shared ones.
   */
  newGroupTitle: string;
  newGroupHint: string;
  /** Textarea placeholder — shows the payload's shape. */
  placeholder: string;
  insertButton: string;
  closeButton: string;
  /** title/aria-label of the topbar trigger button. */
  buttonTitle: string;
  /** Inline success result; skipped items are mentioned only when > 0. */
  resultOk: (imported: number, skipped: number) => string;
  /**
   * Error texts per locale-neutral code (REQUIREMENTS §6 item 4). Keyed by
   * the code union: a new code without a translation breaks the build.
   */
  errors: Record<PasteImportErrorCode, string>;
}

export const PASTE: PasteStrings = {
  title: 'Add suggestions',
  hint: 'Paste the JSON your agent gave you — your items are appended and your swipes are kept. An optional groupContext field sets the group note (it overwrites; if absent, the note stays).',
  newGroupTitle: 'Create a new group',
  newGroupHint:
    'Paste the JSON for a new group — the key in the payload creates the group, and an optional groupContext field sets its note. The group joins the picker beside your existing ones.',
  placeholder: '{"contract": 4, "key": …}',
  insertButton: 'Add',
  closeButton: 'Close',
  buttonTitle: 'Add from agent (paste JSON)',
  resultOk: (imported, skipped) =>
    'Added: ' + imported + (skipped > 0 ? ', skipped: ' + skipped : ''),
  errors: {
    // Reachable causes are a swipe fly-off or a load still settling — not
    // necessarily another import (the modal's own close lock makes the
    // latter unreachable from the UI).
    busy: 'The app is busy — a swipe or a load is still settling. Please try again in a moment.',
    'too-large': 'This paste is too large (max ~1 MB).',
    'invalid-json': 'Could not find readable JSON in this paste.',
    'invalid-payload': 'This is not a valid contract-4 import payload.',
    'forbidden-fields':
      'The payload contains family/feature/deck/given/meta fields — those are not allowed.',
    'storage-failed': 'Saving failed — the browser storage rejected the write.',
  },
};

/* ── data dialog (delete operations, D16/D85) ────────────────── */

/** "3 groups" / "1 group" — the delete dialog's count lines. */
function pluralCount(n: number, one: string, many: string): string {
  return n + (n === 1 ? one : many);
}

/**
 * The data dialog's strings. R7 (D86): the `category` op is gone with the
 * categories — three operations remain (key/progress/all).
 */
export interface DeleteStrings {
  /** title/aria-label of the topbar trigger button. */
  buttonTitle: string;
  /** Dialog heading (the aria-labelledby target). */
  title: string;
  /** One-line explanation — including the permanence warning. */
  hint: string;
  /** The three actions: label + what the action does. */
  actions: Record<DeleteOp, { label: string; description: string }>;
  confirmButton: string;
  cancelButton: string;
  closeButton: string;
  /**
   * The confirmation's quantity line (D16: the user sees the numbers
   * BEFORE saying yes — the preview counts; the delete's own outcome
   * carries the true numbers). `restored` is the progress reset's
   * move-back count; the other ops leave it 0.
   */
  confirmLine: (op: DeleteOp, keysRemoved: number, items: number, restored: number) => string;
  /** Result line after a key/all delete ran. */
  resultKeys: (keys: number, items: number) => string;
  /** Result line after a progress reset ran. */
  resultProgress: (restored: number) => string;
  /** Zero across the board — nothing matched, nothing changed. */
  noOp: string;
  /** Error texts per locale-neutral code (the delete outcome's union). */
  errors: Record<'busy' | 'no-key' | 'storage-failed', string>;
}

export const DELETE: DeleteStrings = {
  buttonTitle: 'Manage data (delete)',
  title: 'Data',
  hint: 'Manage what the app stores in this browser. Deletes are permanent — there is no undo.',
  actions: {
    key: {
      label: 'Delete current group',
      description: 'Removes the active group with all its items and notes.',
    },
    progress: {
      label: 'Reset progress',
      description:
        'Moves the swiped items of the active group back to its pool — they become swipable again.',
    },
    all: {
      label: 'Delete everything',
      description: 'Removes every group and item — the app returns to the start (how-to).',
    },
  },
  confirmButton: 'Delete',
  cancelButton: 'Cancel',
  closeButton: 'Close',
  confirmLine: (op, keys, items, restored) => {
    if (op === 'progress') {
      return (
        'This moves ' + pluralCount(restored, ' swiped item', ' swiped items') + ' back to the pool.'
      );
    }
    if (op === 'all') {
      return (
        'This removes every group and item — ' +
        pluralCount(keys, ' group', ' groups') +
        ', ' +
        pluralCount(items, ' item', ' items') +
        '. The app returns to the start.'
      );
    }
    return (
      'This removes ' +
      pluralCount(keys, ' group', ' groups') +
      ' and ' +
      pluralCount(items, ' item', ' items') +
      '.'
    );
  },
  resultKeys: (keys, items) =>
    'Deleted: ' + pluralCount(keys, ' group', ' groups') + ', ' + pluralCount(items, ' item', ' items'),
  resultProgress: (restored) =>
    'Progress reset: ' + pluralCount(restored, ' item', ' items') + ' back in the pool',
  noOp: 'Nothing matched — nothing was changed.',
  errors: {
    busy: 'The app is busy — a swipe or a load is still settling. Please try again in a moment.',
    'no-key': 'There is no active group to act on.',
    'storage-failed': 'Deleting failed — the browser storage rejected the write.',
  },
};
