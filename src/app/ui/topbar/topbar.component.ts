/**
 * Topbar — the thin floating bar above the 3D world.
 *
 * Logo (two fonts: "swipe" in Playfair italic + "anything" in Archivo), the
 * category switch (a glass pill that opens a menu listing every swipe
 * category from the registry), the progress bar, the deck/person picker and
 * the panel toggle buttons with their counters plus the hover-sound mute.
 *
 * The category menu follows the picker's interaction pattern: outside-click
 * and Escape close it, arrows/Enter navigate, and while it is open the
 * global swipe shortcuts stand down (`UiService.categoryMenuOpen`).
 */

import { Component, ElementRef, HostListener, ViewChild, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { SoundService } from '../sound.service';
import { PickerComponent } from '../picker/picker.component';
import { IconComponent } from '../icons/icon.component';
import { pasteForLang, deleteForLang } from '../../i18n/strings';
import type { CategoryId, SwipeCategory } from '../../data/categories';

@Component({
  selector: 'swipe-topbar',
  standalone: true,
  imports: [CommonModule, PickerComponent, IconComponent],
  template: `
    <header class="topbar">
      <div class="logo" aria-label="swipe-anything">
        <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
      </div>

      <div class="category-switch" #catWrap>
        <button
          class="category-btn"
          type="button"
          #catBtn
          aria-haspopup="menu"
          [attr.aria-expanded]="open()"
          [attr.aria-label]="strings().categoryLabel"
          [title]="strings().categoryLabel"
          (click)="setOpen(!open())"
        >
          <span class="category-emoji">{{ category().emoji }}</span>
          <span class="category-name">{{ categoryName() }}</span>
          <svg class="category-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>

        <div class="category-menu" #catMenu [class.open]="open()" role="menu" [attr.aria-label]="strings().categoryLabel">
          @for (cat of data.categories(); track cat.id) {
            <button
              class="category-option"
              type="button"
              role="menuitem"
              [class.active]="cat.id === category().id"
              [attr.aria-selected]="cat.id === category().id"
              [attr.data-category]="cat.id"
              [attr.tabindex]="open() ? 0 : -1"
              (click)="choose(cat.id)"
            >
              <span class="category-option-num">0{{ $index + 1 }}</span>
              <span class="category-emoji">{{ cat.emoji }}</span>
              <span class="category-option-name">{{ catName(cat) }}</span>
              @if (cat.id === category().id) {
                <span class="category-option-check" aria-hidden="true">✓</span>
              }
            </button>
          }
        </div>
      </div>

      <div class="progress-wrap">
        <div class="progress-label" aria-hidden="true">{{ progressLabel() }}</div>
        <div
          class="progress-bar"
          role="progressbar"
          [attr.aria-valuenow]="progressPercent()"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-label]="strings().progressUnit"
        >
          <div class="progress-fill" [style.width]="progressPercent() + '%'"></div>
        </div>
      </div>

      <div class="topbar-actions">
        @if (data.pickerVisible()) {
          <swipe-picker />
        }

        <!-- Paste entry (D65): opens the append frame — the picker's
             «new group» entry opens the create-group one (D80c). The
             modal it opens owns the keyboard while shown (REQUIREMENTS
             §6 item 4). -->
        <button
          class="icon-btn"
          type="button"
          data-paste
          [title]="pasteStrings().buttonTitle"
          [attr.aria-label]="pasteStrings().buttonTitle"
          (click)="ui.openPasteModal('append')"
        ><swipe-icon name="paste" [size]="19" /></button>

        <!-- Agenten-Brief (R2b, design §3.4): the read-back entry next to
             the paste button — one click copies the active key's
             self-contained contract-3 document (§6 item 5). The title is
             the privacy note (D59); busy disables it (M7); without an
             active key there is no brief entry (the start card carries
             none, §3 item 15). -->
        @if (data.currentKey()) {
          <button
            class="icon-btn"
            type="button"
            data-brief
            [title]="strings().briefTitle"
            [attr.aria-label]="strings().briefTitle"
            [disabled]="data.loading() || data.animating()"
            (click)="data.copyBrief()"
          ><swipe-icon name="copy" [size]="19" /></button>
        }

        <!-- Data dialog (D16/D85): the delete surface next to the fill
             entries — the modal it opens owns the keyboard while shown
             (paste-modal pattern). Category-scoped → the category's
             language (like the brief entry above). Busy disables it like
             the brief button (M7): a delete mid-fly-off would race the
             decision — the service refuses it too (K2.5), the disabled
             state just keeps the user from clicking into that. -->
        <button
          class="icon-btn"
          type="button"
          data-data
          [title]="deleteStrings().buttonTitle"
          [attr.aria-label]="deleteStrings().buttonTitle"
          [disabled]="data.loading() || data.animating()"
          (click)="ui.openDataModal()"
        ><swipe-icon name="trash" [size]="19" /></button>

        <button
          class="icon-btn"
          type="button"
          data-panel="suggested"
          [title]="strings().btnSuggestedTitle"
          [attr.aria-label]="strings().btnSuggestedTitle"
          (click)="ui.toggleSuggestedPanel()"
        ><swipe-icon name="ban" [size]="19" /><span class="badge-count" [hidden]="data.suggestedCount() === 0">{{ data.suggestedCount() }}</span></button>

        <button
          class="icon-btn"
          type="button"
          data-panel="liked"
          [title]="strings().btnMatchesTitle"
          [attr.aria-label]="strings().btnMatchesTitle"
          (click)="ui.toggleLikedPanel()"
        ><swipe-icon name="heart" [size]="19" /><span class="badge-count" [hidden]="data.likedCount() === 0">{{ data.likedCount() }}</span></button>

        <button
          class="icon-btn"
          type="button"
          data-sound
          [title]="soundTitle()"
          [attr.aria-label]="soundTitle()"
          [attr.aria-pressed]="!sound.muted()"
          (click)="sound.toggleMuted()"
        ><swipe-icon [name]="sound.muted() ? 'sound-off' : 'sound'" [size]="19" /></button>
      </div>
    </header>
  `,
  styles: [],
})
export class TopbarComponent {
  @ViewChild('catWrap') catWrapRef?: ElementRef<HTMLElement>;
  @ViewChild('catBtn') catBtnRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('catMenu') catMenuRef?: ElementRef<HTMLElement>;

  readonly open = signal(false);
  readonly strings = computed(() => this.data.strings());
  /** The paste entry is family-independent → browser language (like the modal). */
  readonly pasteStrings = computed(() =>
    pasteForLang(typeof navigator === 'object' ? navigator.language : undefined)
  );
  /** The data dialog operates inside a category → its language (D16). */
  readonly deleteStrings = computed(() => deleteForLang(this.data.strings().lang));
  readonly category = computed(() => this.data.activeCategory());
  readonly categoryName = computed(() => this.catName(this.category()));
  readonly progressLabel = computed(() => {
    const p = this.data.progress();
    return `${p.done} / ${p.total} ${this.data.strings().progressUnit}`;
  });
  readonly progressPercent = computed(() => this.data.progress().percent);
  readonly soundTitle = computed(() =>
    this.sound.muted() ? this.strings().btnSoundOffTitle : this.strings().btnSoundOnTitle
  );

  constructor(
    public readonly data: DataService,
    public readonly ui: UiService,
    public readonly sound: SoundService
  ) {}

  /** Localized display name of a category entry. */
  catName(cat: SwipeCategory): string {
    return cat.name[this.data.strings().lang] ?? cat.name['en'];
  }

  choose(id: CategoryId): void {
    this.setOpen(false);
    void this.data.setCategory(id);
  }

  setOpen(open: boolean): void {
    this.open.set(open);
    this.ui.setCategoryMenuOpen(open);
    if (open) {
      // Move focus to the selected (or first) option.
      setTimeout(() => {
        const menu = this.catMenuRef?.nativeElement;
        if (!menu) return;
        const target = menu.querySelector<HTMLElement>('.category-option.active') ??
          menu.querySelector<HTMLElement>('.category-option');
        target?.focus();
      });
    } else if (this.catWrapRef && this.catWrapRef.nativeElement.contains(document.activeElement)) {
      this.catBtnRef?.nativeElement.focus();
    }
  }

  /* ── keyboard ───────────────────────────────────────────────── */
  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    // Stands down while a modal owns the keyboard — otherwise the
    // menu's arrow-key preventDefault would kill the caret keys in the
    // paste textarea (keyboard users can Tab from here into the modal's
    // trigger), and the data dialog would lose its Tab trap.
    if (!this.open() || this.ui.pasteModalOpen() || this.ui.dataModalOpen()) return;
    const menu = this.catMenuRef?.nativeElement;
    if (!menu) return;
    const items = Array.from(menu.querySelectorAll<HTMLElement>('.category-option'));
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
    const wrap = this.catWrapRef?.nativeElement;
    if (wrap && !wrap.contains(event.target as Node)) {
      this.setOpen(false);
    }
  }
}