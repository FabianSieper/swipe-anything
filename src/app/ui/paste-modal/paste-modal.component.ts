/**
 * Paste modal — the app's fill entry (contract 3, D56/D65).
 *
 * The user pastes the JSON payload an agent produced; the data layer
 * validates, merges it append-only and reveals it live (no reload, D61).
 * The outcome is reported inline (REQUIREMENTS §6 item 9). The modal is
 * family-independent — the payload carries its own family — so its strings
 * follow the browser language, like the how-to card.
 *
 * Two entry points (D65): the topbar button (app view) and the start
 * card's paste button (D64) — the modal renders ABOVE the start screen
 * (styles.scss z-index) and is the pre-category fill path. A successful
 * import from there follows the design §4.3 transition: the data layer
 * reveals the imported pool (category/key switch, D61), the dialog closes
 * and the start screen dismisses — the user lands on the imported cards.
 *
 * Accessibility (repo convention like mode-select/zoom): a real dialog
 * (role/aria-modal, focus lands in the textarea, Tab cycles inside),
 * Escape closes, and the shell behind turns inert (app.component). While
 * an import is queued/running the dialog locks its close: the queue
 * serialises imports anyway, but holding the dialog until the outcome
 * lands also means a second concurrent import cannot be started from the
 * UI — the concurrent-import wrinkle of REQUIREMENTS §6 item 9 stays
 * theoretical. The inline outcome paragraph is a persistent live region
 * (always rendered, static role=status): screen readers announce text
 * changes reliably only when the region already lives in the a11y tree —
 * a hidden↔visible toggle or a role swap in the same frame goes unreported.
 */

import { Component, ElementRef, HostListener, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService, PasteImportOutcome } from '../../data/data.service';
import { UiService } from '../ui.service';
import { IconComponent } from '../icons/icon.component';
import { pasteForLang } from '../../i18n/strings';

/** The inline outcome: success counts, or a mapped error text. */
type PasteResult =
  | { kind: 'ok'; imported: number; skipped: number }
  | { kind: 'error'; message: string }
  | null;

