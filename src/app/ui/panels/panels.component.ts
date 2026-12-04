/**
 * Panels — the liked (right) and already-suggested (left) side panels.
 *
 * Each row is clickable (copies the name) and, in mtg mode, hoverable (shows
 * the card image as a floating preview). Rows lazily load their card art. The
 * copy-list buttons export the whole list with the `execCommand` fallback.
 */

import { Component, OnDestroy, computed, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import type { SwipeItem } from '../../core/model/item';
import { itemName } from '../../core';

/** Lazily-fetched card art for a panel row. */
interface RowArt {
  image: string | null;
  typeLine: string;
}

@Component({
  selector: 'swipe-panels',
  standalone: true,
  imports: [CommonModule],
  template: `
    <!-- Liked panel (right) -->
    <aside class="panel" [class.open]="ui.likedPanelOpen()" [attr.aria-hidden]="!ui.likedPanelOpen()">
      <div class="panel-head">
        <h3>{{ likedTitle() }}</h3>
        <button class="close" type="button" aria-label="Close" (click)="ui.closePanels()">✕</button>
      </div>
      <div class="panel-body">
        @if (data.liked().length === 0) {
          <div class="panel-empty" [innerHTML]="strings().panelEmptyLiked"></div>
        } @else {
          @for (item of data.liked(); track trackBy(item, $index)) {
            <div
              class="match-row"
              (click)="copyRow(item)"
              (mouseenter)="onRowHover($event, item)"
              (mouseleave)="ui.hidePreview()"
            >
              @if (isMtg()) {
                <img class="match-img" [src]="rowArt(item)?.image ?? ''" [hidden]="!rowArt(item)?.image" alt="" />
                <div class="info">
                  <strong>{{ nameOf(item) }}</strong>
                  <small>{{ rowArt(item)?.typeLine ?? 'loading …' }}</small>
                </div>
              } @else {
                <span class="match-glyph">🎁</span>
                <div class="info">
                  <strong>{{ nameOf(item) }}</strong>
                  <small>{{ descOf(item) }}</small>
                </div>
              }
            </div>
          }
        }
      </div>
      <div class="panel-foot">
        <button class="btn" type="button" [disabled]="data.liked().length === 0" (click)="data.copyLikes()">
          {{ strings().copyButton }}
        </button>
        <button class="btn ghost" type="button" (click)="ui.closePanels()">{{ strings().closeButton }}</button>
      </div>
    </aside>

    <!-- Suggested panel (left) -->
    <aside class="panel left" [class.open]="ui.suggestedPanelOpen()" [attr.aria-hidden]="!ui.suggestedPanelOpen()">
      <div class="panel-head">
        <h3>{{ suggestedTitle() }}</h3>
        <button class="close" type="button" aria-label="Close" (click)="ui.closePanels()">✕</button>
      </div>
      <div class="panel-body">
        @if (data.suggested().length === 0) {
          <div class="panel-empty" [innerHTML]="strings().panelEmptySuggested"></div>
        } @else {
          @for (item of data.suggested(); track trackBy(item, $index)) {
            <div
              class="match-row"
              (click)="copyRow(item)"
              (mouseenter)="onRowHover($event, item)"
              (mouseleave)="ui.hidePreview()"
            >
              @if (isMtg()) {
                <img class="match-img" [src]="rowArt(item)?.image ?? ''" [hidden]="!rowArt(item)?.image" alt="" />
                <div class="info">
                  <strong>{{ nameOf(item) }}</strong>
                  <small>{{ rowArt(item)?.typeLine ?? 'loading …' }}</small>
                </div>
              } @else {
                <span class="match-glyph">🎁</span>
                <div class="info">
                  <strong>{{ nameOf(item) }}</strong>
                  <small>{{ descOf(item) }}</small>
                </div>
              }
            </div>
          }
        }
      </div>
      <div class="panel-foot">
        <button class="btn" type="button" [disabled]="data.suggested().length === 0" (click)="data.copySuggested()">
          {{ strings().copyButton }}
        </button>
        <button class="btn ghost" type="button" (click)="ui.closePanels()">{{ strings().closeButton }}</button>
      </div>
    </aside>
  `,
  styles: [],
})
export class PanelsComponent implements OnDestroy {
  /** Card art per row, keyed by card name (mtg only). */
  readonly rowArtMap = signal<Record<string, RowArt>>({});

  readonly strings = computed(() => this.data.strings());
  readonly isMtg = computed(() => this.data.getMode() === 'mtg');

  readonly likedTitle = computed(() => {
    if (this.isMtg() && this.data.feature() === 'commanders') return '👑 Liked commanders';
    return this.data.strings().panelLikedTitle;
  });
  readonly suggestedTitle = computed(() => {
    if (this.isMtg() && this.data.feature() === 'commanders') return '👑 Processed commanders';
    return this.data.strings().panelSuggestedTitle;
  });

  /** Names already requested (plain set — not read by the effect, no cycle). */
  private readonly fetched = new Set<string>();
  private readonly fillEffect: ReturnType<typeof effect>;

  constructor(public readonly data: DataService, public readonly ui: UiService) {
    // Lazily fill card art for every visible row (mtg only).
    this.fillEffect = effect(() => {
      if (!this.isMtg()) return;
      const items = [...this.data.liked(), ...this.data.suggested()];
      for (const item of items) {
        const name = itemName(item);
        if (!name || this.fetched.has(name)) continue;
        this.fetched.add(name);
        void this.data.fetchCardData(name).then((card) => {
          if (!card) return;
          this.rowArtMap.update((map) => ({
            ...map,
            [name]: { image: card.image, typeLine: card.typeLine || '' },
          }));
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.fillEffect.destroy();
  }

  nameOf(item: SwipeItem): string {
    return itemName(item);
  }

  descOf(item: SwipeItem): string {
    return item && typeof item === 'object' ? (item.description ?? '') : '';
  }

  rowArt(item: SwipeItem): RowArt | undefined {
    return this.rowArtMap()[itemName(item)];
  }

  trackBy(item: SwipeItem, index: number): string {
    return itemName(item) + ':' + index;
  }

  copyRow(item: SwipeItem): void {
    void this.data.copyCardName(itemName(item));
  }

  onRowHover(event: MouseEvent, item: SwipeItem): void {
    if (!this.isMtg()) return;
    this.ui.showPreview(itemName(item), event.clientX, event.clientY);
  }
}