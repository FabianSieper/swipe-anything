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
 * reports inline — the dialog stays open for the next paste of a batch.
 *
 * The dialog also carries the "Ask ChatGPT" jump (D98/D101/D102): an anchor
 * in the action row copies a composed prompt and lets its native navigation
 * open chatgpt.com in a new tab — the create-group frame emits the
 * fresh-group prompt (D99); the append frame never stands down, it adapts
 * (D102): without an active group it emits the fresh-group ask, an exhausted
 * pool emits the drained prompt (the group's swiped + liked items plus the
 * orientation hint), otherwise the active group's context (key + its items).
 * The brief copy (D100) is gone from the dialog (reversed by D101): the
 * brief stays a pure topbar copy. The dialog closes on Escape, on a backdrop
 * click, and via the close button that sits at the card's top-right corner
 * (D101).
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
import type { ChatPromptVariant } from '../../data/chat-prompt';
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
        ></textarea>
        <p
          class="paste-result"
          [class.error]="result()?.kind === 'error'"
          role="status"
        >{{ resultText() }}</p>
        <div class="paste-actions">
          <!-- "Ask ChatGPT" jump (D98/D101/D102/D103): clipboard-first —
               the click copies the frame's prompt and lets the anchor's
               native navigation open chatgpt.com in a new tab (no
               preventDefault). The append jump never stands down — it
               adapts (D102): the variant above carries fresh-group /
               drained / group per the frame's state. It does NOT lock
               while an import runs — the jump never touches the import
               pipeline. After a successful copy the anchor flips into its
               sticky confirmation (D103): the tab switch steals the user's
               eye, and the 2400 ms toast is the only other cue. -->
          <a
            class="paste-ask"
            [class.confirmed]="jumpConfirmed()"
            href="https://chatgpt.com/"
            target="_blank"
            rel="noopener"
            [attr.data-chatgpt]="frame().chatVariant"
            [title]="jumpConfirmed() ? paste.askConfirmed : paste.askChatGptTitle"
            [attr.aria-label]="jumpConfirmed() ? paste.askConfirmed : paste.askChatGptTitle"
            (click)="onAskClick()"
          >
            @if (jumpConfirmed()) {
              <swipe-icon name="check" [size]="15" /> {{ paste.askConfirmed }}
            } @else {
              <swipe-icon name="chat" [size]="15" /> {{ paste.askChatGptButton }}
            }
          </a>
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
  /** True once a jump landed its prompt in the clipboard (D103) — the anchor
   *  holds its confirmation until the dialog closes; a failed copy keeps it
   *  false (the toast carries the honest degradation). */
  readonly jumpConfirmed = signal(false);

  /** The one English string table (D89). */
  readonly paste = PASTE;

  /**
   * The frame follows the trigger (D80c/D81): the topbar entry appends to
   * the active group, the picker's «new group» entry creates one. Heading,
   * explanation, the close-time focus target and the ChatGPT jump's shape
   * gather here, so the frame knowledge lives in one place — placeholder,
   * buttons, outcome and errors stay the shared strings.
   *
   * The jump's variant (D102): the create-group frame always emits the
   * fresh-group prompt (D99); the append frame never stands down — no
   * active group → the fresh-group ask (the user supplies the context by
   * hand), an exhausted pool → the drained prompt (the group's swiped +
   * liked items ride along, with the orientation hint), otherwise the
   * group's current context (D101). The annotation keeps the literals from
   * widening to string.
   */
  readonly frame = computed(() => {
    const create = this.ui.pasteFrame() === 'create-group';
    const chatVariant: ChatPromptVariant =
      create || !this.data.currentKey() ? 'new-group'
      : this.data.currentCards().length === 0 ? 'drained'
      : 'group';
    return {
      title: create ? this.paste.newGroupTitle : this.paste.title,
      hint: create ? this.paste.newGroupHint : this.paste.hint,
      // The trigger gets the focus back on close: the picker chip when the
      // entry opened the dialog, the topbar paste button otherwise.
      focusSelector: create ? '.topbar .picker-btn' : '.topbar [data-paste]',
      chatVariant,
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
        this.jumpConfirmed.set(false);
        queueMicrotask(() => this.inputRef?.nativeElement.focus());
      }
    });
  }

  onInput(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement | null)?.value ?? '');
  }

  /**
   * "Ask ChatGPT" jump (D98/D101/D102): copies the frame's prompt and lets
   * the anchor's native navigation open chatgpt.com. The jump never stands
   * down — the frame's variant adapts to the app's state (D102), so there
   * is no click block.
   */
  onAskClick(): void {
    // Native navigation opens the tab; the returned boolean (D103) decides
    // whether the anchor flips into its sticky confirmation — a failed copy
    // leaves the idle anchor, the toast carries the degradation.
    void this.data.jumpToChatGpt(this.frame().chatVariant).then((copied) => {
      this.jumpConfirmed.set(copied);
    });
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
      dialog.querySelectorAll<HTMLElement>('textarea, button:not([disabled]), a[href]'),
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
      this.result.set({
        kind: 'ok',
        imported: outcome.imported,
        skipped: outcome.skipped,
        swipedAdded: outcome.swipedAdded,
      });
      // A batch is several pastes: clear the textarea for the next payload.
      this.text.set('');
      // The dialog stays open for the next paste — the inline result
      // above is the feedback (REQUIREMENTS §6 item 4). The start card
      // fills inline and dismisses itself (R2b-3); this modal no longer
      // sits over the start screen.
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