@Component({
  selector: 'swipe-paste-modal',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <div class="paste-modal" [class.open]="ui.pasteModalOpen()">
      <div class="paste-backdrop"></div>
      <div
        class="paste-card"
        #dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-modal-title"
      >
        <h2 class="paste-title" id="paste-modal-title">{{ paste().title }}</h2>
        <p class="paste-hint">{{ paste().hint }}</p>
        <textarea
          #input
          class="paste-input"
          rows="8"
          spellcheck="false"
          [placeholder]="paste().placeholder"
          [value]="text()"
          (input)="onInput($event)"
        ></textarea>
        <p
          class="paste-result"
          [class.error]="result()?.kind === 'error'"
          role="status"
        >{{ resultText() }}</p>
        <div class="paste-actions">
          <button
            class="paste-close"
            type="button"
            [attr.aria-label]="paste().closeButton"
            [disabled]="pending()"
            (click)="close()"
          ><swipe-icon name="x" [size]="17" /></button>
          <button
            class="paste-insert"
            type="button"
            [disabled]="pending() || !text().trim()"
            (click)="submit()"
          >{{ paste().insertButton }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class PasteModalComponent {
  @ViewChild('dialog') dialogRef?: ElementRef<HTMLDivElement>;
  @ViewChild('input') inputRef?: ElementRef<HTMLTextAreaElement>;

  /** The pasted text (bound to the textarea; kept for the disabled state). */
  readonly text = signal('');
  /** True while an import is queued/running — locks input + close. */
  readonly pending = signal(false);
  readonly result = signal<PasteResult>(null);

  /** Family-independent surface → browser language (like the how-to card). */
  readonly paste = computed(() =>
    pasteForLang(typeof navigator === 'object' ? navigator.language : undefined),
  );

  readonly resultText = computed(() => {
    const r = this.result();
    if (!r) return '';
    return r.kind === 'ok' ? this.paste().resultOk(r.imported, r.skipped) : r.message;
  });

  constructor(public readonly data: DataService, public readonly ui: UiService) {
    // Opening starts a fresh session — no stale text or outcome from an
    // earlier paste — and lands keyboard focus in the textarea (the dialog
    // owns the keyboard while shown, like mode-select).
    effect(() => {
      if (this.ui.pasteModalOpen()) {
        this.text.set('');
        this.result.set(null);
        queueMicrotask(() => this.inputRef?.nativeElement.focus());
      }
    });
  }

  onInput(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement | null)?.value ?? '');
  }

  /**
   * Escape closes; Tab stays inside the dialog (focus trap). Handled at
   * document level (like the topbar's category menu): after an import the
   * insert button may have disabled itself, dropping focus outside the
   * card — the dialog must keep working regardless.
   */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.ui.pasteModalOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.key === 'Tab') this.trapTab(event);
  }

  /**
   * Fully explicit focus trap: every Tab is intercepted and moves the focus
   * along the focusable list (wrapping at both ends; focus stranded outside
   * the dialog is recaptured). Intercepting the whole cycle — instead of
   * only wrapping at the edges and letting the browser navigate the middle —
   * keeps the behaviour identical in every engine; relying on native tab
   * order next to an inert shell made WebKit drop the focus out of the
   * dialog (e2e paste.spec.ts).
   */
  private trapTab(event: KeyboardEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('textarea, button:not([disabled])'),
    );
    if (!focusables.length) return;
    event.preventDefault();
    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    if (event.shiftKey) {
      const target = idx <= 0 ? focusables[focusables.length - 1] : focusables[idx - 1];
      target.focus();
    } else {
      const target =
        idx === -1 || idx === focusables.length - 1 ? focusables[0] : focusables[idx + 1];
      target.focus();
    }
  }

  close(): void {
    // The import owns the dialog until it settles (see module header) —
    // closing mid-import would hide the outcome and allow a concurrent one.
    if (this.pending()) return;
    this.ui.setPasteModalOpen(false);
    // Hand focus back to the trigger — deferred one macrotask so Angular
    // has removed the shell's `inert` attribute first: an inert subtree
    // rejects focus() (the topbar menu defers its focus moves the same way).
    // The trigger is the topbar button in the app view — or the start
    // card's paste button while the start screen is still up (cancel/Escape
    // there); focusing the inert topbar button instead would drop focus.
    const selector = this.ui.modeSelectDismissed() ? '.topbar [data-paste]' : '.howto-paste';
    setTimeout(() => {
      document.querySelector<HTMLElement>(selector)?.focus();
    }, 0);
  }

  async submit(): Promise<void> {
    if (this.pending() || !this.text().trim()) return;
    this.pending.set(true);
    this.result.set(null);
    try {
      this.showOutcome(await this.data.importPaste(this.text()));
    } catch {
      // The data layer reports every failure as a code, never a rejection
      // (runPasteImport catches everything into storage-failed). This guard
      // keeps the dialog self-contained should that contract ever break:
      // the user still gets an inline outcome instead of a dead button.
      this.showOutcome({ ok: false, error: 'storage-failed' });
    } finally {
      this.pending.set(false);
    }
  }

  private showOutcome(outcome: PasteImportOutcome): void {
    if (outcome.ok) {
      this.result.set({ kind: 'ok', imported: outcome.imported, skipped: outcome.skipped });
      // A batch is several pastes: clear the textarea for the next payload.
      this.text.set('');
      // Design §4.3 transition: a successful import from the start card
      // lands live — the data layer already switched category/key onto the
      // imported pool (D61/§2.5.7), so close the dialog and dismiss the
      // start screen in one step. Only once the reactive first-visit flag
      // settled false: a no-op import (nothing new) keeps both — the pools
      // are still empty and the start card stays honest. The topbar flow
      // (start screen already dismissed) keeps the dialog open: the inline
      // result is the feedback and the textarea stays ready for the next
      // paste of the batch.
      if (!this.ui.modeSelectDismissed() && this.data.firstVisit() === false) {
        this.ui.setPasteModalOpen(false);
        this.ui.dismissModeSelect();
        // Focus lands on nothing: the dialog's own buttons are soon-hidden
        // elements that would eat the next Space/Enter through native
        // activation (the mode-select choose() pattern) — drop to <body>.
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
        return; // no textarea re-focus below — the dialog is gone
      }
    } else {
      // Keep the pasted text — the user may want to fix the payload.
      this.result.set({ kind: 'error', message: this.paste().errors[outcome.error] });
    }
    // Keep the keyboard session inside the dialog: the insert button may
    // have disabled itself (empty text), which drops focus to <body> —
    // land it back in the textarea.
    queueMicrotask(() => this.inputRef?.nativeElement.focus());
  }
}