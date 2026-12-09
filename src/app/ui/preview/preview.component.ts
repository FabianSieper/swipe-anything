/**
 * Preview — the floating item image shown when hovering a panel row.
 *
 * Follows the cursor (clamped to the viewport). It shows the item's own
 * image URL when one is set (R7 Phase A, D88 — the Scryfall lookup is
 * gone); rows without an image simply show no preview. A broken image URL
 * hides the preview the same way (plan step 12: the error fallback covers
 * zoom + hover preview — a dead URL must never show a broken-image icon).
 */

import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UiService } from '../ui.service';

@Component({
  selector: 'swipe-preview',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (target()?.image; as img) {
      @if (!imageFailed(img)) {
        <div class="preview show" [style.left.px]="left()" [style.top.px]="top()" aria-hidden="true">
          <img [src]="img" alt="" draggable="false" referrerpolicy="no-referrer" (error)="markImageFailed(img)" />
        </div>
      }
    }
  `,
  styles: [],
})
export class PreviewComponent {
  readonly target = computed(() => this.ui.preview());
  readonly left = computed(() => {
    const t = this.target();
    if (!t) return 0;
    return Math.min(t.x + 18, window.innerWidth - 240);
  });
  readonly top = computed(() => {
    const t = this.target();
    if (!t) return 0;
    return Math.min(t.y + 18, window.innerHeight - 320);
  });

  /* Image error fallback (plan step 12): a dead/blocked URL hides the
     preview instead of showing the browser's broken-image icon. */
  private readonly _failedImages = signal<ReadonlySet<string>>(new Set());

  imageFailed(url: string): boolean {
    return this._failedImages().has(url);
  }

  markImageFailed(url: string): void {
    this._failedImages.update((failed) => new Set(failed).add(url));
  }

  constructor(private readonly ui: UiService) {}
}
