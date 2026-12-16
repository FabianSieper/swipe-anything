/**
 * i18n/strings.ts — English-only table unit tests (R7, D89).
 *
 * No IndexedDB, no components: every table exists and is complete, the
 * error maps are TOTAL over their code unions (a new code without a
 * string breaks the build — these tests pin the maps at runtime too),
 * the dynamic builders produce sensible strings, and the module exports
 * no language pickers — there is no second language to pick.
 */
import { describe, expect, it } from 'vitest';
import * as stringsModule from '../../src/app/i18n/strings';
import { DELETE, GATE, HOWTO, PASTE, STRINGS } from '../../src/app/i18n/strings';
import type { DeleteOp } from '../../src/app/data/delete';
import type { PasteImportErrorCode } from '../../src/app/data/paste-import';

/**
 * Mirrors the PasteImportErrorCode union. Typed as a Record keyed by the
 * union: a new code without an entry here breaks the BUILD, so the
 * runtime key comparison below can never drift silently.
 */
const ALL_PASTE_ERROR_CODES: Record<PasteImportErrorCode, true> = {
  busy: true,
  'too-large': true,
  'invalid-json': true,
  'invalid-payload': true,
  'forbidden-fields': true,
  'storage-failed': true,
};

/** Mirrors the delete outcome's error-code union (delete.ts). */
const ALL_DELETE_ERROR_CODES: Record<'busy' | 'no-key' | 'storage-failed', true> = {
  busy: true,
  'no-key': true,
  'storage-failed': true,
};

/** Mirrors the DeleteOp union — three ops, no `category` (gone with the categories). */
const ALL_DELETE_OPS: Record<DeleteOp, true> = {
  key: true,
  progress: true,
  all: true,
};

/**
 * Every string leaf of a table is a non-empty string; functions (dynamic
 * builders) are allowed and pinned by their own tests; nested records
 * (actions, errors) are checked recursively.
 */
function expectFilledStrings(table: object): void {
  for (const [key, value] of Object.entries(table) as Array<[string, unknown]>) {
    if (typeof value === 'string') {
      expect(value.length, key).toBeGreaterThan(0);
    } else if (typeof value === 'function') {
      // Dynamic builder — pinned by its dedicated test below.
    } else if (value !== null && typeof value === 'object') {
      expectFilledStrings(value as Record<string, unknown>);
    } else {
      throw new Error(`unexpected entry type for ${key}`);
    }
  }
}

describe('module exports — English only (R7, D89)', () => {
  it('exports exactly the five tables — no language pickers', () => {
    // The *ForLang() pickers and the Lang type are gone: a reintroduced
    // picker would show up as an extra export here. (The Lang type itself
    // is compile-time only; the export pin catches the runtime half.)
    expect(Object.keys(stringsModule).sort()).toEqual(['DELETE', 'GATE', 'HOWTO', 'PASTE', 'STRINGS']);
  });
});

describe('STRINGS — the app table', () => {
  const STRING_KEYS = [
    'badgeLike',
    'badgeNope',
    'emptyTitle',
    'emptyHint',
    'emptyAddButton',
    'emptySummary',
    'progressUnit',
    'progressAria',
    'panelLikedTitle',
    'panelSuggestedTitle',
    'panelEmptyLiked',
    'panelEmptySuggested',
    'copyLikedButton',
    'copySuggestedButton',
    'closeButton',
    'copyToast',
    'noLikedToast',
    'noSuggestedToast',
    'copyFailed',
    'copiedOne',
    'copyRowLabel',
    'briefTitle',
    'briefCopied',
    'askChatGptButton',
    'askChatGptTitle',
    'askConfirmed',
    'jumpCopied',
    'undoNothing',
    'undoToast',
    'saveFailed',
    'saveFailedQuota',
    'overlayTitle',
    'pickerTitle',
    'pickerLabel',
    'pickerAria',
    'pickerNewGroup',
    'btnSuggestedTitle',
    'btnMatchesTitle',
    'btnAddLabel',
    'btnExportLabel',
    'btnDeleteLabel',
    'btnSwipedLabel',
    'btnLikedLabel',
    'btnLikeTitle',
    'btnNopeTitle',
    'btnUndoTitle',
    'btnSoundOnTitle',
    'btnSoundOffTitle',
  ];

  it('carries the full app table — nothing missing, nothing extra', () => {
    // The AppStrings interface enforces this at compile time; pinning the
    // exact key list catches a renamed or dropped entry at runtime too.
    expect(Object.keys(STRINGS).sort()).toEqual([...STRING_KEYS].sort());
  });

  it('every entry is a non-empty string or a function', () => {
    expectFilledStrings(STRINGS);
  });

  it('the progress unit is the generic count word (no family names)', () => {
    expect(STRINGS.progressUnit).toBe('items');
  });

  it('the progress bar carries its own accessible name (not the bare unit)', () => {
    expect(STRINGS.progressAria).toBe('Swipe progress');
  });

  it('emptySummary names both counts', () => {
    const text = STRINGS.emptySummary(3, 2);
    expect(text).toContain('3');
    expect(text).toContain('2');
  });

  it('copyToast, undoToast and saveFailed carry their inputs', () => {
    expect(STRINGS.copyToast(7)).toContain('7');
    expect(STRINGS.copiedOne('Wolldecke')).toContain('Wolldecke');
    expect(STRINGS.undoToast('Birds of Paradise')).toContain('Birds of Paradise');
    expect(STRINGS.saveFailed('disk on fire')).toContain('disk on fire');
  });

  it('the row label names the action and the item (D92)', () => {
    const label = STRINGS.copyRowLabel('Dune');
    expect(label).toContain('Copy');
    expect(label).toContain('Dune');
  });
});

