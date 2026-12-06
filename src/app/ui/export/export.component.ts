/**
 * Export menu — the topbar list export (REQUIREMENTS.md §3 + §6).
 *
 * A download icon button opening a small glass menu: a JSON/CSV format
 * segment plus the four swipe lists (unswiped/swiped/liked/disliked).
 * Clicking a list downloads it from the agent export endpoint — the same
 * endpoint local agents use, so user and agent get identical data.
 *
 * Follows the category/picker menu interaction pattern: outside-click and
 * Escape close it, arrows/Enter navigate, and while it is open the global
 * swipe shortcuts stand down (`UiService.exportMenuOpen`).
 */

import { Component, ElementRef, HostListener, ViewChild, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { IconComponent } from '../icons/icon.component';
import { EXPORT_LISTS, EXPORT_FORMATS, type ExportList, type ExportFormat } from '../../data/export';

@Component({
  selector: 'swipe-export',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <div class="export-wrap" #wrap>
      <button
        class="icon-btn"
        type="button"
        data-export
        #exportBtn
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="strings().exportTitle"
        [title]="strings().exportTitle"
        (click)="setOpen(!open())"
      ><swipe-icon name="download" [size]="19" /></button>

      <div class="export-menu" #menu [class.open]="open()" role="menu" [attr.aria-label]="strings().exportTitle">
        <div class="export-menu-format" role="group" [attr.aria-label]="strings().exportFormat">
          @for (f of formats; track f) {
            <button
              class="export-format-btn"
              type="button"
              [attr.tabindex]="open() ? 0 : -1"
              [class.active]="format() === f"
              [attr.aria-pressed]="format() === f"
              (click)="format.set(f)"
            >{{ f.toUpperCase() }}</button>
          }
        </div>
        @for (l of lists; track l) {
          <button class="export-option" type="button" role="menuitem" [attr.tabindex]="open() ? 0 : -1" (click)="download(l)">
            {{ listLabel(l) }}
          </button>
        }
      </div>
    </div>
  `,
  styles: [],
})
export class ExportComponent {
  @ViewChild('wrap') wrapRef?: ElementRef<HTMLElement>;
  @ViewChild('menu') menuRef?: ElementRef<HTMLElement>;
  @ViewChild('exportBtn') btnRef?: ElementRef<HTMLButtonElement>;

  readonly open = signal(false);
  readonly format = signal<ExportFormat>('json');
  readonly lists = EXPORT_LISTS;
  readonly formats = EXPORT_FORMATS;

  readonly strings = computed(() => this.data.strings());

  constructor(
    public readonly data: DataService,
    public readonly ui: UiService
  ) {}

  /** Localized label of an export list. */
  listLabel(list: ExportList): string {
    const s = this.strings();
    switch (list) {
      case 'unswiped':
        return s.exportUnswiped;
      case 'swiped':
        return s.exportSwiped;
      case 'liked':
        return s.exportLiked;
      case 'disliked':
        return s.exportDisliked;
    }
  }

  setOpen(open: boolean): void {
    this.open.set(open);
    this.ui.setExportMenuOpen(open);
    if (open) {
      // Move focus to the first list option.
      setTimeout(() => {
        const menu = this.menuRef?.nativeElement;
        menu?.querySelector<HTMLElement>('.export-option')?.focus();
      });
    } else if (this.wrapRef && this.wrapRef.nativeElement.contains(document.activeElement)) {
      this.btnRef?.nativeElement.focus();
    }
  }

  download(list: ExportList): void {
    this.setOpen(false);
    void this.data.exportList(list, this.format());
  }

  /* ── keyboard ───────────────────────────────────────────────── */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    // Stands down while the paste modal owns the keyboard (arrow keys must
    // reach its textarea — see topbar's paste entry).
    if (!this.open() || this.ui.pasteModalOpen()) return;
    const menu = this.menuRef?.nativeElement;
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('.export-option'));
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.setOpen(false);
        break;
      case 'ArrowDown':
        event.preventDefault();
        items[(currentIndex + 1 + items.length) % items.length].focus();
        break;
      case 'ArrowUp':
        event.preventDefault();
        items[(currentIndex - 1 + items.length) % items.length].focus();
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
