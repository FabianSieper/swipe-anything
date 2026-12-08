/**
 * UI service — cross-cutting presentation state that several components share
 * but that is not data: panel open/close, the hover preview, the picker menu
 * and the start-up mode-select screen.
 *
 * Data state lives in the DataService; this holds only the shell's own state.
 */

import { Injectable, signal, computed } from '@angular/core';

/**
 * The hover-preview target (the item's own image URL + where to show it —
 * R7 Phase A, D88: no more name-based Scryfall resolution).
 */
export interface PreviewTarget {
  image: string;
  x: number;
  y: number;
}

/**
 * The paste dialog's frame (D80c/D81): `append` adds to the active group
 * (the topbar entry), `create-group` starts a new one (the picker's
 * «new group» entry). The payload handling is identical — the frame only
 * frames the intent (title/hint) and picks the close-time focus target.
 */
export type PasteFrame = 'append' | 'create-group';

@Injectable({ providedIn: 'root' })
export class UiService {
  /* ── panels ─────────────────────────────────────────────────── */
  private readonly _likedPanelOpen = signal(false);
  private readonly _suggestedPanelOpen = signal(false);

  readonly likedPanelOpen = this._likedPanelOpen.asReadonly();
  readonly suggestedPanelOpen = this._suggestedPanelOpen.asReadonly();
  readonly anyPanelOpen = computed(() => this._likedPanelOpen() || this._suggestedPanelOpen());

  toggleLikedPanel(): void {
    this._likedPanelOpen.update((v) => !v);
  }

  toggleSuggestedPanel(): void {
    this._suggestedPanelOpen.update((v) => !v);
  }

  closePanels(): void {
    this._likedPanelOpen.set(false);
    this._suggestedPanelOpen.set(false);
  }

  /* ── hover preview (item image when set — D88) ──────────────── */
  private readonly _preview = signal<PreviewTarget | null>(null);
  readonly preview = this._preview.asReadonly();

  showPreview(image: string, x: number, y: number): void {
    this._preview.set({ image, x, y });
  }

  hidePreview(): void {
    this._preview.set(null);
  }

  /* ── picker menu ────────────────────────────────────────────── */
  private readonly _pickerMenuOpen = signal(false);
  readonly pickerMenuOpen = this._pickerMenuOpen.asReadonly();

  setPickerMenuOpen(open: boolean): void {
    this._pickerMenuOpen.set(open);
  }

  /* ── category menu (in-app category switch) ─────────────────── */
  private readonly _categoryMenuOpen = signal(false);
  readonly categoryMenuOpen = this._categoryMenuOpen.asReadonly();

  setCategoryMenuOpen(open: boolean): void {
    this._categoryMenuOpen.set(open);
  }

  /* ── paste modal (contract 3 fill entry, D65) ───────────────── */
  private readonly _pasteModalOpen = signal(false);
  readonly pasteModalOpen = this._pasteModalOpen.asReadonly();

  /**
   * Which frame the open dialog uses (D80c/D81): the topbar entry appends
   * to the active group, the picker's «new group» entry creates one. A
   * property of the trigger, not of the dialog — every open sets it
   * explicitly, so a stale frame can never leak into the next session.
   */
  private readonly _pasteFrame = signal<PasteFrame>('append');
  readonly pasteFrame = this._pasteFrame.asReadonly();

  /** Opens the dialog in the given frame. */
  openPasteModal(frame: PasteFrame): void {
    this._pasteFrame.set(frame);
    this._pasteModalOpen.set(true);
  }

  closePasteModal(): void {
    this._pasteModalOpen.set(false);
  }

  /* ── data dialog (delete operations, D16/D85) ────────────────── */
  private readonly _dataModalOpen = signal(false);
  readonly dataModalOpen = this._dataModalOpen.asReadonly();

  /** Opens the data dialog (the topbar «Daten» entry). */
  openDataModal(): void {
    this._dataModalOpen.set(true);
  }

  closeDataModal(): void {
    this._dataModalOpen.set(false);
  }

  /* ── start-up mode-select screen ────────────────────────────── */
  private readonly _modeSelectDismissed = signal(false);
  readonly modeSelectDismissed = this._modeSelectDismissed.asReadonly();

  dismissModeSelect(): void {
    this._modeSelectDismissed.set(true);
  }

  /**
   * Brings the start screen back (D85): a wipe-all — or a delete that
   * left the active family empty — returns the app to its home. The fresh
   * first-visit flag decides what the screen shows (how-to vs tiles).
   */
  reopenModeSelect(): void {
    this._modeSelectDismissed.set(false);
  }
}