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
 * that leaves the accessibility tree once dismissed. The paste modal (D64
 * start-card entry) opens OVER this screen: while it is up, this dialog
 * turns inert so only one dialog owns the accessibility tree.
 */

import { AfterViewInit, Component, ElementRef, ViewChild, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { howToForLang } from '../../i18n/strings';
import type { CategoryId, SwipeCategory } from '../../data/categories';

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
      [attr.inert]="ui.pasteModalOpen() && !ui.modeSelectDismissed() ? '' : null"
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
          <!-- First visit (REQUIREMENTS §2): no pool has data yet — the
               start card replaces the tiles: a minimal how-to plus the
               fill entry (D64). The paste modal opens OVER this screen
               (it renders above the mode-select); a successful import
               lands live, flips the first-visit flag and dismisses this
               screen, so the card never survives a successful paste
               (design §4.3). -->
          <div class="howto-card">
            <h2>{{ howto().title }}</h2>
            <p>{{ howto().hint }}</p>
            <div class="howto-agent">
              <span>{{ howto().agentLabel }}</span>
              <code>GET /__agent</code>
            </div>
            <button
              class="howto-paste"
              type="button"
              data-paste
              (click)="openPaste()"
            >{{ howto().pasteButton }}</button>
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

  constructor(public readonly data: DataService, public readonly ui: UiService) {}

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
   * The start card's fill entry (D64): opens the paste modal over this
   * screen (the modal renders above the mode-select, styles.scss). The
   * screen itself stays up — a failed or cancelled paste returns here; a
   * successful import dismisses it (paste-modal, design §4.3).
   */
  openPaste(): void {
    this.ui.setPasteModalOpen(true);
  }
}