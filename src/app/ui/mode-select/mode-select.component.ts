/**
 * Mode-select — the full-screen start screen.
 *
 * R7 (D86/D89): the category grid is gone — a fresh browser lands here with
 * the how-to card (the fill flow inline: copy the agent guide, paste the
 * JSON). Once ANY item pool carries data (firstVisit false — the remembered
 * group loads, N2) the screen dismisses itself at boot; a pool drained by
 * swiping everything away keeps the app on its last stand (D95), while a
 * wipe-all reopens the screen (D85).
 *
 * Accessibility: a real dialog while shown (role/aria-modal, initial focus)
 * that leaves the accessibility tree once dismissed.
 */

import { AfterViewInit, Component, ElementRef, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService, PasteImportOutcome } from '../../data/data.service';
import { UiService } from '../ui.service';
import { HOWTO, PASTE } from '../../i18n/strings';
import { AGENT_INSTRUCTIONS } from '../../data/agent-instructions';

/** The inline start-card outcome (mirrors the paste modal's inline result). */
type InlineResult =
  | { kind: 'ok'; imported: number; skipped: number; swipedAdded: number }
  | { kind: 'error'; message: string }
  | null;

@Component({
  selector: 'swipe-mode-select',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="mode-select"
      #dialog
      [class.dismissed]="ui.modeSelectDismissed()"
      [attr.aria-hidden]="ui.modeSelectDismissed() ? 'true' : null"
      [attr.tabindex]="-1"
      role="dialog"
      aria-modal="true"
      aria-label="swipe-anything"
    >
      <div class="mode-select-inner">
        <div class="mode-select-logo">
          <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
        </div>

        @if (data.firstVisit() === true) {
          <!-- First visit (REQUIREMENTS §2): no pool carries an item
               anymore (D95) — the start card carries the whole fill flow
               inline (R2b-3): copy the agent guide, then paste the JSON
               the agent returns. A successful import lands live, flips the
               first-visit flag and dismisses this screen, so the card
               never survives a successful paste (design §4.3). -->
          <div class="howto-card">
            <h2>{{ howto.title }}</h2>
            <!-- The fill flow as three numbered steps (D92): the
                 app→agent→app hop IS the mental model, so it reads as
                 steps instead of one run-on sentence. The copy button
                 sits below the steps, centred above the JSON field
                 (D93) — inside step 1 it cramped the step's spacing. -->
            <ol class="howto-steps">
              <li>{{ howto.step1 }}</li>
              <li>{{ howto.step2 }}</li>
              <li>{{ howto.step3 }}</li>
            </ol>
            <div class="howto-cta-row">
              <button
                class="howto-copy-instructions"
                type="button"
                (click)="copyInstructions()"
              >{{ howto.copyInstructionsButton }}</button>
              <!-- "Ask ChatGPT" ghost twin (D98/D99): the fast path for the
                   named-first assistant. Clipboard-first — the click copies
                   the new-group prompt and lets the anchor's native
                   navigation open chatgpt.com in a new tab (no preventDefault;
                   the clipboard write starts synchronously in the click). No
                   ?q=: the guide busts the URL ceiling (§2). -->
              <a
                class="howto-ask-chatgpt"
                href="https://chatgpt.com/"
                target="_blank"
                rel="noopener"
                data-chatgpt="start"
                [title]="howto.askChatGptTitle"
                [attr.aria-label]="howto.askChatGptTitle"
                (click)="askChatGpt()"
              >{{ howto.askChatGptButton }}</a>
            </div>
            <textarea
              class="howto-json-input"
              rows="6"
              spellcheck="false"
              [placeholder]="paste.placeholder"
              [value]="inlineText()"
              (input)="onInlineInput($event)"
              (paste)="onInlinePaste($event)"
            ></textarea>
            <p
              class="howto-result"
              [class.error]="inlineResult()?.kind === 'error'"
              role="status"
            >{{ inlineResultText() }}</p>
            <!-- Paste-only UX (user ask): the explicit Add button is NOT
                 shown while the field is empty — the paste triggers the
                 import on its own. It appears once the field carries
                 content (typed input, or a rejected paste keeps its retry
                 path). -->
            @if (inlineText().trim()) {
              <button
                class="howto-insert"
                type="button"
                [disabled]="pending()"
                (click)="submitInline()"
              >{{ paste.insertButton }}</button>
            }
          </div>
        }
        <!-- While the one-shot first-visit check is in flight: logo only —
             the how-to card must not flash before it settles. A non-first
             visit dismisses the screen automatically (N2). -->
      </div>
    </div>
  `,
  styles: [],
})
export class ModeSelectComponent implements AfterViewInit {
  @ViewChild('dialog') dialogRef?: ElementRef<HTMLDivElement>;

  /** The how-to card strings (D89: English only). */
  readonly howto = HOWTO;
  /** The inline JSON field reuses the paste-modal's strings (same shape). */
  readonly paste = PASTE;

  /** The pasted JSON on the start card (inline fill, no modal). */
  readonly inlineText = signal('');
  /** True while an import is queued/running — locks the insert button. */
  readonly pending = signal(false);
  readonly inlineResult = signal<InlineResult>(null);

  readonly inlineResultText = computed(() => {
    const r = this.inlineResult();
    if (!r) return '';
    return r.kind === 'ok'
      ? this.paste.resultOk(r.imported, r.skipped, r.swipedAdded)
      : r.message;
  });

  constructor(public readonly data: DataService, public readonly ui: UiService) {
    // Non-first visit (N2): data exists — the start screen dismisses
    // itself at boot and the app loads the remembered group directly.
    // (A wipe-all sets the flag back to true BEFORE reopening the screen,
    // so the how-to card survives; a successful import flips it and
    // dismisses — the card never survives a fill.)
    effect(() => {
      if (this.data.firstVisit() === false) {
        this.ui.dismissModeSelect();
      }
    });

    // Reopening the screen (a delete landed the app back home, D85) must
    // land keyboard/AT focus on the dialog again — ngAfterViewInit only
    // runs once. Deferred a macrotask like the paste modal's focus
    // handback: Angular has to drop the `dismissed` class (visibility)
    // first, or a hidden element rejects focus(). At boot the effect's
    // first run and ngAfterViewInit focus the same element — harmless.
    effect(() => {
      if (!this.ui.modeSelectDismissed()) {
        setTimeout(() => this.dialogRef?.nativeElement.focus(), 0);
      }
    });
  }

  ngAfterViewInit(): void {
    // Land keyboard/AT focus on the dialog itself.
    this.dialogRef?.nativeElement.focus();
  }

  /**
   * Copies the agent guide (the /agent.md content) to the clipboard — the
   * D69 discovery channel made one click: hand it to an agent, describe
   * roughly what to fill, paste the JSON it returns into the field below.
   */
  async copyInstructions(): Promise<void> {
    const ok = await this.data.copyText(AGENT_INSTRUCTIONS);
    this.data.showToast(ok ? this.howto.instructionsCopied : this.howto.copyFailed);
  }

  /**
   * "Ask ChatGPT" jump (D98/D99): copies the new-group prompt and lets the
   * anchor's native navigation open chatgpt.com. Fire-and-forget — no
   * preventDefault, so the tab opens and the clipboard write starts
   * synchronously in the click (fresh transient activation).
   */
  askChatGpt(): void {
    void this.data.jumpToChatGpt('new-group');
  }

  onInlineInput(event: Event): void {
    this.inlineText.set((event.target as HTMLTextAreaElement | null)?.value ?? '');
  }

  /**
   * Auto-import on paste: the how-to flow is copy-from-agent → paste, and
   * the insert button should not sit between the two. Only a text-carrying
   * paste triggers anything: `getData('text')` returns '' for non-text
   * clipboards (e.g. an image), and seeding '' would clear typed content
   * through the [value] binding without any insertion to re-sync it. The
   * paste event fires BEFORE the textarea receives the new text — seeding
   * `inlineText` from the clipboard right away (the (input) handler
   * re-syncs the same value after the default insertion) also keeps
   * synthetic paste events working without a default insertion. Submitting
   * in a macrotask lets that sync land first; the pending guard makes a
   * double-fire harmless. Validation is the import's own contract-4 check:
   * an invalid paste reports inline and keeps the card, exactly like the
   * button flow — the insert button stays for typed input and retries.
   */
  onInlinePaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text');
    if (!text) return;
    this.inlineText.set(text);
    setTimeout(() => void this.submitInline(), 0);
  }

  /**
   * Imports the pasted JSON inline (the paste modal's submit, minus the
   * dialog). A success lands live and dismisses this screen (design §4.3);
   * a no-op or an error keeps the card and reports inline.
   */
  async submitInline(): Promise<void> {
    if (this.pending() || !this.inlineText().trim()) return;
    this.pending.set(true);
    this.inlineResult.set(null);
    try {
      this.showInlineOutcome(await this.data.importPaste(this.inlineText()));
    } catch {
      // The data layer reports every failure as a code, never a rejection
      // (paste-modal keeps the same guard for that contract).
      this.showInlineOutcome({ ok: false, error: 'storage-failed' });
    } finally {
      this.pending.set(false);
    }
  }

  private showInlineOutcome(outcome: PasteImportOutcome): void {
    if (outcome.ok) {
      this.inlineText.set('');
      // A successful import lands live (design §4.3): the data layer has
      // already switched onto the imported key, and the first-visit effect
      // dismisses the start screen — the user lands on the imported items.
      // A no-op import (nothing new) keeps firstVisit true and the card
      // stays; report the counts inline.
      if (this.data.firstVisit() === false) {
        this.ui.dismissModeSelect();
        // Focus lands on nothing: drop it to <body> so a soon-hidden element
        // does not eat the next Space/Enter (the paste-modal pattern).
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
        return;
      }
      this.inlineResult.set({
        kind: 'ok',
        imported: outcome.imported,
        skipped: outcome.skipped,
        swipedAdded: outcome.swipedAdded,
      });
    } else {
      // Keep the pasted text — the user may want to fix the payload.
      this.inlineResult.set({ kind: 'error', message: this.paste.errors[outcome.error] });
    }
  }
}
