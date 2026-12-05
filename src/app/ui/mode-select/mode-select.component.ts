/**
 * Mode-select — the full-screen start screen.
 *
 * Shown on boot over the (already loading) 3D world. The user picks a swipe
 * category from the registry (numbered entries: 🃏 MTG Cards, 👑 MTG
 * Commanders, 🎁 Gifts); picking one switches the category and dismisses the
 * screen. The saved category is pre-highlighted. Because the list is rendered
 * from `DataService.categories()`, new categories appear here automatically.
 *
 * Accessibility: a real dialog while shown (role/aria-modal, initial focus)
 * that leaves the accessibility tree once dismissed.
 */

import { AfterViewInit, Component, ElementRef, ViewChild, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import type { CategoryId, SwipeCategory } from '../../data/categories';

@Component({
  selector: 'swipe-mode-select',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div
      class="mode-select"
      [class.dismissed]="ui.modeSelectDismissed()"
      [attr.aria-hidden]="ui.modeSelectDismissed() ? 'true' : null"
      role="dialog"
      aria-modal="true"
      aria-label="swipe-anything"
    >
      <div class="mode-select-inner">
        <div class="mode-select-logo">
          <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
        </div>
        <p class="mode-select-sub">{{ strings().modeSelectSub }}</p>

        <div class="mode-select-options" #options>
          @for (cat of data.categories(); track cat.id) {
            <button
              class="mode-option"
              type="button"
              [attr.data-category]="cat.id"
              [class.active]="cat.id === data.category()"
              (click)="choose(cat.id)"
            >
              <span class="mode-option-num">0{{ $index + 1 }}</span>
              <span class="mode-option-emoji">{{ cat.emoji }}</span>
              <span class="mode-option-name">{{ catName(cat) }}</span>
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [],
})
export class ModeSelectComponent implements AfterViewInit {
  @ViewChild('options') optionsRef?: ElementRef<HTMLDivElement>;

  readonly strings = computed(() => this.data.strings());

  constructor(public readonly data: DataService, public readonly ui: UiService) {}

  ngAfterViewInit(): void {
    // Land keyboard/AT focus on the pre-highlighted option.
    const buttons = Array.from(this.optionsRef?.nativeElement.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const target = buttons.find((b) => b.classList.contains('active')) ?? buttons[0];
    target?.focus();
  }

  /** Localized display name of a category entry. */
  catName(cat: SwipeCategory): string {
    return cat.name[this.data.strings().lang] ?? cat.name['en'];
  }

  choose(id: CategoryId): void {
    void this.data.setCategory(id);
    this.ui.dismissModeSelect();
  }
}