describe('how-to card and storage gate', () => {
  it('the how-to card is a complete table', () => {
    expect(Object.keys(HOWTO).sort()).toEqual([
      'askChatGptButton',
      'askChatGptTitle',
      'askConfirmed',
      'copyFailed',
      'copyInstructionsButton',
      'instructionsCopied',
      'step1',
      'step2',
      'step3',
      'title',
    ]);
    expectFilledStrings(HOWTO);
  });

  it('the storage gate is a complete table', () => {
    expect(Object.keys(GATE).sort()).toEqual(['hint', 'retry', 'title']);
    expectFilledStrings(GATE);
  });
});

describe('paste-modal strings', () => {
  it('carries the shared strings plus both frames (open + create-group)', () => {
    expect(Object.keys(PASTE).sort()).toEqual([
      'askChatGptButton',
      'askChatGptTitle',
      'askConfirmed',
      'buttonTitle',
      'closeButton',
      'errors',
      'hint',
      'insertButton',
      'newGroupHint',
      'newGroupTitle',
      'placeholder',
      'resultOk',
      'title',
    ]);
    expectFilledStrings(PASTE);
  });

  it('the Ask-ChatGPT anchor carries the D98 label and title', () => {
    // Same label/title as the start card's and the panel foots' anchors —
    // the brief copy (D100) left the dialog with D101, the jump came in.
    expect(PASTE.askChatGptButton).toBe('Ask ChatGPT');
    expect(PASTE.askChatGptTitle).toContain('copies the prompt');
    expect(PASTE.askChatGptTitle).toContain('chatgpt.com');
  });

  it('the placeholder tells the user to paste (D92 — not a shape to fill in)', () => {
    expect(PASTE.placeholder).toContain('Paste');
    expect(PASTE.placeholder).toContain('agent');
  });

  it('the error map is total over the paste error codes', () => {
    expect(Object.keys(PASTE.errors).sort()).toEqual(Object.keys(ALL_PASTE_ERROR_CODES).sort());
    for (const text of Object.values(PASTE.errors)) {
      expect(text.length).toBeGreaterThan(0);
    }
  });

  it('the forbidden-fields error names all five rejected fields (N11)', () => {
    const text = PASTE.errors['forbidden-fields'];
    for (const field of ['family', 'feature', 'deck', 'given', 'meta']) {
      expect(text).toContain(field);
    }
  });

  it('resultOk mentions skipped and already-swiped items only when there are any', () => {
    const plain = PASTE.resultOk(3, 0, 0).toLowerCase();
    expect(plain).toContain('3');
    expect(plain).not.toContain('skip');
    expect(plain).not.toContain('already swiped');
    const withSkips = PASTE.resultOk(3, 2, 0).toLowerCase();
    expect(withSkips).toContain('3');
    expect(withSkips).toContain('2');
    expect(withSkips).toContain('skip');
    const withSwiped = PASTE.resultOk(3, 0, 1).toLowerCase();
    expect(withSwiped).toContain('1 already swiped');
    expect(withSwiped).toContain('staying out of the current pool');
  });
});

describe('data-dialog (delete) strings', () => {
  it('carries the dialog strings — no category-wipe note (categories are gone)', () => {
    expect(Object.keys(DELETE).sort()).toEqual([
      'actions',
      'buttonTitle',
      'cancelButton',
      'closeButton',
      'confirmButton',
      'confirmLine',
      'errors',
      'hint',
      'noOp',
      'resultKeys',
      'resultProgress',
      'title',
    ]);
    expectFilledStrings(DELETE);
  });

  it('the actions map is total over the three ops — key, progress, all', () => {
    expect(Object.keys(DELETE.actions).sort()).toEqual(Object.keys(ALL_DELETE_OPS).sort());
    for (const action of Object.values(DELETE.actions)) {
      expect(action.label.length).toBeGreaterThan(0);
      expect(action.description.length).toBeGreaterThan(0);
    }
  });

  it('the error map is total over the delete error codes', () => {
    expect(Object.keys(DELETE.errors).sort()).toEqual(Object.keys(ALL_DELETE_ERROR_CODES).sort());
    for (const text of Object.values(DELETE.errors)) {
      expect(text.length).toBeGreaterThan(0);
    }
  });

  it('confirmLine previews the numbers per op (D16)', () => {
    expect(DELETE.confirmLine('key', 1, 4, 0)).toContain('1');
    expect(DELETE.confirmLine('key', 1, 4, 0)).toContain('4');
    expect(DELETE.confirmLine('all', 3, 12, 0)).toContain('3');
    expect(DELETE.confirmLine('all', 3, 12, 0)).toContain('12');
    // The progress reset previews the move-back count, not the pools.
    expect(DELETE.confirmLine('progress', 0, 0, 5)).toContain('5');
  });

  it('confirmLine pluralizes groups and items', () => {
    // '1 group' is a prefix of '1 groups' — the negation is the guard.
    const one = DELETE.confirmLine('key', 1, 1, 0);
    expect(one).toContain('1 group');
    expect(one).not.toContain('1 groups');
    expect(DELETE.confirmLine('key', 2, 5, 0)).toContain('2 groups');
    expect(DELETE.confirmLine('key', 2, 5, 0)).toContain('5 items');
  });

  it('the result lines carry the outcome numbers', () => {
    expect(DELETE.resultKeys(2, 7)).toContain('2');
    expect(DELETE.resultKeys(2, 7)).toContain('7');
    expect(DELETE.resultProgress(4)).toContain('4');
  });
});