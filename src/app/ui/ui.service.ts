/**
 * UI service — cross-cutting presentation state that several components share
 * but that is not data: panel open/close, the hover preview, the picker menu
 * and the start-up mode-select screen.
 *
 * Data state lives in the DataService; this holds only the shell's own state.
 */

import { Injectable, signal, computed } from '@angular/core';

/**
 * The hover-preview target (a card name + where to show it).
 */
export interface PreviewTarget {
  name: string;
  x: number;
  y: number;
}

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

  /* ── hover preview (mtg only) ───────────────────────────────── */
  private readonly _preview = signal<PreviewTarget | null>(null);
  readonly preview = this._preview.asReadonly();

  showPreview(name: string, x: number, y: number): void {
    this._preview.set({ name, x, y });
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

  /* ── export menu (topbar list export) ───────────────────────── */
  private readonly _exportMenuOpen = signal(false);
  readonly exportMenuOpen = this._exportMenuOpen.asReadonly();

  setExportMenuOpen(open: boolean): void {
    this._exportMenuOpen.set(open);
  }

  /* ── paste modal (contract 3 fill entry, D65) ───────────────── */
  private readonly _pasteModalOpen = signal(false);
  readonly pasteModalOpen = this._pasteModalOpen.asReadonly();

  setPasteModalOpen(open: boolean): void {
    this._pasteModalOpen.set(open);
  }

  /* ── start-up mode-select screen ────────────────────────────── */
  private readonly _modeSelectDismissed = signal(false);
  readonly modeSelectDismissed = this._modeSelectDismissed.asReadonly();

  dismissModeSelect(): void {
    this._modeSelectDismissed.set(true);
  }
}