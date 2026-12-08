/**
 * Preview — the floating item image shown when hovering a panel row.
 *
 * Follows the cursor (clamped to the viewport). It shows the item's own
 * image URL when one is set (R7 Phase A, D88 — the Scryfall lookup is
 * gone); rows without an image simply show no preview.
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UiService } from '../ui.service';

@Component({
  selector: 'swipe-preview',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (target()?.image; as img) {
      <div class="preview show" [style.left.px]="left()" [style.top.px]="top()" aria-hidden="true">
        <img [src]="img" alt="" />
      </div>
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

  constructor(private readonly ui: UiService) {}
}
