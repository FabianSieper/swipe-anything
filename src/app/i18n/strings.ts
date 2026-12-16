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
 * The D59 active-sharing note — every brief-copy entry's title ends with
 * it, so the privacy framing cannot drift between the topbar and the
 * paste-modal entries.
 */
const SHARING_NOTE = 'you are sharing it actively';

/**
 * The Ask-ChatGPT anchor label and title (D98/D101) — the three
 * placements (start card, panel foots, fill dialog) share ONE source, so
 * the label cannot drift between them.
 */
const ASK_CHATGPT_BUTTON = 'Ask ChatGPT';
const ASK_CHATGPT_TITLE =
  'Ask ChatGPT — copies the prompt and opens chatgpt.com in a new tab';

/**
 * The app string table. Function entries produce dynamic messages (counts,
 * names, error texts).
 */
export interface AppStrings {
  badgeLike: string;
  badgeNope: string;
  emptyTitle: string;
  emptyHint: string;
  /** The empty state's refill entry — the fill path made one click. */
  emptyAddButton: string;
  /** The empty state's group item count (plan step 12, N13). */
  emptySummary: (liked: number, rejected: number) => string;
  progressUnit: string;
  /** The progress bar's accessible name (the visible label stays the count). */
  progressAria: string;
  panelLikedTitle: string;
  panelSuggestedTitle: string;
  panelEmptyLiked: string;
  panelEmptySuggested: string;
  /** The two foot buttons name WHAT they copy — the panels sit side by side. */
  copyLikedButton: string;
  copySuggestedButton: string;
  closeButton: string;
  copyToast: (n: number) => string;
  noLikedToast: string;
  noSuggestedToast: string;
  copyFailed: string;
  copiedOne: (n: string) => string;
  /** The panel rows' accessible name — it announces the action, not just the item. */
  copyRowLabel: (name: string) => string;
  /** Brief button (R2b): name-first title carrying the privacy note (D59 — active sharing). */
  briefTitle: string;
  briefCopied: string;
  /** Jump CTA (D98): copies the composed prompt + opens chatgpt.com. */
  askChatGptButton: string;
  /** title/aria-label of the jump anchor — action first, then consequence. */
  askChatGptTitle: string;
  /**
   * The sticky confirmation the anchor flips into after a successful jump
   * (D103): names what the clipboard holds and what to do next, and holds
   * until the dialog closes — the fleeting toast cannot be skimmed over.
   */
  askConfirmed: string;
  /** Toast after the jump prompt copy succeeded. */
  jumpCopied: string;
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
  /** Hover-revealed labels for the expanding topbar buttons (D94): on
   *  hover the glyph morphs into the word and the button grows into a
   *  pill. Decorative — the button's accessible name stays its full
   *  title (aria-label), so the label carries aria-hidden. */
  btnAddLabel: string;
  btnExportLabel: string;
  btnDeleteLabel: string;
  btnSwipedLabel: string;
  btnLikedLabel: string;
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
  emptyAddButton: 'Add more — paste JSON',
  emptySummary: (liked, rejected) => liked + ' liked · ' + rejected + ' rejected',
  progressUnit: 'items',
  progressAria: 'Swipe progress',
  panelLikedTitle: 'Liked items',
  panelSuggestedTitle: 'Swiped items',
  panelEmptyLiked: 'No liked items yet.<br>Swipe right or tap the heart.',
  panelEmptySuggested: 'Nothing swiped yet.',
  copyLikedButton: 'Copy liked list',
  copySuggestedButton: 'Copy swiped list',
  closeButton: 'Close',
  copyToast: (n) => 'Copied: ' + n + ' items',
  noLikedToast: 'No liked items',
  noSuggestedToast: 'Nothing swiped yet',
  copyFailed: 'Copy failed — please copy manually',
  copiedOne: (n) => 'Copied: ' + n,
  copyRowLabel: (name) => 'Copy: ' + name,
  briefTitle:
    'Share with your agent — copies the group context + swipe state to the clipboard; ' + SHARING_NOTE,
  briefCopied: 'Copied for your agent — the group context + swipe state are in the clipboard',
  askChatGptButton: ASK_CHATGPT_BUTTON,
  askChatGptTitle: ASK_CHATGPT_TITLE,
  askConfirmed: 'Prompt copied — switch to ChatGPT and paste',
  jumpCopied: 'Prompt copied — paste it into ChatGPT',
  undoNothing: 'Nothing to undo',
  undoToast: (n) => 'Undo: ' + n,
  saveFailed: (m) => 'Save failed: ' + m,
  saveFailedQuota: 'Save failed: browser storage is full',
  overlayTitle: 'App unreachable',
  pickerTitle: 'Active group',
  pickerLabel: 'Groups',
  pickerAria: 'Groups',
  pickerNewGroup: 'New group',
  btnSuggestedTitle: 'Everything you have swiped',
  btnMatchesTitle: 'Liked items',
  btnAddLabel: 'Add',
  btnExportLabel: 'Export',
  btnDeleteLabel: 'Delete',
  btnSwipedLabel: 'Show swiped',
  btnLikedLabel: 'Show Liked',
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
  /** The fill flow as three numbered steps: copy → describe → paste. */
  step1: string;
  step2: string;
  step3: string;
  /** Start-card button: copies the agent guide (the /agent.md content). */
  copyInstructionsButton: string;
  /** Toast after the instructions copy succeeded. */
  instructionsCopied: string;
  /** Copy-failure toast. */
  copyFailed: string;
  /** Ghost-twin CTA (D98): copies the composed prompt + opens ChatGPT. */
  askChatGptButton: string;
  /** title/aria-label of the jump anchor — action first, then consequence. */
  askChatGptTitle: string;
  /**
   * The sticky confirmation the anchor flips into after a successful jump
   * (D103): names what the clipboard holds and what to do next, and holds
   * until the dialog closes — the fleeting toast cannot be skimmed over.
   */
  askConfirmed: string;
}

