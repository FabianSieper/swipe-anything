/**
 * Picker — the group selector (R7, D87).
 *
 * A chip showing the active group plus a horizontally draggable menu of
 * candidate tiles (initials avatar, the group key as label, the group-note
 * stub as meta, check). Supports keyboard navigation (arrows / Home / End /
 * Enter / Escape), outside-click to close, and drag-to-scroll. Coordinates
 * with the global keyboard handler through `UiService.pickerMenuOpen` so
 * the app shortcuts stand down while it is open.
 *
 * The menu also carries a «new group» entry (D80c): it is an action, not a
 * candidate — it sits outside the listbox itself (arrow keys stay within
 * the options; Tab reaches the action) and opens the paste dialog in its
 * create-group frame. The picker itself stays hidden for a single pool
 * (§3 item 10), so the topbar paste entry remains the way to the second
 * group.
 */

import { Component, ElementRef, HostListener, OnDestroy, ViewChild, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';

@Component({
  selector: 'swipe-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="picker-wrap" #wrap>
      <button
        class="picker-btn"
        type="button"
        #pickerBtn
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [title]="strings().pickerTitle"
        (click)="toggle()"
      >
        <span class="picker-avatar">{{ chip()?.initials ?? '?' }}</span>
        <span class="picker-btn-text">
          <span class="picker-btn-name">{{ chip()?.label ?? '—' }}</span>
          @if (chip()?.meta) {
            <span class="picker-btn-meta">{{ chip()?.meta }}</span>
          }
        </span>
        <svg class="picker-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>

      <div class="picker-menu" #menu [class.open]="open()">
        <div class="picker-menu-label">{{ strings().pickerLabel }}</div>
        <!-- The listbox owns the candidate options only — the «new group»
             action below sits outside it, so screen readers never meet a
             non-option inside listbox context. -->
        <div
          class="picker-menu-list"
          #list
          role="listbox"
          [attr.aria-label]="strings().pickerAria"
        >
          @for (item of items(); track item.key) {
            <button
              class="picker-menu-item"
              type="button"
              role="option"
              [class.active]="item.active"
              [attr.aria-selected]="item.active"
              [title]="item.key"
              [attr.tabindex]="open() ? 0 : -1"
              (click)="onItemClick(item.key)"
            >
              <span class="picker-avatar sm">{{ item.initials }}</span>
              <span class="picker-menu-item-text">
                <span class="picker-menu-item-name">{{ item.label }}</span>
                @if (item.meta) {
                  <span class="picker-menu-item-meta">{{ item.meta }}</span>
                }
              </span>
              <span class="picker-menu-item-check" aria-hidden="true">✓</span>
            </button>
          }
        </div>
        <!-- The create-group action (D80c): outside the listbox itself
             (arrow keys stay within the options; Tab reaches the action),
             opens the paste dialog's new-group frame instead of
             switching keys. -->
        <button
          class="picker-menu-new"
          type="button"
          [attr.tabindex]="open() ? 0 : -1"
          (click)="onNewGroupClick()"
        >
          <span class="picker-menu-new-plus" aria-hidden="true">+</span>
          <span>{{ strings().pickerNewGroup }}</span>
        </button>
      </div>
    </div>
  `,
  styles: [],
})
export class PickerComponent implements OnDestroy {
  @ViewChild('wrap') wrapRef?: ElementRef<HTMLElement>;
  @ViewChild('pickerBtn') btnRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('list') listRef?: ElementRef<HTMLElement>;

  readonly open = signal(false);
  readonly strings = computed(() => this.data.strings());
  readonly chip = computed(() => this.data.pickerChip());
  readonly items = computed(() => this.data.pickerItems());

  /* Drag-to-scroll state */
  private dragState: { startX: number; startScroll: number; moved: boolean } | null = null;

  constructor(public readonly data: DataService, public readonly ui: UiService) {}

  ngOnDestroy(): void {
    this.ui.setPickerMenuOpen(false);
  }

  toggle(): void {
    this.setOpen(!this.open());
  }

  private setOpen(open: boolean): void {
    this.open.set(open);
    this.ui.setPickerMenuOpen(open);
    if (open) {
      // Move focus to the selected (or first) item.
      setTimeout(() => {
        const list = this.listRef?.nativeElement;
        if (!list) return;
        const target = list.querySelector<HTMLElement>('.picker-menu-item.active') ??
          list.querySelector<HTMLElement>('.picker-menu-item');
        target?.focus();
      });
    } else if (this.wrapRef && this.wrapRef.nativeElement.contains(document.activeElement)) {
      this.btnRef?.nativeElement.focus();
    }
  }

  select(key: string): void {
    this.setOpen(false);
    void this.data.switchKey(key);
  }

  /** Clicks are suppressed right after a drag (so scrolling doesn't select). */
  onItemClick(key: string): void {
    if (this.dragState?.moved) return;
    this.select(key);
  }

  /**
   * The «new group» entry (D80c): closes the menu and opens the paste
   * dialog in its create-group frame. Same drag suppression as the
   * candidates — a scroll gesture ending on the entry is not a click.
   */
  onNewGroupClick(): void {
    if (this.dragState?.moved) return;
    this.setOpen(false);
    this.ui.openPasteModal('create-group');
  }

  /* ── drag to scroll ─────────────────────────────────────────── */
  private dragPointerId: number | null = null;

  @HostListener('pointerdown', ['$event'])
  onPointerDown(event: PointerEvent): void {
    if (!this.open()) return;
    const list = this.listRef?.nativeElement;
    if (!list) return;
    this.dragState = { startX: event.clientX, startScroll: list.scrollLeft, moved: false };
    // NOTE: no pointer capture here — capturing on pointerdown would retarget
    // the pointerup (and thus the click) to the wrapper, breaking item clicks.
    // Capture happens in onPointerMove once a real drag (> 4px) starts.
    this.dragPointerId = event.pointerId;
  }

  @HostListener('pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    if (!this.dragState) return;
    const list = this.listRef?.nativeElement;
    if (!list) return;
    const dx = event.clientX - this.dragState.startX;
    if (Math.abs(dx) > 4) {
      this.dragState.moved = true;
      // A real drag: capture the pointer so scrolling keeps working when the
      // cursor leaves the menu.
      if (this.dragPointerId !== null) {
        try {
          this.wrapRef?.nativeElement.setPointerCapture(this.dragPointerId);
        } catch {
          /* ignore */
        }
      }
    }
    if (this.dragState.moved) {
      list.scrollLeft = this.dragState.startScroll - dx;
    }
  }

  @HostListener('pointerup')
  @HostListener('pointercancel')
  onPointerUp(): void {
    if (this.dragPointerId !== null) {
      try {
        this.wrapRef?.nativeElement.releasePointerCapture(this.dragPointerId);
      } catch {
        /* ignore */
      }
      this.dragPointerId = null;
    }
    // Keep `moved` until the click event has had a chance to fire, then reset.
    setTimeout(() => {
      this.dragState = null;
    }, 0);
  }

  /* ── keyboard ───────────────────────────────────────────────── */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    // Stands down while a modal owns the keyboard (arrow keys must reach
    // the paste textarea / the data dialog's trap — see topbar).
    if (!this.open() || this.ui.pasteModalOpen() || this.ui.dataModalOpen()) return;
    const list = this.listRef?.nativeElement;
    if (!list) return;
    const items = Array.from(list.querySelectorAll<HTMLElement>('.picker-menu-item'));
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.setOpen(false);
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        items[(currentIndex + 1 + items.length) % items.length].focus();
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        items[(currentIndex - 1 + items.length) % items.length].focus();
        break;
      case 'Home':
        event.preventDefault();
        items[0].focus();
        break;
      case 'End':
        event.preventDefault();
        items[items.length - 1].focus();
        break;
      case 'Enter':
      case ' ':
        if (currentIndex >= 0) {
          event.preventDefault();
          items[currentIndex].click();
        }
        break;
    }
  }

  /* ── outside click ──────────────────────────────────────────── */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.open()) return;
    const wrap = this.wrapRef?.nativeElement;
    if (wrap && !wrap.contains(event.target as Node)) {
      this.setOpen(false);
    }
  }
}