/**
 * Per-mode UI strings (i18n).
 *
 * The two families share the same design language (soft stone, architectural);
 * they are told apart by emoji + name, never by a separate colour scheme. The
 * MTG family uses English UI strings, Geschenke German. These strings are
 * shared by the data layer (error/save toasts) and the UI layer.
 */

import type { Lang } from '../data/categories';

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
  undoNothing: string;
  undoToast: (n: string) => string;
  saveFailed: (m: string) => string;
  /** Dedicated hint for a full browser disk (IDB QuotaExceededError). */
  saveFailedQuota: string;
  overlayTitle: string;
  pickerTitle: string;
  pickerLabel: string;
  pickerAria: string;
  btnSuggestedTitle: string;
  btnMatchesTitle: string;
  btnLikeTitle: string;
  btnNopeTitle: string;
  btnUndoTitle: string;
  btnSoundOnTitle: string;
  btnSoundOffTitle: string;
  exportTitle: string;
  exportUnswiped: string;
  exportSwiped: string;
  exportLiked: string;
  exportDisliked: string;
  exportFormat: string;
  exportFailed: string;
}

/**
 * The first-visit how-to card (REQUIREMENTS.md §2). It shows before any
 * category exists, so it is not part of the per-mode tables — it follows the
 * browser language instead (de* → German, everything else English).
 */
export interface HowToStrings {
  title: string;
  hint: string;
  agentLabel: string;
}

export const HOWTO: Record<'en' | 'de', HowToStrings> = {
  en: {
    title: 'Nothing to swipe yet',
    hint: 'Ask your local AI agent to fill this app — it discovers everything it needs on its own. After it filled the app, reload this page.',
    agentLabel: 'Agent entry point',
  },
  de: {
    title: 'Noch nichts zum Swipen',
    hint: 'Bitte deinen lokalen KI-Agenten, diese App zu füllen — er findet alles selbstständig. Danach diese Seite neu laden.',
    agentLabel: 'Agent-Einstieg',
  },
};

/** Picks the how-to strings from a browser language tag. */
export function howToForLang(lang: string | undefined | null): HowToStrings {
  return String(lang || '').toLowerCase().startsWith('de') ? HOWTO.de : HOWTO.en;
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
    emptyHint: 'To load more suggestions, let an LLM agent fill the file, then reload the app.',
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
    undoNothing: 'Nothing to undo',
    undoToast: (n) => 'Undo: ' + n,
    saveFailed: (m) => 'Save failed: ' + m,
    saveFailedQuota: 'Save failed: browser storage is full',
    overlayTitle: 'App unreachable',
    pickerTitle: 'Active deck',
    pickerLabel: 'Decks',
    pickerAria: 'Decks',
    btnSuggestedTitle: 'Already-suggested cards',
    btnMatchesTitle: 'Liked cards',
    btnLikeTitle: 'Like (→)',
    btnNopeTitle: 'Reject (←)',
    btnUndoTitle: 'Undo (last swipe)',
    btnSoundOnTitle: 'Mute hover sounds',
    btnSoundOffTitle: 'Unmute hover sounds',
    exportTitle: 'Export lists',
    exportUnswiped: 'Remaining cards',
    exportSwiped: 'Swiped cards',
    exportLiked: 'Liked cards',
    exportDisliked: 'Rejected cards',
    exportFormat: 'Format',
    exportFailed: 'Export failed',
  },

  geschenke: {
    lang: 'de',
    title: 'Geschenke',
    emoji: '🎁',
    badgeLike: 'Gefällt',
    badgeNope: 'Nein',
    emptyTitle: 'Alles erledigt',
    emptyHint: 'Neue Ideen: Lass den LLM-Agenten die Datei füllen, dann die App neu laden.',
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
    undoNothing: 'Nichts zum Rückgängigmachen',
    undoToast: (n) => 'Rückgängig: ' + n,
    saveFailed: (m) => 'Fehler beim Speichern: ' + m,
    saveFailedQuota: 'Speichern fehlgeschlagen: Browser-Speicher ist voll',
    overlayTitle: 'App nicht erreichbar',
    pickerTitle: 'Aktive Person',
    pickerLabel: 'Personen',
    pickerAria: 'Personen',
    btnSuggestedTitle: 'Bereits vorgeschlagen',
    btnMatchesTitle: 'Gewünschte Ideen',
    btnLikeTitle: 'Gefallen (→)',
    btnNopeTitle: 'Ablehnen (←)',
    btnUndoTitle: 'Rückgängig (letzter Swipe)',
    btnSoundOnTitle: 'Hover-Töne stummschalten',
    btnSoundOffTitle: 'Hover-Töne einschalten',
    exportTitle: 'Listen exportieren',
    exportUnswiped: 'Noch offene Ideen',
    exportSwiped: 'Bereits geswipet',
    exportLiked: 'Gewünschte Ideen',
    exportDisliked: 'Abgelehnte Ideen',
    exportFormat: 'Format',
    exportFailed: 'Export fehlgeschlagen',
  },
};
