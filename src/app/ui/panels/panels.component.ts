/**
 * Panels — the liked (right) and already-suggested (left) side panels.
 *
 * Each row is clickable (copies the name) and hoverable (shows the item's
 * own image as a floating preview when it carries one — R7 Phase A, D88).
 * The copy-list buttons export the whole list with the `execCommand`
 * fallback.
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { IconComponent } from '../icons/icon.component';
import type { SwipeItem } from '../../core/model/item';
import { itemName } from '../../core';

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
              <!-- One row shape for every item (R7 Phase A, D88: the
                   Scryfall art/typeLine row is gone). -->
              <span class="match-glyph">🎁</span>
              <div class="info">
                <strong>{{ nameOf(item) }}</strong>
                <small>{{ descOf(item) }}</small>
              </div>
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
              <!-- One row shape for every item (R7 Phase A, D88: the
                   Scryfall art/typeLine row is gone). -->
              <span class="match-glyph">🎁</span>
              <div class="info">
                <strong>{{ nameOf(item) }}</strong>
                <small>{{ descOf(item) }}</small>
              </div>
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
export class PanelsComponent {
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

  constructor(public readonly data: DataService, public readonly ui: UiService) {}

  nameOf(item: SwipeItem): string {
    return itemName(item);
  }

  descOf(item: SwipeItem): string {
    return item && typeof item === 'object' ? (item.description ?? '') : '';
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
    // The hover preview shows the item's own image (D88) — rows without one
    // simply show no preview.
    const image = item && typeof item === 'object' && typeof item['image'] === 'string'
      ? (item['image'] as string)
      : null;
    if (image) {
      this.ui.showPreview(image, event.clientX, event.clientY);
    } else {
      this.ui.hidePreview();
    }
  }
}