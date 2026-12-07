/**
 * Data dialog — the app's delete surface (D16/D85, the browser-only
 * carry-over of the removed server's /__agent/key|category|progress|all).
 *
 * Four operations, each behind its own confirmation (D16): delete the
 * active key, empty the whole category, reset the active key's swipe
 * progress, wipe everything (the app returns to the first-visit how-to,
 * D85). The confirm step shows the pre-delete counts when the preview
 * read succeeded (the DataService's previewDelete — advisory: the delete's
 * own outcome carries the true numbers); the inline result reports what
 * actually went. Deletes are permanent — the hint says so before the
 * first click.
 *
 * The dialog is family-scoped: it operates inside the active category and
 * follows that category's language (the topbar's pattern — unlike the
 * paste modal, which can appear pre-category and follows the browser).
 *
 * Accessibility (repo convention like paste-modal/mode-select): a real
 * dialog (role/aria-modal, focus lands on the first enabled action — the
 * confirm step lands on Cancel, never on the destructive Delete), Tab
 * cycles inside (the explicit trap — WebKit drops focus out of a dialog
 * that relies on native tab order next to an inert shell), Escape closes,
 * and the shell behind turns inert (app.component). While a delete is
 * queued/running the dialog locks its close — the same lock the paste
 * modal runs for imports: the queue serialises anyway, but holding the
 * dialog until the outcome lands also keeps a second delete from being
 * started. The inline result paragraph is a persistent live region
 * (always rendered, static role=status): screen readers announce text
 * changes reliably only when the region already lives in the a11y tree.
 *
 * A wipe-all success closes the dialog WITHOUT the focus handback — the
 * start screen took over (the data layer reopened mode-select) and its
 * own focus effect owns the keyboard from there.
 */

import { Component, ElementRef, HostListener, ViewChild, computed, effect, signal } from '@angular/core';
import { DataService, DeleteOperationOutcome } from '../../data/data.service';
import { itemsRemoved, type DeleteOp, type DeleteOutcome } from '../../data/delete';
import { UiService } from '../ui.service';
import { IconComponent } from '../icons/icon.component';
import { deleteForLang } from '../../i18n/strings';

/** The inline outcome: a localized text, or an error text. */
type DeleteResult = { kind: 'ok' | 'error'; text: string } | null;

