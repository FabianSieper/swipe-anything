/**
 * Per-mode UI strings (i18n).
 *
 * The two modes share the same design language (pastell, architectural); they
 * are told apart by emoji + name, never by a separate colour scheme. MTG uses
 * English UI strings, Geschenke uses German. These strings are shared by the
 * data layer (error/save toasts) and the UI layer.
 */

export type Mode = 'mtg' | 'geschenke';

/**
 * The shape of the per-mode string table. Function entries produce dynamic
 * messages (counts, names, error texts); `emptySummary` is null when the mode
 * shows no end-of-pool summary.
 */
export interface ModeStrings {
  lang: string;
  title: string;
  emoji: string;
  logoText: string;
  badgeLike: string;
  badgeNope: string;
  hint: string;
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
  modeSwitchLabel: string;
  modeSelectSub: string;
  modeSelectMtgSub: string;
  modeSelectGeschenkeSub: string;
  copyToast: (n: number) => string;
  noLikedToast: string;
  noSuggestedToast: string;
  copyFailed: string;
  copiedOne: (n: string) => string;
  undoNothing: string;
  undoToast: (n: string) => string;
  saveFailed: (m: string) => string;
  overlayTitle: string;
  pickerTitle: string;
  pickerLabel: string;
  pickerAria: string;
  btnSuggestedTitle: string;
  btnMatchesTitle: string;
  btnLikeTitle: string;
  btnNopeTitle: string;
  btnUndoTitle: string;
  tabs: boolean;
}

/**
 * The string tables, keyed by mode.
 */
export const STRINGS: Record<Mode, ModeStrings> = {
  mtg: {
    lang: 'en',
    title: 'MTG',
    emoji: '🃏',
    logoText: 'MTG',
    badgeLike: 'LIKE',
    badgeNope: 'NOPE',
    hint: '← reject · → like · Space: Zoom',
    emptyTitle: 'All done',
    emptyHint: 'To load more suggestions, let an LLM agent fill the file, then reload the app.',
    emptySummary: null,
    progressUnit: 'cards',
    panelLikedTitle: '💘 Liked cards',
    panelSuggestedTitle: '🚫 Already suggested',
    panelEmptyLiked: 'No liked cards yet.<br>Swipe right or tap ♥.',
    panelEmptySuggested: 'No suggested cards yet.',
    copyButton: 'Copy list',
    closeButton: 'Close',
    noArtData: '(no data)',
    modeSwitchLabel: 'Mode',
    modeSelectSub: 'What shall we continue with?',
    modeSelectMtgSub: 'Cards & Commanders',
    modeSelectGeschenkeSub: 'Gift ideas',
    copyToast: (n) => 'Copied: ' + n + ' cards',
    noLikedToast: 'No liked cards',
    noSuggestedToast: 'No suggested cards',
    copyFailed: 'Copy failed — please copy manually',
    copiedOne: (n) => 'Copied: ' + n,
    undoNothing: 'Nothing to undo',
    undoToast: (n) => 'Undo: ' + n,
    saveFailed: (m) => 'Save failed: ' + m,
    overlayTitle: 'App unreachable',
    pickerTitle: 'Active deck',
    pickerLabel: 'Decks',
    pickerAria: 'Decks',
    btnSuggestedTitle: 'Already-suggested cards',
    btnMatchesTitle: 'Liked cards',
    btnLikeTitle: 'Like (→)',
    btnNopeTitle: 'Reject (←)',
    btnUndoTitle: 'Undo (last swipe)',
    tabs: true,
  },

  geschenke: {
    lang: 'de',
    title: 'Geschenke',
    emoji: '🎁',
    logoText: 'Geschenke',
    badgeLike: 'Gefällt',
    badgeNope: 'Nein',
    hint: '← ablehnen · → gefallen · Leertaste: Zoom',
    emptyTitle: 'Alles erledigt',
    emptyHint: 'Neue Ideen: Lass den LLM-Agenten die Datei füllen, dann die App neu laden.',
    emptySummary: (liked, rejected) => '💘 ' + liked + ' gefällt · 🚫 ' + rejected + ' abgelehnt',
    progressUnit: 'Ideen',
    panelLikedTitle: '💘 Gewünscht',
    panelSuggestedTitle: '🚫 Bereits vorgeschlagen',
    panelEmptyLiked: 'Noch keine Wunsch-Ideen.<br>Swipe nach rechts oder tippe auf ♥.',
    panelEmptySuggested: 'Noch keine Vorschläge.',
    copyButton: 'Liste kopieren',
    closeButton: 'Schließen',
    noArtData: '(keine Daten)',
    modeSwitchLabel: 'Modus',
    modeSelectSub: 'Womit sollen wir weitermachen?',
    modeSelectMtgSub: 'Karten & Commanders',
    modeSelectGeschenkeSub: 'Geschenk-Ideen',
    copyToast: (n) => 'Kopiert: ' + n + ' Ideen',
    noLikedToast: 'Keine Wunsch-Ideen',
    noSuggestedToast: 'Keine Vorschläge',
    copyFailed: 'Kopieren fehlgeschlagen — bitte manuell kopieren',
    copiedOne: (n) => 'Kopiert: ' + n,
    undoNothing: 'Nichts zum Rückgängigmachen',
    undoToast: (n) => 'Rückgängig: ' + n,
    saveFailed: (m) => 'Fehler beim Speichern: ' + m,
    overlayTitle: 'App nicht erreichbar',
    pickerTitle: 'Aktive Person',
    pickerLabel: 'Personen',
    pickerAria: 'Personen',
    btnSuggestedTitle: 'Bereits vorgeschlagen',
    btnMatchesTitle: 'Gewünschte Ideen',
    btnLikeTitle: 'Gefallen (→)',
    btnNopeTitle: 'Ablehnen (←)',
    btnUndoTitle: 'Rückgängig (letzter Swipe)',
    tabs: false,
  },
};
