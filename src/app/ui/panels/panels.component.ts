/**
 * Panels — the liked (right) and swiped (left) side panels.
 *
 * The suggested panel is titled "Swiped items": it holds EVERYTHING the
 * user swiped (suggested ⊇ liked), so the name says what the list is —
 * the history glyph marks it as past activity, not a rejection.
 *
 * Each row is clickable (copies the name — a copy icon fades into the row
 * on hover/focus so the action is visible) and hoverable (shows the item's
 * own image as a floating preview when it carries one — R7 Phase A, D88).
 * The copy-list buttons export the whole list with the `execCommand`
 * fallback; each names its list ("Copy liked list" / "Copy swiped list")
 * because the panels sit side by side.
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { IconComponent } from '../icons/icon.component';
import type { SwipeItem } from '../../core/model/item';
import type { ChatPromptVariant } from '../../data/chat-prompt';
import { itemName } from '../../core';

@Component({
  selector: 'swipe-panels',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <!-- Liked panel (right) -->
    <aside class="panel" [class.open]="ui.likedPanelOpen()" [attr.aria-hidden]="!ui.likedPanelOpen()">
      <div class="panel-head">
        <h3><swipe-icon [name]="likedTitleIcon" [size]="17" /> {{ likedTitle() }}</h3>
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
              [attr.aria-label]="strings().copyRowLabel(nameOf(item))"
              (click)="copyRow(item)"
              (keydown)="onRowKeydown($event, item)"
              (mouseenter)="onRowHover($event, item)"
              (mouseleave)="ui.hidePreview()"
            >
              <!-- One row shape for every item (R7, D86: the generic
                   glyph — the family rows are gone). -->
              <span class="match-glyph">🃏</span>
              <div class="info">
                <strong>{{ nameOf(item) }}</strong>
                <small>{{ descOf(item) }}</small>
              </div>
              <!-- The copy affordance (D92): clicking the row
                   copies the name — the icon makes the action visible
                   (it fades in on hover/focus). -->
              <span class="row-copy" aria-hidden="true"><swipe-icon name="copy" [size]="14" /></span>
            </div>
          }
        }
      </div>
      <div class="panel-foot">
        <!-- "Ask ChatGPT" jump (D98): a full-width ghost row ABOVE the
             [Copy | Close] pair — the foot wraps to two rows. Disabled while
             the list is empty (parity with the Copy button): an anchor has no
             disabled attribute, so aria-disabled + a click block stand in. The
             anchor opens chatgpt.com natively; the prompt rides the clipboard
             (no ?q= — the guide busts the URL ceiling). -->
        <a
          class="panel-foot-ask"
          href="https://chatgpt.com/"
          target="_blank"
          rel="noopener"
          data-chatgpt="liked"
          [attr.aria-disabled]="data.liked().length === 0 ? 'true' : null"
          [class.disabled]="data.liked().length === 0"
          [title]="strings().askChatGptTitle"
          [attr.aria-label]="strings().askChatGptTitle"
          (click)="onAskClick($event, 'liked')"
        >
          <swipe-icon name="chat" [size]="15" /> {{ strings().askChatGptButton }}
        </a>
        <button class="btn" type="button" [disabled]="data.liked().length === 0" (click)="data.copyLikes()">
          <swipe-icon name="copy" [size]="15" /> {{ strings().copyLikedButton }}
        </button>
        <button class="btn ghost" type="button" (click)="ui.closePanels()">{{ strings().closeButton }}</button>
      </div>
    </aside>

    <!-- Suggested panel (left) -->
    <aside class="panel left" [class.open]="ui.suggestedPanelOpen()" [attr.aria-hidden]="!ui.suggestedPanelOpen()">
      <div class="panel-head">
        <h3><swipe-icon [name]="suggestedTitleIcon" [size]="17" /> {{ suggestedTitle() }}</h3>
        <button class="close" type="button" [attr.aria-label]="strings().closeButton" (click)="ui.closePanels()"><swipe-icon name="x" [size]="15" /></button>
      </div>
      <div class="panel-body">
        @if (data.suggested().length === 0) {
          <div class="panel-empty">
            <span class="panel-empty-icon" aria-hidden="true"><swipe-icon name="history" [size]="42" [strokeWidth]="1.4" /></span>
            <span [innerHTML]="strings().panelEmptySuggested"></span>
          </div>
        } @else {
          @for (item of data.suggested(); track trackBy(item, $index)) {
            <div
              class="match-row"
              tabindex="0"
              role="button"
              [attr.aria-label]="strings().copyRowLabel(nameOf(item))"
              (click)="copyRow(item)"
              (keydown)="onRowKeydown($event, item)"
              (mouseenter)="onRowHover($event, item)"
              (mouseleave)="ui.hidePreview()"
            >
              <!-- One row shape for every item (R7, D86: the generic
                   glyph — the family rows are gone). -->
              <span class="match-glyph">🃏</span>
              <div class="info">
                <strong>{{ nameOf(item) }}</strong>
                <small>{{ descOf(item) }}</small>
              </div>
              <!-- The copy affordance (D92): clicking the row
                   copies the name — the icon makes the action visible
                   (it fades in on hover/focus). -->
              <span class="row-copy" aria-hidden="true"><swipe-icon name="copy" [size]="14" /></span>
            </div>
          }
        }
      </div>
      <div class="panel-foot">
        <!-- "Ask ChatGPT" jump (D98) — the suggested-panel twin of the liked
             foot's jump: same full-width ghost row, same disabled-when-empty
             pattern, same clipboard-first mechanism. -->
        <a
          class="panel-foot-ask"
          href="https://chatgpt.com/"
          target="_blank"
          rel="noopener"
          data-chatgpt="suggested"
          [attr.aria-disabled]="data.suggested().length === 0 ? 'true' : null"
          [class.disabled]="data.suggested().length === 0"
          [title]="strings().askChatGptTitle"
          [attr.aria-label]="strings().askChatGptTitle"
          (click)="onAskClick($event, 'suggested')"
        >
          <swipe-icon name="chat" [size]="15" /> {{ strings().askChatGptButton }}
        </a>
        <button class="btn" type="button" [disabled]="data.suggested().length === 0" (click)="data.copySuggested()">
          <swipe-icon name="copy" [size]="15" /> {{ strings().copySuggestedButton }}
        </button>
        <button class="btn ghost" type="button" (click)="ui.closePanels()">{{ strings().closeButton }}</button>
      </div>
    </aside>
  `,
  styles: [],
})
export class PanelsComponent {
  readonly strings = computed(() => this.data.strings());
  /** Titles/icons come straight from the one string table (R7, D89). */
  readonly likedTitle = computed(() => this.data.strings().panelLikedTitle);
  readonly suggestedTitle = computed(() => this.data.strings().panelSuggestedTitle);
  readonly likedTitleIcon = 'heart';
  readonly suggestedTitleIcon = 'history';

  constructor(public readonly data: DataService, public readonly ui: UiService) {}

  nameOf(item: SwipeItem): string {
    return itemName(item);
  }

  descOf(item: SwipeItem): string {
    return item.description ?? '';
  }

  trackBy(item: SwipeItem, index: number): string {
    return itemName(item) + ':' + index;
  }

  copyRow(item: SwipeItem): void {
    void this.data.copyItem(item);
  }

  /**
   * "Ask ChatGPT" jump (D98): copies the panel's prompt and lets the
   * anchor's native navigation open chatgpt.com. While the list is empty the
   * anchor is aria-disabled and this blocks the click (preventDefault — an
   * Enter-activated link fires a click too), mirroring the Copy button's
   * disabled state: a jump with no items would degrade to the bare prompt
   * and mislead. The foots emit only the two list variants — never
   * new-group (D99).
   */
  onAskClick(event: MouseEvent, variant: Exclude<ChatPromptVariant, 'new-group'>): void {
    const empty =
      variant === 'liked' ? this.data.liked().length === 0 : this.data.suggested().length === 0;
    if (empty) {
      event.preventDefault();
      return;
    }
    void this.data.jumpToChatGpt(variant); // native navigation opens the tab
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
    const image = typeof item.image === 'string' ? item.image : null;
    if (image) {
      this.ui.showPreview(image, event.clientX, event.clientY);
    } else {
      this.ui.hidePreview();
    }
  }
}