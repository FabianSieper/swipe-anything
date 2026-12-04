/**
 * Mode-select — the full-screen start screen.
 *
 * Shown on boot over the (already loading) 3D world. The user picks a mode
 * (🃏 MTG / 🎁 Geschenke) with numbered entries; picking one switches the mode
 * and dismisses the screen. The saved mode is pre-highlighted.
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';

@Component({
  selector: 'swipe-mode-select',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="mode-select" [class.dismissed]="ui.modeSelectDismissed()" aria-hidden="true">
      <div class="mode-select-inner">
        <div class="mode-select-logo">
          <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
        </div>
        <p class="mode-select-sub">Womit sollen wir weitermachen?</p>

        <div class="mode-select-options">
          <button class="mode-option" type="button" [class.active]="data.getMode() === 'mtg'" (click)="choose('mtg')">
            <span class="mode-option-num">01</span>
            <span class="mode-option-emoji">🃏</span>
            <span class="mode-option-name">MTG</span>
            <span class="mode-option-meta">Karten &amp; Commanders</span>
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
            <span class="mode-option-meta">Geschenk-Ideen</span>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class ModeSelectComponent {
  constructor(public readonly data: DataService, public readonly ui: UiService) {}

  choose(mode: 'mtg' | 'geschenke'): void {
    void this.data.setMode(mode);
    this.ui.dismissModeSelect();
  }
}