@Component({
  selector: 'swipe-data-modal',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="data-modal" [class.open]="ui.dataModalOpen()">
      <div class="data-backdrop"></div>
      <div
        class="data-card"
        #dialog
        role="dialog"
        aria-modal="true"
        aria-labelledby="data-modal-title"
      >
        <h2 class="data-title" id="data-modal-title">{{ heading() }}</h2>

        @if (confirmOp(); as op) {
          <p class="data-desc">{{ actionDescription(op) }}</p>
          @if (confirmLine(); as line) {
            <p class="data-counts">{{ line }}</p>
          }
          <div class="data-confirm-actions">
            <button
              class="data-cancel"
              type="button"
              [disabled]="pending()"
              (click)="cancelConfirm()"
            >{{ del().cancelButton }}</button>
            <button
              class="data-confirm"
              type="button"
              data-confirm
              [disabled]="pending()"
              (click)="executeConfirm()"
            >{{ del().confirmButton }}</button>
          </div>
        } @else {
          <p class="data-hint">{{ del().hint }}</p>
          <div class="data-actions">
            @for (op of ops; track op) {
              <button
                class="data-action"
                [class.data-danger]="op === 'all'"
                type="button"
                [attr.data-action]="op"
                [disabled]="actionDisabled(op)"
                (click)="pickAction(op)"
              >
                <span class="data-action-label">{{ del().actions[op].label }}</span>
                <span class="data-action-desc">{{ actionDescription(op) }}</span>
              </button>
            }
          </div>
        }

        <!-- Persistent live region (the paste modal's discipline): always
             rendered, static role=status — a hidden↔visible toggle or a
             view swap would leave the text change unreported. -->
        <p
          class="data-result"
          [class.error]="result()?.kind === 'error'"
          role="status"
        >{{ resultText() }}</p>

        <div class="data-footer">
          <button
            class="data-close"
            type="button"
            [attr.aria-label]="del().closeButton"
            [disabled]="pending()"
            (click)="close()"
          ><swipe-icon name="x" [size]="17" /></button>
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class DataModalComponent {
  @ViewChild('dialog') dialogRef?: ElementRef<HTMLDivElement>;

  /** The four operations, in the order the dialog lists them. */
  readonly ops: DeleteOp[] = ['key', 'category', 'progress', 'all'];

  /** The operation awaiting confirmation (null = the actions view). */
  readonly confirmOp = signal<DeleteOp | null>(null);
  /** The preview counts for the confirm line (null = no preview yet). */
  readonly counts = signal<DeleteOutcome | null>(null);
  /** True while a delete is queued/running — locks input + close. */
  readonly pending = signal(false);
  readonly result = signal<DeleteResult>(null);

  /** Category-scoped surface → the active category's language. */
  readonly del = computed(() => deleteForLang(this.data.strings().lang));

  readonly heading = computed(() => {
    const op = this.confirmOp();
    return op ? this.del().actions[op].label : this.del().title;
  });

  readonly confirmLine = computed(() => {
    const op = this.confirmOp();
    const c = this.counts();
    if (!op || !c) return null;
    return this.del().confirmLine(op, c.keysRemoved, itemsRemoved(c), c.restored);
  });

  readonly resultText = computed(() => this.result()?.text ?? '');

  constructor(public readonly data: DataService, public readonly ui: UiService) {
    // Opening starts a fresh session — no stale confirm/counts/result
    // from an earlier visit.
    effect(() => {
      if (this.ui.dataModalOpen()) {
        this.confirmOp.set(null);
        this.counts.set(null);
        this.result.set(null);
      }
    });

    // Focus discipline (the dialog owns the keyboard, like the paste
    // modal): while open, focus follows the view — opening and returning
    // to the actions list lands on the first enabled action; the confirm
    // step lands on CANCEL, never on the destructive Delete (an Enter on
    // the default focus must not delete anything). Deferred a macrotask:
    // Angular has to render the target view first.
    effect(() => {
      if (!this.ui.dataModalOpen()) return;
      const op = this.confirmOp();
      setTimeout(() => {
        if (!this.ui.dataModalOpen()) return; // closed meanwhile
        const card = this.dialogRef?.nativeElement;
        const target = op
          ? card?.querySelector<HTMLElement>('.data-cancel')
          : card?.querySelector<HTMLElement>('.data-action:not([disabled])');
        target?.focus();
      }, 0);
    });
  }

  /** key/progress need an active key — the service refuses them too. */
  actionDisabled(op: DeleteOp): boolean {
    return (op === 'key' || op === 'progress') && !this.data.currentKey();
  }

  /**
   * An action's description — the category wipe carries the MTG family
   * note while the MTG family is active (its two categories share one
   * data family; the base text alone would under-say it).
   */
  actionDescription(op: DeleteOp): string {
    const base = this.del().actions[op].description;
    if (op === 'category' && this.data.family() === 'mtg') {
      return base + ' ' + this.del().categoryWipeMtgNote;
    }
    return base;
  }

  /**
   * An action click opens its confirm step; the preview counts arrive
   * async (advisory — they never block the confirm, and a fast second
   * click must not let a stale preview land on the new op).
   */
  async pickAction(op: DeleteOp): Promise<void> {
    if (this.pending()) return;
    this.confirmOp.set(op);
    this.counts.set(null);
    this.result.set(null);
    const preview = await this.data.previewDelete(op);
    if (this.confirmOp() === op) this.counts.set(preview);
  }

  cancelConfirm(): void {
    this.confirmOp.set(null);
    this.counts.set(null);
  }

  /** Runs the confirmed operation and reports its outcome inline. */
  async executeConfirm(): Promise<void> {
    const op = this.confirmOp();
    if (!op || this.pending()) return;
    this.pending.set(true);
    this.result.set(null);
    try {
      const outcome = await this.runOp(op);
      if (outcome.ok) {
        if (!this.ui.modeSelectDismissed()) {
          // Home took over — the wipe-all (or a delete that emptied the
          // active family) reopened the start screen, which owns the
          // session now. Close WITHOUT the focus handback: the topbar
          // trigger sits in the now-inert shell, and mode-select focuses
          // itself. The screen change is the feedback.
          this.ui.closeDataModal();
        } else {
          this.result.set({ kind: 'ok', text: this.formatResult(op, outcome.outcome) });
          this.confirmOp.set(null);
          this.counts.set(null);
        }
      } else {
        // Nothing was deleted — stay on the confirm step so the user can
        // retry (e.g. after a busy fly-off settles) or cancel.
        this.result.set({ kind: 'error', text: this.del().errors[outcome.error] });
      }
    } catch {
      // The data layer reports every failure as a code, never a rejection
      // (the paste modal keeps the same guard for that contract).
      this.result.set({ kind: 'error', text: this.del().errors['storage-failed'] });
    } finally {
      this.pending.set(false);
    }
  }

  private runOp(op: DeleteOp): Promise<DeleteOperationOutcome> {
    if (op === 'key') return this.data.deleteCurrentKey();
    if (op === 'category') return this.data.deleteCurrentCategory();
    if (op === 'progress') return this.data.resetCurrentProgress();
    return this.data.wipeAll();
  }

  /** The result line: counts for what ran, or the no-op text. */
  private formatResult(op: DeleteOp, o: DeleteOutcome): string {
    if (op === 'progress') {
      return o.restored > 0 ? this.del().resultProgress(o.restored) : this.del().noOp;
    }
    const items = itemsRemoved(o);
    return o.keysRemoved > 0 || items > 0
      ? this.del().resultKeys(o.keysRemoved, items)
      : this.del().noOp;
  }

  /**
   * Escape closes; Tab stays inside the dialog (focus trap). Handled at
   * document level (the paste modal's pattern): after a delete the confirm
   * buttons may have swapped for the actions view — the dialog must keep
   * working regardless of where focus landed.
   */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.ui.dataModalOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    if (event.key === 'Tab') this.trapTab(event);
  }

  /**
   * Fully explicit focus trap — the paste modal's lesson: intercepting the
   * whole cycle keeps the behaviour identical in every engine; relying on
   * native tab order next to an inert shell made WebKit drop the focus out
   * of the dialog.
   */
  private trapTab(event: KeyboardEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const focusables = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled])'));
    if (!focusables.length) {
      // Nothing focusable (every button disabled mid-delete) — keep Tab
      // pinned here instead of letting it wander into the inert shell.
      event.preventDefault();
      return;
    }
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
    // The delete owns the dialog until it settles (see module header) —
    // closing mid-delete would hide the outcome and allow a concurrent one.
    if (this.pending()) return;
    this.ui.closeDataModal();
    // Hand focus back to the trigger — deferred one macrotask so Angular
    // has removed the shell's `inert` attribute first: an inert subtree
    // rejects focus() (the paste modal defers the same way).
    setTimeout(() => {
      document.querySelector<HTMLElement>('.topbar [data-data]')?.focus();
    }, 0);
  }
}