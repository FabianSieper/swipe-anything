/**
 * Zoom — the full-screen card overlay (Space toggles it).
 *
 * Shows the current card large: in mtg mode the card art + price (read from
 * the data cache the stage already populated), in geschenke mode the emoji +
 * name + description. Clicking the backdrop closes it; arrow keys are handled
 * globally (like / nope while zoomed) by the root component.
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { IconComponent } from '../icons/icon.component';
import { itemName } from '../../core';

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
        @if (isMtg()) {
          @if (image(); as img) {
            <img class="zoom-img" [src]="img" [alt]="name()" />
          } @else {
            <div class="art-fallback">🃏</div>
          }
          <div class="zoom-price" [hidden]="!price()">{{ price() }}</div>
        } @else {
          <div class="zoom-emoji">🎁</div>
          <h2 class="zoom-name">{{ name() }}</h2>
          <p class="zoom-desc" [hidden]="!desc()">{{ desc() }}</p>
        }
      </div>
    </div>
  `,
  styles: [],
})
export class ZoomComponent {
  readonly isMtg = computed(() => this.data.family() === 'mtg');
  readonly name = computed(() => this.data.currentCardName());

  /** Card art from the cache the stage populated (not re-fetched here). */
  private readonly cached = computed(() => {
    // Depend on zoomed + name + the cache revision: the cache map itself is
    // not reactive, so a slow art fetch landing while the overlay is open
    // must still re-render it (review finding — it used to stay 🃏 until
    // the overlay was closed and reopened).
    this.data.zoomed();
    this.data.cacheRevision();
    return this.data.getCachedCard(this.name());
  });

  readonly image = computed(() => this.cached()?.image ?? null);
  readonly price = computed(() => {
    const card = this.cached();
    if (!card) return '';
    if (card.priceEur) return '€' + card.priceEur;
    if (card.priceUsd) return '$' + card.priceUsd;
    return '';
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