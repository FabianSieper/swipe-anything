/**
 * Zoom — the full-screen card overlay (Space toggles it).
 *
 * Shows the current item large: its own image when one is set (R7 Phase A,
 * D88 — the Scryfall art/price is gone), the 🃏 fallback otherwise, plus
 * name, description and the item's price when set (D86, plan step 12).
 * A broken image URL degrades to the same 🃏 fallback as the stage — never
 * to the browser's broken-image icon (REQUIREMENTS §4 item 2).
 * Clicking the backdrop closes it; arrow keys are handled globally
 * (like / nope while zoomed) by the root component.
 */

import { Component, computed, signal } from '@angular/core';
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
        <!-- The stage's composition: an art area that owns the image /
             fallback, and the text BELOW it. The fallback used to cover the
             whole card (inset 0 over the name) — review finding. -->
        <div class="zoom-art">
          @if (image(); as img) {
            @if (imageFailed(img)) {
              <div class="art-fallback">🃏</div>
            } @else {
              <img
                class="zoom-img"
                [src]="img"
                [alt]="name()"
                draggable="false"
                referrerpolicy="no-referrer"
                (error)="markImageFailed(img)"
              />
            }
          } @else {
            <div class="art-fallback">🃏</div>
          }
        </div>
        <div class="zoom-text">
          <h2 class="zoom-name">{{ name() }}</h2>
          <p class="zoom-desc" [hidden]="!desc()">{{ desc() }}</p>
          @if (price(); as p) {
            <p class="zoom-price">{{ p }}</p>
          }
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class ZoomComponent {
  readonly name = computed(() => this.data.currentCardName());

  /** The item's own image URL (D88) — the only image path. */
  readonly image = computed(() => this.data.currentCard()?.image ?? null);

  readonly desc = computed(() => this.data.currentCard()?.description ?? '');

  /** The item's price (D86) — shown when set (plan step 12). */
  readonly price = computed(() => this.data.currentCard()?.price ?? '');

  /* Image error fallback (REQUIREMENTS §4 item 2, deferred from Phase A):
     a dead or blocked image URL degrades to the 🃏 medallion, never to the
     browser's broken-image icon — the same discipline as the stage. */
  private readonly _failedImages = signal<ReadonlySet<string>>(new Set());

  imageFailed(url: string): boolean {
    return this._failedImages().has(url);
  }

  markImageFailed(url: string): void {
    this._failedImages.update((failed) => new Set(failed).add(url));
  }

  constructor(public readonly data: DataService) {}

  close(): void {
    this.data.closeZoom();
  }
}
