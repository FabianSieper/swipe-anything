/**
 * Paste modal — the app's fill entry (contract 4, D56/D65; R7, D86).
 *
 * The user pastes the JSON payload an agent produced; the data layer
 * validates, merges it append-only and reveals it live (no reload, D61).
 * The outcome is reported inline (REQUIREMENTS §6 item 4). The payload is
 * family-free — one generic item model (D86) — and the strings are the
 * single English table (D89).
 *
 * The entry points (D65): the topbar paste button in the app view opens
 * the append frame; the picker menu's «new group» entry (D80c) opens the
 * same dialog in a create-group frame — its own title/hint, the payload
 * handling identical. The empty start card no longer opens this modal —
 * it fills inline with the same contract (REQUIREMENTS §2 item 5,
 * R2b-3); this modal is the in-app fill path once a group exists. A
 * successful import reveals the imported pool live (key switch, D61) and
 * closes the dialog at once (D106): the revealed cards are the feedback.
 * A no-op (nothing new) or an error keeps the dialog open with the inline
 * result.
 *
 * The dialog once carried the "Ask ChatGPT" jump (D98/D101/D102/D104);
 * D109 removed it — the app's agent-facing path is now copy-only: the
 * instructions (start card) and the brief (topbar) ride the clipboard, and
 * no tab ever opens on its own. The brief copy (D100) is gone from the
 * dialog (reversed by D101): the brief stays a pure topbar copy. The dialog
 * closes on Escape, on a backdrop click, and via the close button that sits
 * at the card's top-right corner (D101).
 *
 * Accessibility (repo convention like mode-select/zoom): a real dialog
 * (role/aria-modal, focus lands in the textarea, Tab cycles inside),
 * Escape and a backdrop click close, and the shell behind turns inert
 * (app.component). While an import is queued/running the dialog locks
 * its close: the queue
 * serialises imports anyway, but holding the dialog until the outcome
 * lands also means a second concurrent import cannot be started from the
 * UI — the concurrent-import wrinkle of REQUIREMENTS §6 item 4 stays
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
import { PASTE } from '../../i18n/strings';

/** The inline outcome: success counts, or a mapped error text. */
type PasteResult =
  | { kind: 'ok'; imported: number; skipped: number; swipedAdded: number }
  | { kind: 'error'; message: string }
  | null;

@Component({
  selector: 'swipe-paste-modal',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <div class="paste-modal" [class.open]="ui.pasteModalOpen()">
      <!-- The backdrop closes the dialog on click (D101), like the zoom
           overlay's — the card sits above it, so clicks on the card never
           reach here. close() keeps the import lock. -->
      <div class="paste-backdrop" (click)="close()"></div>
      <div
        class="paste-card"
        #dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-modal-title"
      >
        <!-- The visible exit (D101): top-right corner, first in DOM so a
             Shift+Tab from the textarea wraps straight to it. -->
        <button
          class="paste-close"
          type="button"
          [attr.aria-label]="paste.closeButton"
          [disabled]="pending()"
          (click)="close()"
        ><swipe-icon name="x" [size]="17" /></button>
        <h2 class="paste-title" id="paste-modal-title">{{ frame().title }}</h2>
        <p class="paste-hint">{{ frame().hint }}</p>
        <textarea
          #input
          class="paste-input"
          rows="8"
          spellcheck="false"
          [placeholder]="paste.placeholder"
          [value]="text()"
          (input)="onInput($event)"
          (paste)="onPaste($event)"
        ></textarea>
        <p
          class="paste-result"
          [class.error]="result()?.kind === 'error'"
          role="status"
        >{{ resultText() }}</p>
        <div class="paste-actions">
          <button
            class="paste-insert"
            type="button"
            [disabled]="pending() || !text().trim()"
            (click)="submit()"
          >{{ paste.insertButton }}</button>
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

  /** The one English string table (D89). */
  readonly paste = PASTE;

  /**
   * The frame follows the trigger (D80c/D81): the topbar entry appends to
   * the active group, the picker's «new group» entry creates one. Heading,
   * explanation and the close-time focus target gather here, so the frame
   * knowledge lives in one place — placeholder, buttons, outcome and errors
   * stay the shared strings.
   */
  readonly frame = computed(() => {
    const create = this.ui.pasteFrame() === 'create-group';
    return {
      title: create ? this.paste.newGroupTitle : this.paste.title,
      hint: create ? this.paste.newGroupHint : this.paste.hint,
      // The trigger gets the focus back on close: the picker chip when the
      // entry opened the dialog, the topbar paste button otherwise.
      focusSelector: create ? '.topbar .picker-btn' : '.topbar [data-paste]',
    };
  });

  readonly resultText = computed(() => {
    const r = this.result();
    if (!r) return '';
    return r.kind === 'ok'
      ? this.paste.resultOk(r.imported, r.skipped, r.swipedAdded)
      : r.message;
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
   * Auto-import on paste (D106): the fill flow is copy-from-agent → paste,
   * and the insert button should not sit between the two. Only a
   * text-carrying paste triggers anything: `getData('text')` returns '' for
   * non-text clipboards (e.g. an image), and seeding '' would clear typed
   * content through the [value] binding without any insertion to re-sync
   * it. The paste event fires BEFORE the textarea receives the new text —
   * seeding `text` from the clipboard right away (the (input) handler
   * re-syncs the same value after the default insertion) also keeps
   * synthetic paste events working without a default insertion. Submitting
   * in a macrotask lets that sync land first; the pending guard makes a
   * double-fire harmless. Validation is the import's own contract-4 check:
   * an invalid paste reports inline and keeps the dialog, exactly like the
   * button flow — the insert button stays for typed input and retries.
   * (The start card's inline fill uses the same pattern, mode-select.)
   */
  onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text');
    if (!text) return;
    this.text.set(text);
    setTimeout(() => void this.submit(), 0);
  }

  /**
   * Escape closes; Tab stays inside the dialog (focus trap). Handled at
   * document level (like the picker menu): after an import the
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
    this.ui.closePasteModal();
    // Hand focus back to the trigger — deferred one macrotask so Angular
    // has removed the shell's `inert` attribute first: an inert subtree
    // rejects focus() (the picker menu defers its focus moves the same
    // way). Which trigger that is lives in `frame().focusSelector`.
    setTimeout(() => {
      document.querySelector<HTMLElement>(this.frame().focusSelector)?.focus();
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
      if (outcome.imported > 0) {
        this.text.set('');
        // The reveal IS the feedback (D106): the import landed — close the
        // dialog at once, the freshly revealed cards are the confirmation
        // (REQUIREMENTS §6 item 4). The queueMicrotask runs after submit()'s
        // finally has released the pending lock — close() would otherwise
        // bounce off it; close()'s focus handback lands on the trigger that
        // opened the dialog.
        queueMicrotask(() => this.close());
        return;
      }
      // No-op (nothing new): no reveal to show — the dialog stays open and
      // reports the counts inline (REQUIREMENTS §6 item 4).
      this.result.set({
        kind: 'ok',
        imported: outcome.imported,
        skipped: outcome.skipped,
        swipedAdded: outcome.swipedAdded,
      });
      this.text.set('');
    } else {
      // Keep the pasted text — the user may want to fix the payload.
      this.result.set({ kind: 'error', message: this.paste.errors[outcome.error] });
    }
    // Keep the keyboard session inside the dialog: the insert button may
    // have disabled itself (empty text), which drops focus to <body> —
    // land it back in the textarea.
    queueMicrotask(() => this.inputRef?.nativeElement.focus());
  }
}