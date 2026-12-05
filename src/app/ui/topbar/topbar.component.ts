/**
 * Topbar — the thin floating bar above the 3D world.
 *
 * Logo (two fonts: "swipe" in Playfair italic + "anything" in Archivo), the
 * mode buttons, the numbered feature tabs (mtg only), the progress bar, the
 * deck/person picker and the panel toggle buttons with their counters. The
 * mode name is cursor-reactive: it blurs, skews and leans away from the
 * pointer like ink in water.
 */

import { Component, ElementRef, OnDestroy, ViewChild, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { PickerComponent } from '../picker/picker.component';

@Component({
  selector: 'swipe-topbar',
  standalone: true,
  imports: [CommonModule, PickerComponent],
  template: `
    <header class="topbar">
      <div class="logo" aria-label="swipe-anything">
        <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
      </div>

      <div class="mode-switch" role="group" [attr.aria-label]="strings().pickerTitle">
        <button
          class="mode-btn"
          type="button"
          [class.active]="data.getMode() === 'mtg'"
          [attr.aria-pressed]="data.getMode() === 'mtg'"
          (click)="data.setMode('mtg')"
        >🃏 MTG</button>
        <button
          class="mode-btn"
          type="button"
          [class.active]="data.getMode() === 'geschenke'"
          [attr.aria-pressed]="data.getMode() === 'geschenke'"
          (click)="data.setMode('geschenke')"
        >🎁 Geschenke</button>
      </div>

      <div class="mode-name" #modeName [style.filter]="typeFilter()" [style.transform]="typeTransform()" aria-hidden="true">
        {{ strings().emoji }} {{ strings().logoText }}
      </div>

      @if (strings().tabs) {
        <div class="tabs" role="tablist" aria-label="Feature">
          <button
            class="tab"
            type="button"
            role="tab"
            [class.active]="data.feature() === 'cards'"
            [attr.aria-selected]="data.feature() === 'cards'"
            (click)="data.setFeature('cards')"
          ><span class="tab-num">01</span> Karten</button>
          <button
            class="tab"
            type="button"
            role="tab"
            [class.active]="data.feature() === 'commanders'"
            [attr.aria-selected]="data.feature() === 'commanders'"
            (click)="data.setFeature('commanders')"
          ><span class="tab-num">02</span> Commanders</button>
        </div>
      }

      <div class="progress-wrap">
        <div class="progress-label" aria-hidden="true">{{ progressLabel() }}</div>
        <div
          class="progress-bar"
          role="progressbar"
          [attr.aria-valuenow]="progressPercent()"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-label]="strings().progressUnit"
        >
          <div class="progress-fill" [style.width]="progressPercent() + '%'"></div>
        </div>
      </div>

      <div class="topbar-actions">
        <swipe-picker />

        <button
          class="icon-btn"
          type="button"
          [title]="strings().btnSuggestedTitle"
          [attr.aria-label]="strings().btnSuggestedTitle"
          (click)="ui.toggleSuggestedPanel()"
        >🚫<span class="badge-count" [hidden]="data.suggestedCount() === 0">{{ data.suggestedCount() }}</span></button>

        <button
          class="icon-btn"
          type="button"
          [title]="strings().btnMatchesTitle"
          [attr.aria-label]="strings().btnMatchesTitle"
          (click)="ui.toggleLikedPanel()"
        >💘<span class="badge-count" [hidden]="data.likedCount() === 0">{{ data.likedCount() }}</span></button>
      </div>
    </header>
  `,
  styles: [],
})
export class TopbarComponent implements OnDestroy {
  @ViewChild('modeName') modeNameRef?: ElementRef<HTMLElement>;

  /** Cursor-reactive typography: blur + skew strength (0..1). */
  private readonly reactive = signal(0);

  readonly strings = computed(() => this.data.strings());
  readonly progressLabel = computed(() => {
    const p = this.data.progress();
    return `${p.done} / ${p.total} ${this.data.strings().progressUnit}`;
  });
  readonly progressPercent = computed(() => this.data.progress().percent);

  readonly typeFilter = computed(() => {
    const r = this.reactive();
    return r > 0.01 ? `blur(${(r * 2.4).toFixed(2)}px)` : '';
  });
  readonly typeTransform = computed(() => {
    const r = this.reactive();
    if (r <= 0.01) return '';
    return `skewX(${(-r * 8).toFixed(2)}deg) translateX(${(r * 4).toFixed(2)}px)`;
  });

  private readonly pointerEffect: ReturnType<typeof effect>;

  constructor(public readonly data: DataService, public readonly ui: UiService) {
    // The mode name leans away from the cursor as it gets close.
    this.pointerEffect = effect(() => {
      const pointer = this.ui.pointer();
      const el = this.modeNameRef?.nativeElement;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const px = pointer.x * window.innerWidth;
      const py = pointer.y * window.innerHeight;
      const dist = Math.hypot(px - cx, py - cy);
      const radius = 220;
      this.reactive.set(dist < radius ? 1 - dist / radius : 0);
    });
  }

  ngOnDestroy(): void {
    this.pointerEffect?.destroy();
  }
}