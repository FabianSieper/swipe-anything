/**
 * Mode-select — the full-screen start screen.
 *
 * Shown on boot over the (already loading) 3D world. The user picks a swipe
 * category from the registry (numbered entries: 🃏 MTG Cards, 👑 MTG
 * Commanders, 🎁 Gifts); picking one switches the category and dismisses the
 * screen. No tile starts pre-selected or ringed — the accent rim belongs to
 * hover only. Because the list is rendered from `DataService.categories()`,
 * new categories appear here automatically.
 *
 * Accessibility: a real dialog while shown (role/aria-modal, initial focus)
 * that leaves the accessibility tree once dismissed. The start card carries
 * the fill flow inline (R2b-3): copy the agent guide, paste the JSON — so
 * the paste modal (the in-app top-bar entry) no longer opens over this
 * screen — the start card fills inline instead.
 */

import { AfterViewInit, Component, ElementRef, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService, PasteImportOutcome } from '../../data/data.service';
import { UiService } from '../ui.service';
import { howToForLang, pasteForLang } from '../../i18n/strings';
import { AGENT_INSTRUCTIONS } from '../../data/agent-instructions';
import type { CategoryId, SwipeCategory } from '../../data/categories';

/** The inline start-card outcome (mirrors the paste modal's inline result). */
type InlineResult =
  | { kind: 'ok'; imported: number; skipped: number }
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
          <!-- First visit (REQUIREMENTS §2): no group exists yet — the
               start card replaces the tiles. It carries the whole fill
               flow inline (R2b-3): copy the agent guide, then paste the
               JSON the agent returns. A successful import lands live,
               flips the first-visit flag and dismisses this screen, so
               the card never survives a successful paste (design §4.3). -->
          <div class="howto-card">
            <h2>{{ howto().title }}</h2>
            <p>{{ howto().hint }}</p>
            <button
              class="howto-copy-instructions"
              type="button"
              (click)="copyInstructions()"
            >{{ howto().copyInstructionsButton }}</button>
            <textarea
              class="howto-json-input"
              rows="6"
              spellcheck="false"
              [placeholder]="paste().placeholder"
              [value]="inlineText()"
              (input)="onInlineInput($event)"
            ></textarea>
            <p
              class="howto-result"
              [class.error]="inlineResult()?.kind === 'error'"
              role="status"
            >{{ inlineResultText() }}</p>
            <button
              class="howto-insert"
              type="button"
              [disabled]="pending() || !inlineText().trim()"
              (click)="submitInline()"
            >{{ paste().insertButton }}</button>
          </div>
        } @else if (data.firstVisit() === false) {
          <p class="mode-select-sub">{{ strings().modeSelectSub }}</p>

          <div class="mode-select-options">
            @for (cat of data.categories(); track cat.id) {
              <button
                class="mode-option"
                type="button"
                [attr.data-category]="cat.id"
                (click)="choose(cat.id)"
              >
                <span class="mode-option-num">0{{ $index + 1 }}</span>
                <span class="mode-option-emoji">{{ cat.emoji }}</span>
                <span class="mode-option-name">{{ catName(cat) }}</span>
              </button>
            }
          </div>
        }
        <!-- While the one-shot first-visit check is in flight: logo only —
             neither tiles nor the how-to card may flash before it settles. -->
      </div>
    </div>
  `,
  styles: [],
})
export class ModeSelectComponent implements AfterViewInit {
  @ViewChild('dialog') dialogRef?: ElementRef<HTMLDivElement>;

  readonly strings = computed(() => this.data.strings());
  /** The how-to card follows the browser language (it shows pre-category). */
  readonly howto = computed(() => howToForLang(typeof navigator === 'object' ? navigator.language : undefined));
  /** The inline JSON field reuses the paste-modal's strings (same shape). */
  readonly paste = computed(() => pasteForLang(typeof navigator === 'object' ? navigator.language : undefined));

  /** The pasted JSON on the start card (inline fill, no modal). */
  readonly inlineText = signal('');
  /** True while an import is queued/running — locks the insert button. */
  readonly pending = signal(false);
  readonly inlineResult = signal<InlineResult>(null);

  readonly inlineResultText = computed(() => {
    const r = this.inlineResult();
    if (!r) return '';
    return r.kind === 'ok' ? this.paste().resultOk(r.imported, r.skipped) : r.message;
  });

  constructor(public readonly data: DataService, public readonly ui: UiService) {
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
    // Land keyboard/AT focus on the dialog itself — no tile starts
    // highlighted or ringed (the rim belongs to hover only).
    this.dialogRef?.nativeElement.focus();
  }

  /** Localized display name of a category entry. */
  catName(cat: SwipeCategory): string {
    return cat.name[this.data.strings().lang] ?? cat.name['en'];
  }

  choose(id: CategoryId): void {
    // Drop focus off the tile BEFORE the screen fades out. The overlay hides
    // via visibility after a 0.4s fade, and a focused element that is still
    // computed-visible keeps eating Space/Enter through native activation —
    // the first keypress after picking a category would be lost (and would
    // re-trigger this tile). Leaving focus on a soon-hidden element is also
    // an a11y bug on its own.
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    void this.data.setCategory(id);
    this.ui.dismissModeSelect();
  }

  /**
   * Copies the agent guide (the /agent.md content) to the clipboard — the
   * D69 discovery channel made one click: hand it to an agent, describe
   * roughly what to fill, paste the JSON it returns into the field below.
   */
  async copyInstructions(): Promise<void> {
    const ok = await this.data.copyText(AGENT_INSTRUCTIONS);
    this.data.showToast(ok ? this.howto().instructionsCopied : this.howto().copyFailed);
  }

  onInlineInput(event: Event): void {
    this.inlineText.set((event.target as HTMLTextAreaElement | null)?.value ?? '');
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
      // already switched category/key onto the imported pool, so dismiss
      // the start screen — the user lands on the imported cards. A no-op
      // import (nothing new) keeps firstVisit true and the card stays.
      if (this.data.firstVisit() === false) {
        this.ui.dismissModeSelect();
        // Focus lands on nothing: drop it to <body> so a soon-hidden element
        // does not eat the next Space/Enter (the paste-modal pattern).
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
        return;
      }
      this.inlineResult.set({ kind: 'ok', imported: outcome.imported, skipped: outcome.skipped });
    } else {
      // Keep the pasted text — the user may want to fix the payload.
      this.inlineResult.set({ kind: 'error', message: this.paste().errors[outcome.error] });
    }
  }
}
