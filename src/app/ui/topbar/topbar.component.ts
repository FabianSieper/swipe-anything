/**
 * Topbar — the thin floating bar above the 3D world.
 *
 * Logo (two fonts: "swipe" in Playfair italic + "anything" in Archivo), the
 * progress bar, the group picker and the panel toggle buttons with their
 * counters plus the hover-sound mute.
 *
 * R7 (D86): the category switch is gone with the categories — a group is a
 * free-form key, and the picker (when more than one group carries data) is
 * the only switch. The strings are the single English table (D89).
 */

import { Component, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data/data.service';
import { UiService } from '../ui.service';
import { SoundService } from '../sound.service';
import { PickerComponent } from '../picker/picker.component';
import { IconComponent } from '../icons/icon.component';
import { PASTE, DELETE } from '../../i18n/strings';

@Component({
  selector: 'swipe-topbar',
  standalone: true,
  imports: [CommonModule, PickerComponent, IconComponent],
  template: `
    <header class="topbar">
      <div class="logo" aria-label="swipe-anything">
        <span class="logo-swipe">swipe</span><span class="logo-anything">anything</span>
      </div>

      <div class="progress-wrap">
        <div class="progress-label" aria-hidden="true">{{ progressLabel() }}</div>
        <div
          class="progress-bar"
          role="progressbar"
          [attr.aria-valuenow]="progressPercent()"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-label]="strings().progressAria"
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
             §6 item 4). The plus glyph is the universal add symbol
             (D93) — the button's job is adding, not file handling. -->
        <button
          class="icon-btn icon-btn-expand"
          type="button"
          data-paste
          [title]="paste.buttonTitle"
          [attr.aria-label]="paste.buttonTitle"
          (click)="ui.openPasteModal('append')"
        >
          <span class="expand-icon"><swipe-icon name="plus" [size]="19" /></span>
          <span class="expand-label" aria-hidden="true">{{ strings().btnAddLabel }}</span>
        </button>

        <!-- Agent brief (R2b, design §3.4): the read-back entry next to
             the paste button — one click copies the active group's
             self-contained contract-4 document (§6 item 5). The title
             names the action first and carries the privacy note (D59);
             busy disables it (M7); without an active key there is no
             brief entry (the start card carries none, §3 item 15). -->
        @if (data.currentKey()) {
          <button
            class="icon-btn icon-btn-expand"
            type="button"
            data-brief
            [title]="strings().briefTitle"
            [attr.aria-label]="strings().briefTitle"
            [disabled]="data.loading() || data.animating()"
            (click)="data.copyBrief()"
          >
            <span class="expand-icon"><swipe-icon name="share" [size]="19" /></span>
            <span class="expand-label" aria-hidden="true">{{ strings().btnExportLabel }}</span>
          </button>
        }

        <!-- Data dialog (D16/D85): the delete surface next to the fill
             entries — the modal it opens owns the keyboard while shown
             (paste-modal pattern). Busy disables it like the brief button
             (M7): a delete mid-fly-off would race the decision — the
             service refuses it too (K2.5), the disabled state just keeps
             the user from clicking into that. -->
        <button
          class="icon-btn icon-btn-expand"
          type="button"
          data-data
          [title]="deleteDialog.buttonTitle"
          [attr.aria-label]="deleteDialog.buttonTitle"
          [disabled]="data.loading() || data.animating()"
          (click)="ui.openDataModal()"
        >
          <span class="expand-icon"><swipe-icon name="trash" [size]="19" /></span>
          <span class="expand-label" aria-hidden="true">{{ strings().btnDeleteLabel }}</span>
        </button>

        <button
          class="icon-btn icon-btn-expand"
          type="button"
          data-panel="suggested"
          [title]="strings().btnSuggestedTitle"
          [attr.aria-label]="strings().btnSuggestedTitle"
          (click)="ui.toggleSuggestedPanel()"
        >
          <span class="expand-icon"><swipe-icon name="history" [size]="19" /></span>
          <span class="expand-label" aria-hidden="true">{{ strings().btnSwipedLabel }}</span>
          <span class="badge-count" [hidden]="data.suggestedCount() === 0">{{ data.suggestedCount() }}</span>
        </button>

        <button
          class="icon-btn icon-btn-expand"
          type="button"
          data-panel="liked"
          [title]="strings().btnMatchesTitle"
          [attr.aria-label]="strings().btnMatchesTitle"
          (click)="ui.toggleLikedPanel()"
        >
          <span class="expand-icon"><swipe-icon name="heart" [size]="19" /></span>
          <span class="expand-label" aria-hidden="true">{{ strings().btnLikedLabel }}</span>
          <span class="badge-count" [hidden]="data.likedCount() === 0">{{ data.likedCount() }}</span>
        </button>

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
  /** The paste dialog's strings (D89: one English table). */
  readonly paste = PASTE;
  /** The data dialog's strings (D89: one English table). */
  readonly deleteDialog = DELETE;

  readonly strings = computed(() => this.data.strings());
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
}