export const HOWTO: HowToStrings = {
  title: 'Nothing to swipe yet',
  step1: 'Copy the instructions — they give your AI assistant everything it needs.',
  step2: 'Describe roughly what you want to swipe to any AI assistant (ChatGPT, Claude, …).',
  step3: 'Paste the JSON it gives you back below — the app fills instantly, no reload.',
  copyInstructionsButton: 'Copy instructions',
  instructionsCopied: 'Instructions copied — hand them to any AI assistant',
  copyFailed: 'Copy failed — please copy manually',
  askChatGptButton: ASK_CHATGPT_BUTTON,
  askChatGptTitle: ASK_CHATGPT_TITLE,
  askConfirmed: 'Prompt copied — switch to ChatGPT and paste',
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
  /** Textarea placeholder — tells the user to paste; no shape to fill in. */
  placeholder: string;
  insertButton: string;
  closeButton: string;
  /** title/aria-label of the topbar trigger button. */
  buttonTitle: string;
  /**
   * The "Ask ChatGPT" jump anchor (D101): the fill dialog's twin of the
   * start card's and the panel foots' jumps (D98). The create-group frame
   * emits the fresh-group prompt (D99); the append frame emits the active
   * group's context (D101). Same label/title as the other anchors.
   */
  askChatGptButton: string;
  askChatGptTitle: string;
  /**
   * The sticky confirmation the anchor flips into after a successful jump
   * (D103): names what the clipboard holds and what to do next, and holds
   * until the dialog closes — the fleeting toast cannot be skimmed over.
   */
  askConfirmed: string;
  /**
   * Inline success result; skipped items are mentioned only when > 0, and
   * re-imported already-swiped items (D46: they land in current[key] but
   * stay out of the session) are named only when > 0.
   */
  resultOk: (imported: number, skipped: number, swipedAdded: number) => string;
  /**
   * Error texts per locale-neutral code (REQUIREMENTS §6 item 4). Keyed by
   * the code union: a new code without a translation breaks the build.
   */
  errors: Record<PasteImportErrorCode, string>;
}

export const PASTE: PasteStrings = {
  title: 'Add suggestions',
  hint: 'Paste the JSON your agent gave you — your items are appended and your swipes are kept. A payload carrying a different group key switches the app to that group. The payload can carry an optional one-line note about the group (it replaces the old note; without one, the note stays).',
  newGroupTitle: 'Create a new group',
  newGroupHint:
    'Paste the JSON for a new group — the key in the payload creates the group. It can carry an optional one-line note; the group joins the picker beside your existing ones.',
  placeholder: 'Paste the JSON from your agent here — it imports automatically',
  insertButton: 'Add',
  closeButton: 'Close',
  buttonTitle: 'Add suggestions — paste the JSON from your agent',
  askChatGptButton: ASK_CHATGPT_BUTTON,
  askChatGptTitle: ASK_CHATGPT_TITLE,
  askConfirmed: 'Prompt copied — switch to ChatGPT and paste',
  resultOk: (imported, skipped, swipedAdded) =>
    'Added: ' + imported +
    (skipped > 0 ? ', skipped: ' + skipped : '') +
    (swipedAdded > 0
      ? ' — ' + swipedAdded + ' already swiped, staying out of the current pool'
      : ''),
  errors: {
    // Reachable causes are a swipe fly-off or a load still settling — not
    // necessarily another import (the modal's own close lock makes the
    // latter unreachable from the UI).
    busy: 'The app is busy — a swipe or a load is still settling. Please try again in a moment.',
    'too-large': 'This paste is too large (max ~1 MB).',
    'invalid-json': 'Could not find readable JSON in this paste.',
    // Plain-language errors (D92): the contract jargon (version
    // numbers, legacy field names) never surfaces — every error names the
    // remedy. The forbidden-fields text keeps the five field names (N11 —
    // the user hands them back to the agent), framed as "older version".
    'invalid-payload':
      'That JSON is not in the format the app expects — copy the instructions to your agent again and ask for a fresh payload.',
    'forbidden-fields':
      'That JSON contains fields from an older version of the app (family, feature, deck, given, meta) — ask your agent for a fresh payload.',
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
        'Moves the swiped items of the active group back to the unswiped list — they become swipable again.',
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
        'This moves ' +
        pluralCount(restored, ' swiped item', ' swiped items') +
        ' back to the unswiped list.'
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
    'Progress reset: ' + pluralCount(restored, ' item', ' items') + ' back in the unswiped list',
  noOp: 'Nothing matched — nothing was changed.',
  errors: {
    busy: 'The app is busy — a swipe or a load is still settling. Please try again in a moment.',
    'no-key': 'There is no active group to act on.',
    'storage-failed': 'Deleting failed — the browser storage rejected the write.',
  },
};
