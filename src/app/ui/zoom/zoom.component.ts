/**
 * Zoom — the full-screen card overlay (Space toggles it).
 *
 * Shows the current item large: its own image when one is set (R7 Phase A,
 * D88 — the Scryfall art/price is gone), otherwise the 🃏 fallback, plus
 * name and description. Clicking the backdrop closes it; arrow keys are
 * handled globally (like / nope while zoomed) by the root component.
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { IconComponent } from '../icons/icon.component';

@Component({
  selector: 'swipe-zoom',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <div class="zoom" [class.open]="data.zoomed()" (click)="close()">
      <div class="zoom-backdrop"></div>
      <button
        class="zoom-close"
        type="button"
        [attr.aria-label]="data.strings().closeButton"
        (click)="close()"
      ><swipe-icon name="x" [size]="17" /></button>
      <div class="zoom-card" (click)="$event.stopPropagation()">
        @if (image(); as img) {
          <img class="zoom-img" [src]="img" [alt]="name()" />
        } @else {
          <div class="art-fallback">🃏</div>
        }
        <h2 class="zoom-name">{{ name() }}</h2>
        <p class="zoom-desc" [hidden]="!desc()">{{ desc() }}</p>
      </div>
    </div>
  `,
  styles: [],
})
export class ZoomComponent {
  readonly name = computed(() => this.data.currentCardName());

  /** The item's own image URL (D88) — the only image path. */
  readonly image = computed(() => {
    const card = this.data.currentCard();
    return card && typeof card === 'object' && typeof card['image'] === 'string'
      ? (card['image'] as string)
      : null;
  });

  readonly desc = computed(() => {
    const card = this.data.currentCard();
    if (card && typeof card === 'object') return card.description ?? '';
    return '';
  });

  constructor(public readonly data: DataService) {}

  close(): void {
    this.data.closeZoom();
  }
}
