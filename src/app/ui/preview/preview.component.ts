/**
 * Preview — the floating card image shown when hovering a panel row (mtg only).
 *
 * Follows the cursor (clamped to the viewport) and loads the card art from the
 * data cache, falling back to a fetch. Geschenke rows show text only, so the
 * preview stays hidden in that mode.
 */

import { Component, OnDestroy, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';

@Component({
  selector: 'swipe-preview',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (target(); as t) {
      <div class="preview show" [style.left.px]="left()" [style.top.px]="top()" aria-hidden="true">
        @if (image(); as img) {
          <img [src]="img" alt="" />
        }
      </div>
    }
  `,
  styles: [],
})
export class PreviewComponent implements OnDestroy {
  readonly image = signal<string | null>(null);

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

  private readonly fetchEffect: ReturnType<typeof effect>;

  constructor(private readonly data: DataService, private readonly ui: UiService) {
    this.fetchEffect = effect(() => {
      const t = this.target();
      if (!t || this.data.getMode() !== 'mtg') {
        this.image.set(null);
        return;
      }
      const cached = this.data.getCachedCard(t.name);
      if (cached) {
        this.image.set(cached.image);
        return;
      }
      void this.data.fetchCardData(t.name).then((card) => {
        // Only apply if this is still the hovered card.
        if (this.target()?.name === t.name) this.image.set(card?.image ?? null);
      });
    });
  }

  ngOnDestroy(): void {
    this.fetchEffect.destroy();
  }
}