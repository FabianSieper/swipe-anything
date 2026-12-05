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
import { IconComponent } from '../icons/icon.component';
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
  imports: [CommonModule, IconComponent],
  template: `
    <!-- Liked panel (right) -->
    <aside class="panel" [class.open]="ui.likedPanelOpen()" [attr.aria-hidden]="!ui.likedPanelOpen()">
      <div class="panel-head">
        <h3><swipe-icon [name]="likedTitleIcon()" [size]="17" /> {{ likedTitle() }}</h3>
        <button class="close" type="button" [attr.aria-label]="strings().closeButton" (click)="ui.closePanels()"><swipe-icon name="x" [size]="15" /></button>
      </div>
      <div class="panel-body">
        @if (data.liked().length === 0) {
          <div class="panel-empty">
            <span class="panel-empty-icon" aria-hidden="true"><swipe-icon name="heart" [size]="42" [strokeWidth]="1.4" /></span>
            <span [innerHTML]="strings().panelEmptyLiked"></span>
          </div>
        } @else {
          @for (item of data.liked(); track trackBy(item, $index)) {
            <div
              class="match-row"
              tabindex="0"
              role="button"
              (click)="copyRow(item)"
              (keydown)="onRowKeydown($event, item)"
              (mouseenter)="onRowHover($event, item)"
              (mouseleave)="ui.hidePreview()"
            >
              @if (isMtg()) {
                @if (rowArt(item)?.image; as art) {
                  <img class="match-img" [src]="art" alt="" />
                }
                <div class="info">
                  <strong>{{ nameOf(item) }}</strong>
                  <small>{{ rowSubtitle(item) }}</small>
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
        <h3><swipe-icon [name]="suggestedTitleIcon()" [size]="17" /> {{ suggestedTitle() }}</h3>
        <button class="close" type="button" [attr.aria-label]="strings().closeButton" (click)="ui.closePanels()"><swipe-icon name="x" [size]="15" /></button>
      </div>
      <div class="panel-body">
        @if (data.suggested().length === 0) {
          <div class="panel-empty">
            <span class="panel-empty-icon" aria-hidden="true"><swipe-icon name="ban" [size]="42" [strokeWidth]="1.4" /></span>
            <span [innerHTML]="strings().panelEmptySuggested"></span>
          </div>
        } @else {
          @for (item of data.suggested(); track trackBy(item, $index)) {
            <div
              class="match-row"
              tabindex="0"
              role="button"
              (click)="copyRow(item)"
              (keydown)="onRowKeydown($event, item)"
              (mouseenter)="onRowHover($event, item)"
              (mouseleave)="ui.hidePreview()"
            >
              @if (isMtg()) {
                @if (rowArt(item)?.image; as art) {
                  <img class="match-img" [src]="art" alt="" />
                }
                <div class="info">
                  <strong>{{ nameOf(item) }}</strong>
                  <small>{{ rowSubtitle(item) }}</small>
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
  readonly isMtg = computed(() => this.data.family() === 'mtg');

  readonly likedTitle = computed(() => {
    if (this.isMtg() && this.data.feature() === 'commanders') return 'Liked commanders';
    return this.data.strings().panelLikedTitle;
  });
  readonly suggestedTitle = computed(() => {
    if (this.isMtg() && this.data.feature() === 'commanders') return 'Processed commanders';
    return this.data.strings().panelSuggestedTitle;
  });
  /** Icon in front of each panel title: crown marks the commanders feature. */
  readonly likedTitleIcon = computed(() =>
    this.isMtg() && this.data.feature() === 'commanders' ? 'crown' : 'heart'
  );
  readonly suggestedTitleIcon = computed(() =>
    this.isMtg() && this.data.feature() === 'commanders' ? 'crown' : 'ban'
  );

  /** Names already requested (plain set — not read by the effect, no cycle). */
  private readonly fetched = new Set<string>();
  /** Names whose fetch failed — the row shows the "no data" hint instead. */
  private readonly failed = new Set<string>();
  private readonly fillEffect: ReturnType<typeof effect>;
  private readonly resetEffect: ReturnType<typeof effect>;
  private lastScope = '';

  constructor(public readonly data: DataService, public readonly ui: UiService) {
    // Lazily fill card art for every row — but only while a panel is open
    // (the legacy filled rows on open, not eagerly on load).
    this.fillEffect = effect(() => {
      if (!this.isMtg() || !this.ui.anyPanelOpen()) return;
      const items = [...this.data.liked(), ...this.data.suggested()];
      for (const item of items) {
        const name = itemName(item);
        if (!name || this.fetched.has(name)) continue;
        this.fetched.add(name);
        void this.data.fetchCardData(name).then((card) => {
          if (!card) {
            this.failed.add(name);
            this.rowArtMap.update((map) => ({ ...map, [name]: { image: null, typeLine: '' } }));
            return;
          }
          this.rowArtMap.update((map) => ({
            ...map,
            [name]: { image: card.image, typeLine: card.typeLine || '' },
          }));
        });
      }
    });

    // Clear the art cache whenever the active mode / feature / key changes.
    this.resetEffect = effect(() => {
      const scope = this.data.family() + '|' + this.data.feature() + '|' + (this.data.currentKey() ?? '');
      if (scope === this.lastScope) return;
      this.lastScope = scope;
      this.fetched.clear();
      this.failed.clear();
      this.rowArtMap.set({});
    });
  }

  ngOnDestroy(): void {
    this.fillEffect.destroy();
    this.resetEffect.destroy();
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

  /** Type line while loading, "no data" when the fetch failed, '' otherwise. */
  rowSubtitle(item: SwipeItem): string {
    const name = itemName(item);
    const art = this.rowArtMap()[name];
    if (!art) return 'loading …';
    if (!art.image && this.failed.has(name)) return this.data.strings().noArtData;
    return art.typeLine;
  }

  trackBy(item: SwipeItem, index: number): string {
    return itemName(item) + ':' + index;
  }

  copyRow(item: SwipeItem): void {
    void this.data.copyItem(item);
  }

  /** Enter/Space on a focused row copies it (keyboard parity with click). */
  onRowKeydown(event: KeyboardEvent, item: SwipeItem): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); // Space would otherwise scroll the panel body
      this.copyRow(item);
    }
  }

  onRowHover(event: MouseEvent, item: SwipeItem): void {
    if (!this.isMtg()) return;
    this.ui.showPreview(itemName(item), event.clientX, event.clientY);
  }
}