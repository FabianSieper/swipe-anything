/**
 * Per-mode UI strings (i18n).
 *
 * The two families share the same design language (soft stone, architectural);
 * they are told apart by emoji + name, never by a separate colour scheme. The
 * MTG family uses English UI strings, Geschenke German. These strings are
 * shared by the data layer (error/save toasts) and the UI layer.
 */

import type { Lang } from '../data/categories';
import type { PasteImportErrorCode } from '../data/paste-import';
import type { DeleteOp } from '../data/delete';

export type Mode = 'mtg' | 'geschenke';

/**
 * The shape of the per-mode string table. Function entries produce dynamic
 * messages (counts, names, error texts); `emptySummary` is null when the mode
 * shows no end-of-pool summary.
 */
export interface ModeStrings {
  lang: Lang;
  title: string;
  emoji: string;
  badgeLike: string;
  badgeNope: string;
  emptyTitle: string;
  emptyHint: string;
  emptySummary: ((liked: number, rejected: number) => string) | null;
  progressUnit: string;
  panelLikedTitle: string;
  panelSuggestedTitle: string;
  panelEmptyLiked: string;
  panelEmptySuggested: string;
  copyButton: string;
  closeButton: string;
  noArtData: string;
  categoryLabel: string;
  modeSelectSub: string;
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

/**
 * The first-visit how-to card (REQUIREMENTS.md §2). It shows before any
 * category exists, so it is not part of the per-mode tables — it follows the
 * browser language instead (de* → German, everything else English).
 */
export interface HowToStrings {
  title: string;
  /** The fill flow in one breath: copy instructions → agent → paste JSON. */
  hint: string;
  /** Start-card button: copies the agent guide (the /agent.md content). */
  copyInstructionsButton: string;
  /** Toast after the instructions copy succeeded. */
  instructionsCopied: string;
  /** Browser-language copy-failure toast (the start card has no family). */
  copyFailed: string;
}

export const HOWTO: Record<'en' | 'de', HowToStrings> = {
  en: {
    title: 'Nothing to swipe yet',
    hint: 'Copy the instructions to your AI agent, describe roughly what you want to swipe, and paste the JSON it gives you back — the app fills instantly, no reload.',
    copyInstructionsButton: 'Copy instructions for the agent',
    instructionsCopied: 'Instructions copied — hand them to your agent',
    copyFailed: 'Copy failed — please copy manually',
  },
  de: {
    title: 'Noch nichts zum Swipen',
    hint: 'Kopiere die Anweisungen zu deinem KI-Agenten, beschreibe ihm grob, was du swipen willst, und füge das JSON ein, das er dir gibt — die App füllt sich sofort, ohne Neuladen.',
    copyInstructionsButton: 'Anweisungen für den Agenten kopieren',
    instructionsCopied: 'Anweisungen kopiert — gib sie deinem Agenten',
    copyFailed: 'Kopieren fehlgeschlagen — bitte manuell kopieren',
  },
};

/** Picks the how-to strings from a browser language tag. */
export function howToForLang(lang: string | undefined | null): HowToStrings {
  return String(lang || '').toLowerCase().startsWith('de') ? HOWTO.de : HOWTO.en;
}

/**
 * The storage-gate card (R4, D84): the full-screen replacement for the
 * app when the pre-boot storage check fails. Like the how-to card it
 * follows the browser language (it replaces the app before any family
 * is picked).
 */
export interface GateStrings {
  title: string;
  /** What happened + what to do: allow site data, close other tabs. */
  hint: string;
  /** The single recovery action — reloads, which re-runs the gate. */
  retry: string;
}

export const GATE: Record<'en' | 'de', GateStrings> = {
  en: {
    title: 'Storage unavailable',
    hint: 'The app keeps your swipes in this browser, but storage is blocked or unavailable here. Allow site data (cookies) for this page, close other tabs of the app, then try again.',
    retry: 'Try again',
  },
  de: {
    title: 'Speicher nicht verfügbar',
    hint: 'Die App legt deine Swipes im Browser ab, doch der Speicher ist hier blockiert oder nicht verfügbar. Erlaube Website-Daten (Cookies) für diese Seite, schließe andere Tabs der App und versuche es erneut.',
    retry: 'Erneut versuchen',
  },
};

/** Picks the gate-card strings from a browser language tag. */
export function gateForLang(lang: string | undefined | null): GateStrings {
  return String(lang || '').toLowerCase().startsWith('de') ? GATE.de : GATE.en;
}

/**
 * The string tables, keyed by mode.
 */
export const STRINGS: Record<Mode, ModeStrings> = {
  mtg: {
    lang: 'en',
    title: 'MTG',
    emoji: '🃏',
    badgeLike: 'LIKE',
    badgeNope: 'NOPE',
    emptyTitle: 'All done',
    emptyHint: 'Want more? Ask your AI agent for a new JSON payload and paste it into the app — no reload needed.',
    emptySummary: null,
    progressUnit: 'cards',
    panelLikedTitle: 'Liked cards',
    panelSuggestedTitle: 'Already suggested',
    panelEmptyLiked: 'No liked cards yet.<br>Swipe right or tap the heart.',
    panelEmptySuggested: 'No suggested cards yet.',
    copyButton: 'Copy list',
    closeButton: 'Close',
    noArtData: '(no data)',
    categoryLabel: 'Category',
    modeSelectSub: 'What shall we continue with?',
    copyToast: (n) => 'Copied: ' + n + ' cards',
    noLikedToast: 'No liked cards',
    noSuggestedToast: 'No suggested cards',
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
    pickerTitle: 'Active deck',
    pickerLabel: 'Decks',
    pickerAria: 'Decks',
    pickerNewGroup: 'New group',
    btnSuggestedTitle: 'Already-suggested cards',
    btnMatchesTitle: 'Liked cards',
    btnLikeTitle: 'Like (→)',
    btnNopeTitle: 'Reject (←)',
    btnUndoTitle: 'Undo (last swipe)',
    btnSoundOnTitle: 'Mute hover sounds',
    btnSoundOffTitle: 'Unmute hover sounds',
  },

  geschenke: {
    lang: 'de',
    title: 'Geschenke',
    emoji: '🎁',
    badgeLike: 'Gefällt',
    badgeNope: 'Nein',
    emptyTitle: 'Alles erledigt',
    emptyHint: 'Neue Ideen: Frag deinen KI-Agenten nach einem neuen JSON und füge es in der App ein — ohne Neuladen.',
    emptySummary: (liked, rejected) => liked + ' gefällt · ' + rejected + ' abgelehnt',
    progressUnit: 'Ideen',
    panelLikedTitle: 'Gewünscht',
    panelSuggestedTitle: 'Bereits vorgeschlagen',
    panelEmptyLiked: 'Noch keine Wunsch-Ideen.<br>Swipe nach rechts oder tippe auf das Herz.',
    panelEmptySuggested: 'Noch keine Vorschläge.',
    copyButton: 'Liste kopieren',
    closeButton: 'Schließen',
    noArtData: '(keine Daten)',
    categoryLabel: 'Kategorie',
    modeSelectSub: 'Womit sollen wir weitermachen?',
    copyToast: (n) => 'Kopiert: ' + n + ' Ideen',
    noLikedToast: 'Keine Wunsch-Ideen',
    noSuggestedToast: 'Keine Vorschläge',
    copyFailed: 'Kopieren fehlgeschlagen — bitte manuell kopieren',
    copiedOne: (n) => 'Kopiert: ' + n,
    briefTitle:
      'Kopiert Gruppen-Kontext + Swipe-Stand in die Zwischenablage — du teilst aktiv',
    briefCopied: 'Brief kopiert — Gruppen-Kontext + Swipe-Stand liegen in der Zwischenablage',
    undoNothing: 'Nichts zum Rückgängigmachen',
    undoToast: (n) => 'Rückgängig: ' + n,
    saveFailed: (m) => 'Fehler beim Speichern: ' + m,
    saveFailedQuota: 'Speichern fehlgeschlagen: Browser-Speicher ist voll',
    overlayTitle: 'App nicht erreichbar',
    pickerTitle: 'Aktive Person',
    pickerLabel: 'Personen',
    pickerAria: 'Personen',
    pickerNewGroup: 'Neue Gruppe',
    btnSuggestedTitle: 'Bereits vorgeschlagen',
    btnMatchesTitle: 'Gewünschte Ideen',
    btnLikeTitle: 'Gefallen (→)',
    btnNopeTitle: 'Ablehnen (←)',
    btnUndoTitle: 'Rückgängig (letzter Swipe)',
    btnSoundOnTitle: 'Hover-Töne stummschalten',
    btnSoundOffTitle: 'Hover-Töne einschalten',
  },
};

/* ── Paste modal (contract 3, the fill entry) ─────────────────── */

/**
 * The paste-import modal's strings. Family-independent like the how-to
 * card: the payload carries its own family, and the modal can open before
 * any category exists (start card, D64) — so it follows the browser
 * language instead of the mode tables.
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

export const PASTE: Record<'en' | 'de', PasteStrings> = {
  en: {
    title: 'Add suggestions',
    hint: 'Paste the JSON your agent gave you — your items are appended and your swipes are kept. An optional groupContext field sets the group note (it overwrites; if absent, the note stays).',
    newGroupTitle: 'Create a new group',
    newGroupHint:
      'Paste the JSON for a new deck or person — the key in the payload creates the group, and an optional groupContext field sets its note. The group joins the picker beside your existing ones.',
    placeholder: '{"contract": 3, "family": …}',
    insertButton: 'Add',
    closeButton: 'Close',
    buttonTitle: 'Add from agent (paste JSON)',
    resultOk: (imported, skipped) =>
      'Added: ' + imported + (skipped > 0 ? ', skipped: ' + skipped : ''),
    errors: {
      // Reachable causes are a swipe fly-off or a category load still
      // settling — not necessarily another import (the modal's own close
      // lock makes the latter unreachable from the UI).
      busy: 'The app is busy — a swipe or a load is still settling. Please try again in a moment.',
      'too-large': 'This paste is too large (max ~1 MB).',
      'invalid-json': 'Could not find readable JSON in this paste.',
      'invalid-payload': 'This is not a valid contract-3 import payload.',
      'forbidden-fields': 'The payload contains deck/given/meta fields — those are not allowed.',
      feature: 'This family/feature combination is not supported.',
      'storage-failed': 'Saving failed — the browser storage rejected the write.',
    },
  },
  de: {
    title: 'Vorschläge einfügen',
    hint: 'Füge das JSON ein, das dir dein Agent gegeben hat — deine Items werden ergänzt und deine Swipes bleiben erhalten. Ein optionales groupContext-Feld setzt die Gruppen-Notiz (es überschreibt sie; fehlt das Feld, bleibt die Notiz).',
    newGroupTitle: 'Neue Gruppe anlegen',
    newGroupHint:
      'Füge das JSON für ein neues Deck oder eine neue Person ein — der Key im Payload legt die Gruppe an, ein optionales groupContext-Feld setzt ihre Notiz. Die Gruppe erscheint im Picker neben deinen vorhandenen.',
    placeholder: '{"contract": 3, "family": …}',
    insertButton: 'Einfügen',
    closeButton: 'Schließen',
    buttonTitle: 'Aus dem Agenten einfügen (JSON)',
    resultOk: (imported, skipped) =>
      imported + ' hinzugefügt' + (skipped > 0 ? ', ' + skipped + ' übersprungen' : ''),
    errors: {
      busy: 'Die App ist beschäftigt — ein Swipe oder ein Laden läuft noch. Bitte gleich erneut versuchen.',
      'too-large': 'Dieser Einfügetext ist zu groß (max. ~1 MB).',
      'invalid-json': 'Im eingefügten Text wurde kein lesbares JSON gefunden.',
      'invalid-payload': 'Das ist kein gültiges Vertrag-3-Import-Payload.',
      'forbidden-fields': 'Das Payload enthält deck/given/meta-Felder — die sind nicht erlaubt.',
      feature: 'Diese Familie/Funktion wird nicht unterstützt.',
      'storage-failed': 'Speichern fehlgeschlagen — der Browser-Speicher hat den Schreibvorgang abgelehnt.',
    },
  },
};

/** Picks the paste-modal strings from a browser language tag (like the how-to). */
export function pasteForLang(lang: string | undefined | null): PasteStrings {
  return String(lang || '').toLowerCase().startsWith('de') ? PASTE.de : PASTE.en;
}

/* ── data dialog (delete operations, D16/D85) ───────────────────── */

/** "3 groups" / "1 group" — the delete dialog's count lines. */
function pluralCount(n: number, one: string, many: string): string {
  return n + (n === 1 ? one : many);
}

/**
 * The data dialog's strings. Unlike the paste modal (family-independent,
 * sometimes shown pre-category → browser language), the dialog always
 * operates inside a category — it follows the ACTIVE category's language
 * (the topbar's pattern).
 */
export interface DeleteStrings {
  /** title/aria-label of the topbar trigger button. */
  buttonTitle: string;
  /** Dialog heading (the aria-labelledby target). */
  title: string;
  /** One-line explanation — including the permanence warning. */
  hint: string;
  /** The four actions: label + what the action does. */
  actions: Record<DeleteOp, { label: string; description: string }>;
  /**
   * Extra sentence for the category wipe, shown only while the MTG family
   * is active: its two CATEGORIES share one data FAMILY, so emptying one
   * empties both — the base description alone would under-say it (and a
   * generic "the other category stays untouched" would be a lie here).
   */
  categoryWipeMtgNote: string;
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
  /** Result line after a key/category/all delete ran. */
  resultKeys: (keys: number, items: number) => string;
  /** Result line after a progress reset ran. */
  resultProgress: (restored: number) => string;
  /** Zero across the board — nothing matched, nothing changed. */
  noOp: string;
  /** Error texts per locale-neutral code (the delete outcome's union). */
  errors: Record<'busy' | 'no-key' | 'storage-failed', string>;
}

export const DELETE: Record<'en' | 'de', DeleteStrings> = {
  en: {
    buttonTitle: 'Manage data (delete)',
    title: 'Data',
    hint: 'Manage what the app stores in this browser. Deletes are permanent — there is no undo.',
    actions: {
      key: {
        label: 'Delete current group',
        description: 'Removes the active group with all its items and notes — across every view (MTG: both card views + the shared lists).',
      },
      category: {
        label: 'Empty entire category',
        description: 'Removes every group stored under the current category.',
      },
      progress: {
        label: 'Reset progress',
        description: 'Moves the swiped items of the active group back to its pool — they become swipable again.',
      },
      all: {
        label: 'Delete everything',
        description: 'Removes every group and item of all categories — the app returns to the start (how-to).',
      },
    },
    categoryWipeMtgNote:
      'The two MTG views share one data family — emptying either one empties both, plus the shared deck lists.',
    confirmButton: 'Delete',
    cancelButton: 'Cancel',
    closeButton: 'Close',
    confirmLine: (op, keys, items, restored) => {
      if (op === 'progress') {
        return 'This moves ' + pluralCount(restored, ' swiped item', ' swiped items') + ' back to the pool.';
      }
      if (op === 'all') {
        return (
          'This removes every group and item — ' +
          pluralCount(keys, ' group', ' groups') +
          ', ' +
          pluralCount(items, ' item', ' items') +
          '. All categories return to the start.'
        );
      }
      return 'This removes ' + pluralCount(keys, ' group', ' groups') + ' and ' + pluralCount(items, ' item', ' items') + '.';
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
  },
  de: {
    buttonTitle: 'Daten verwalten (Löschen)',
    title: 'Daten',
    hint: 'Verwalte, was die App in diesem Browser speichert. Löschen ist endgültig — es gibt kein Undo.',
    actions: {
      key: {
        label: 'Aktuelle Gruppe löschen',
        description: 'Entfernt die aktive Gruppe mit allen ihren Items und Notizen — über alle Views hinweg (MTG: beide Karten-Views + die geteilten Listen).',
      },
      category: {
        label: 'Gesamte Kategorie leeren',
        description: 'Entfernt alle Gruppen, die unter der aktuellen Kategorie gespeichert sind.',
      },
      progress: {
        label: 'Fortschritt zurücksetzen',
        description: 'Verschiebt die geswipeten Items der aktiven Gruppe zurück in den Pool — sie sind wieder swipbar.',
      },
      all: {
        label: 'Alles löschen',
        description: 'Entfernt alle Gruppen und Items aller Kategorien — die App startet neu (How-to).',
      },
    },
    categoryWipeMtgNote:
      'Die beiden MTG-Views teilen sich eine Datenfamilie — leert man eine, werden beide geleert, inklusive der geteilten Deck-Listen.',
    confirmButton: 'Löschen',
    cancelButton: 'Abbrechen',
    closeButton: 'Schließen',
    confirmLine: (op, keys, items, restored) => {
      if (op === 'progress') {
        return 'Das verschiebt ' + pluralCount(restored, ' geswipetes Item', ' geswipete Items') + ' zurück in den Pool.';
      }
      if (op === 'all') {
        return (
          'Das entfernt alle Gruppen und Items — ' +
          pluralCount(keys, ' Gruppe', ' Gruppen') +
          ', ' +
          pluralCount(items, ' Item', ' Items') +
          '. Alle Kategorien starten neu.'
        );
      }
      return 'Das entfernt ' + pluralCount(keys, ' Gruppe', ' Gruppen') + ' und ' + pluralCount(items, ' Item', ' Items') + '.';
    },
    resultKeys: (keys, items) =>
      'Gelöscht: ' + pluralCount(keys, ' Gruppe', ' Gruppen') + ', ' + pluralCount(items, ' Item', ' Items'),
    resultProgress: (restored) =>
      'Fortschritt zurückgesetzt: ' + pluralCount(restored, ' Item', ' Items') + ' zurück im Pool',
    noOp: 'Nichts gefunden — es wurde nichts geändert.',
    errors: {
      busy: 'Die App ist beschäftigt — ein Swipe oder ein Laden läuft noch. Bitte gleich erneut versuchen.',
      'no-key': 'Es gibt keine aktive Gruppe, auf die sich die Aktion beziehen könnte.',
      'storage-failed': 'Löschen fehlgeschlagen — der Browser-Speicher hat den Schreibvorgang abgelehnt.',
    },
  },
};

/** Picks the data dialog's strings from a language tag (the category's). */
export function deleteForLang(lang: string | undefined | null): DeleteStrings {
  return String(lang || '').toLowerCase().startsWith('de') ? DELETE.de : DELETE.en;
}
