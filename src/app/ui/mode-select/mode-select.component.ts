/**
 * Mode-select — the full-screen start screen.
 *
 * Shown on boot over the (already loading) 3D world. The user picks a mode
 * (🃏 MTG / 🎁 Geschenke) with numbered entries; picking one switches the mode
 * and dismisses the screen. The saved mode is pre-highlighted.
 *
 * Accessibility: a real dialog while shown (role/aria-modal, initial focus)
 * that leaves the accessibility tree once dismissed.
 */

import { AfterViewInit, Component, ElementRef, ViewChild, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';

@Component({
  selector: 'swipe-mode-select',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="mode-select"
      [class.dismissed]="ui.modeSelectDismissed()"
      [attr.aria-hidden]="ui.modeSelectDismissed() ? 'true' : null"
      role="dialog"
      aria-modal="true"
      aria-label="swipe-anything"
    >
      <div class="mode-select-inner">
        <div class="mode-select-logo">
          <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
        </div>
        <p class="mode-select-sub">{{ strings().modeSelectSub }}</p>

        <div class="mode-select-options" #options>
          <button class="mode-option" type="button" [class.active]="data.getMode() === 'mtg'" (click)="choose('mtg')">
            <span class="mode-option-num">01</span>
            <span class="mode-option-emoji">🃏</span>
            <span class="mode-option-name">MTG</span>
            <span class="mode-option-meta">{{ strings().modeSelectMtgSub }}</span>
          </button>
          <button
            class="mode-option"
            type="button"
            [class.active]="data.getMode() === 'geschenke'"
            (click)="choose('geschenke')"
          >
            <span class="mode-option-num">02</span>
            <span class="mode-option-emoji">🎁</span>
            <span class="mode-option-name">Geschenke</span>
            <span class="mode-option-meta">{{ strings().modeSelectGeschenkeSub }}</span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class ModeSelectComponent implements AfterViewInit {
  @ViewChild('options') optionsRef?: ElementRef<HTMLDivElement>;

  readonly strings = computed(() => this.data.strings());

  constructor(public readonly data: DataService, public readonly ui: UiService) {}

  ngAfterViewInit(): void {
    // Land keyboard/AT focus on the pre-highlighted option.
    const buttons = Array.from(this.optionsRef?.nativeElement.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const target = buttons.find((b) => b.classList.contains('active')) ?? buttons[0];
    target?.focus();
  }

  choose(mode: 'mtg' | 'geschenke'): void {
    void this.data.setMode(mode);
    this.ui.dismissModeSelect();
  }
}