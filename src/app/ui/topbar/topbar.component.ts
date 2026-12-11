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

import { Component, HostBinding, computed } from '@angular/core';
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
          [style.--label-width]="expandLabelWidths['paste'] ?? '0px'"
          (mouseenter)="setExpandYield($event)"
          (mouseleave)="clearExpandYield()"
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
            [style.--label-width]="expandLabelWidths['brief'] ?? '0px'"
            (mouseenter)="setExpandYield($event)"
            (mouseleave)="clearExpandYield()"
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
          [style.--label-width]="expandLabelWidths['data'] ?? '0px'"
          (mouseenter)="setExpandYield($event)"
          (mouseleave)="clearExpandYield()"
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
          [style.--label-width]="expandLabelWidths['suggested'] ?? '0px'"
          (mouseenter)="setExpandYield($event)"
          (mouseleave)="clearExpandYield()"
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
          [style.--label-width]="expandLabelWidths['liked'] ?? '0px'"
          (mouseenter)="setExpandYield($event)"
          (mouseleave)="clearExpandYield()"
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

  /**
   * Symmetric hover growth (D96): the hovered pill swells half to each
   * side of its glyph, and the left half is taken from the progress
   * display — the bar narrows by exactly this width (the CSS yield
   * rule applies the variable while an enabled expandable button is
   * under the pointer). The growth is content-driven (every label has
   * its own width), so the component measures it on enter and hands
   * the CSS the number; nothing else needs to know the geometry.
   */
  @HostBinding('style.--topbar-yield')
  topbarYield = '0px';

  /**
   * The measured label width per pill (px), keyed by the button's
   * data attribute — the template hands it to each pill's unroll target
   * (`--label-width`), so the label grows toward its own content width
   * instead of the 7rem cap. Without this the pill would reach its final
   * width at a fraction of the unroll while the bar still yields (the
   * A→B handoff Unruhe). Entries are measured on every enter; the
   * template falls back to 0px before the first measurement (at rest
   * the base rule clips the label anyway).
   */
  readonly expandLabelWidths: Record<string, string | undefined> = {};

  readonly strings = computed(() => this.data.strings());
  readonly progressLabel = computed(() => {
    const p = this.data.progress();
    return `${p.done} / ${p.total} ${this.data.strings().progressUnit}`;
  });
  readonly progressPercent = computed(() => this.data.progress().percent);
  readonly soundTitle = computed(() =>
    this.sound.muted() ? this.strings().btnSoundOffTitle : this.strings().btnSoundOnTitle
  );

  /**
   * Measures the hovered pill's extra width and exposes half of it as
   * the yield the progress display gives up (D96). The rest width is
   * read at enter time — the morph transitions start from it, so the
   * rect still reports the circle. The measurement is capped at the
   * label cap (--expand-label-cap): the pill never grows past it, so
   * the yield must not either — a wide system font that clips the
   * label would otherwise over-yield the bar. A disabled button never
   * reaches here (the CSS gate drops the yield the moment the button
   * stands down, M7); a stale variable is harmless because the gate
   * applies it only under a live hover.
   */
  setExpandYield(event: MouseEvent): void {
    const button = event.currentTarget;
    if (!(button instanceof HTMLElement)) return;
    const label = button.querySelector<HTMLElement>('.expand-label');
    if (!label) return;
    const { paddingLeft, paddingRight } = getComputedStyle(button);
    const labelWidth = Math.min(label.scrollWidth, this.labelCapPx(button));
    // Publish the unroll target: the label grows toward its own content
    // width, in lockstep with the bar's yield (same duration + delay).
    // A pill that matches no known attribute gets no target — it would
    // read the 0px default and simply not unroll, rather than publish
    // under a junk key that no template binding reads.
    const key = this.pillKey(button);
    if (key !== undefined) {
      this.expandLabelWidths[key] = `${labelWidth.toFixed(2)}px`;
    }
    const grownWidth = parseFloat(paddingLeft) + parseFloat(paddingRight) + labelWidth;
    const halfGrowth = Math.max(0, (grownWidth - button.getBoundingClientRect().width) / 2);
    this.topbarYield = `${halfGrowth.toFixed(2)}px`;
  }

  /**
   * The pill's identity as the template keys it: the data attribute the
   * template binds `--label-width` against (paste / brief / data / the
   * panel toggle's side). The template uses `[style.--label-width]` with
   * this key, so the measurement and the target share one vocabulary.
   * Undefined for a button that matches none of them — the caller then
   * skips publishing instead of writing a junk key.
   */
  private pillKey(button: HTMLElement): string | undefined {
    if (button.hasAttribute('data-paste')) return 'paste';
    if (button.hasAttribute('data-brief')) return 'brief';
    if (button.hasAttribute('data-data')) return 'data';
    return button.dataset['panel'];
  }

  /**
   * Resolves the label cap custom property to pixels — custom
   * properties compute as written, so a rem cap is resolved against
   * the root font size. No cap set → no ceiling (natural width).
   */
  private labelCapPx(button: HTMLElement): number {
    const raw = getComputedStyle(button).getPropertyValue('--expand-label-cap').trim();
    const value = parseFloat(raw);
    if (!Number.isFinite(value)) return Number.POSITIVE_INFINITY;
    const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return raw.endsWith('rem') ? value * rootFontSize : value;
  }

  /** The pointer left the pill — the bar grows back (D96). */
  clearExpandYield(): void {
    this.topbarYield = '0px';
  }

  constructor(
    public readonly data: DataService,
    public readonly ui: UiService,
    public readonly sound: SoundService
  ) {}
}
