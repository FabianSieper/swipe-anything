/**
 * Root shell — the 3D stage plus the floating UI.
 *
 * Wires the two services together: the DataService drives all data/state and
 * the SceneService renders the architectural 3D world on the background
 * canvas. Owns the shell-level concerns: the custom cursor, global keyboard
 * shortcuts, the start-up mode-select screen, and the toast / error
 * overlay. Everything else is delegated to child components.
 */

import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from './data/data.service';
import { UiService } from './ui/ui.service';
import { SceneService } from './scene/scene.service';
import { StageComponent } from './ui/stage/stage.component';
import { TopbarComponent } from './ui/topbar/topbar.component';
import { PanelsComponent } from './ui/panels/panels.component';
import { ZoomComponent } from './ui/zoom/zoom.component';
import { PreviewComponent } from './ui/preview/preview.component';
import { ModeSelectComponent } from './ui/mode-select/mode-select.component';
import { PasteModalComponent } from './ui/paste-modal/paste-modal.component';
import { DataModalComponent } from './ui/data-modal/data-modal.component';
import { isRingSurface } from './ui/ring-surfaces';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    TopbarComponent,
    StageComponent,
    PanelsComponent,
    ZoomComponent,
    PreviewComponent,
    ModeSelectComponent,
    PasteModalComponent,
    DataModalComponent,
  ],
  template: `
    <div class="app-shell" [attr.data-category]="data.category()">
      <canvas #bgCanvas class="bg-canvas" aria-hidden="true"></canvas>
      <div class="vignette" aria-hidden="true"></div>

      <!-- Custom cursor: a thin thread with a glow (replaces the system one) -->
      <div class="cursor" #cursor aria-hidden="true"><span class="cursor-glow"></span><span class="cursor-dot"></span></div>
      <!-- Flat twin of the 3D ring: rides the cursor over every visible UI
           object except the topbar (REQUIREMENTS.md §5). The stage card
           carries its own tilted twin inside the card. -->
      <div class="cursor-ring" #cursorRing aria-hidden="true"></div>

      <!-- The shell behind a modal overlay is inert while that overlay is up
           (review 4 F-2): Tab/AT must not reach background controls — the
           reviewer switched category *behind* the still-open start dialog. -->
      <div class="app-content" [attr.inert]="shellInert() ? '' : null">
        <swipe-topbar />
        <swipe-stage #stage />
      </div>

      <swipe-panels [attr.inert]="shellInert() ? '' : null" />
      <swipe-zoom [attr.inert]="zoomHostInert() ? '' : null" />
      <swipe-preview [attr.inert]="shellInert() ? '' : null" />
      <swipe-mode-select />
      <swipe-paste-modal />
      <swipe-data-modal />

      @for (t of toasts(); track t.id) {
        <div class="toast show" role="status">{{ t.message }}</div>
      }

      @if (error(); as e) {
        @if (ui.modeSelectDismissed()) {
          <!-- The start screen survives boot errors (REQUIREMENTS §2): while
               mode-select is up it owns the session, so a broken default
               category must not block reaching a healthy one. The overlay
               only appears once the user is actually in the app. -->
          <div class="overlay show" role="alertdialog" aria-modal="true">
            <div class="overlay-card">
              <div class="emoji">🔌</div>
              <h2>{{ e.title }}</h2>
              <p class="sub">{{ e.message }}</p>
            </div>
          </div>
        }
      }
    </div>
  `,
  styles: [],
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('bgCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('cursor') cursorRef?: ElementRef<HTMLDivElement>;
  @ViewChild('cursorRing') cursorRingRef?: ElementRef<HTMLDivElement>;
  @ViewChild(StageComponent) stageRef?: StageComponent;

  readonly toasts = computed(() => this.data.toasts());
  readonly error = computed(() => this.data.error());

  /** App shell behind a modal overlay (start dialog, open zoom, paste modal, data dialog). */
  readonly shellInert = computed(
    () =>
      !this.ui.modeSelectDismissed() ||
      this.data.zoomed() ||
      this.ui.pasteModalOpen() ||
      this.ui.dataModalOpen()
  );
  /** The zoom host is inert only while the start dialog covers it. */
  readonly zoomHostInert = computed(() => !this.ui.modeSelectDismissed());

  private readonly modeEffect: ReturnType<typeof effect>;

  constructor(
    public readonly data: DataService,
    public readonly ui: UiService,
    private readonly scene: SceneService
  ) {
    // Keep the document chrome (title / lang / favicon) in sync with the mode.
    this.modeEffect = effect(() => {
      const strings = this.data.strings();
      document.title = 'swipe-anything · ' + strings.title;
      document.documentElement.lang = strings.lang;
      const glyph = encodeURIComponent(strings.emoji);
      const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (link) {
        link.href =
          "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>" +
          glyph +
          '</text></svg>';
      }
    });
  }

  ngOnInit(): void {
    // Load the persisted category's data immediately (REQUIREMENTS.md §2).
    void this.data.load();
    // One-shot: flags the how-to state when no pool has data (§2).
    void this.data.checkFirstVisit();
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (canvas) this.scene.attach(canvas);
  }

  ngOnDestroy(): void {
    this.scene.detach();
    this.modeEffect.destroy();
  }

  /* ── pointer → custom cursor ────────────────────────────────── */
  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    const cursor = this.cursorRef?.nativeElement;
    if (cursor) {
      // First real move reveals the thread cursor (it starts hidden).
      cursor.style.opacity = '1';
      cursor.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    }

    // Flat ring twin over every ring surface except the card (REQUIREMENTS
    // §5): the card carries its own tilted twin inside the card, the topbar
    // and layout wrappers keep the 3D water ring.
    const ringEl = this.cursorRingRef?.nativeElement;
    if (ringEl) {
      const el = document.elementFromPoint(event.clientX, event.clientY);
      const show = isRingSurface(el) && !el?.closest('.card.top');
      ringEl.classList.toggle('on', show);
      ringEl.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    }
  }

  /* ── global keyboard shortcuts ──────────────────────────────── */
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    // The start-up mode-select screen owns the keyboard (it is a modal dialog).
    if (!this.ui.modeSelectDismissed()) return;
    // The picker / category menus own their keys while open, and the paste
    // and data modals own the keyboard while shown (typing must not swipe;
    // arrows must not decide behind the inert shell).
    if (
      this.ui.pickerMenuOpen() ||
      this.ui.categoryMenuOpen() ||
      this.ui.pasteModalOpen() ||
      this.ui.dataModalOpen()
    )
      return;

    if (event.key === ' ' || event.code === 'Space') {
      // Space is a button/link activation key: when a *visible* interactive
      // element has focus, let the native activation happen — keyboard users
      // must be able to press the focused button (review finding). A hidden
      // leftover focus (e.g. the mode tile after the start screen closed via
      // visibility:hidden) does not count, so Space still zooms there.
      const active = document.activeElement;
      const nativeActivation =
        active instanceof HTMLElement &&
        active.matches('button, a[href], input, select, textarea, [role="button"], [tabindex]') &&
        getComputedStyle(active).visibility !== 'hidden';
      if (nativeActivation) return;
      event.preventDefault();
      this.data.toggleZoom();
      return;
    }

    if (this.data.zoomed()) {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        this.zoomSwipe('like');
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this.zoomSwipe('nope');
      } else if (event.key === 'Escape') {
        this.data.closeZoom();
      }
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.stageRef?.decide('like');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.stageRef?.decide('nope');
    } else if (event.key === 'Escape') {
      // Close the topmost overlay first: preview → panels → error.
      if (this.ui.preview()) this.ui.hidePreview();
      else if (this.ui.anyPanelOpen()) this.ui.closePanels();
      else this.data.dismissError();
    }
  }

  /** Swipe while zoomed: remember it, close, decide, re-zoom on the next card. */
  private zoomSwipe(decision: 'like' | 'nope'): void {
    const stage = this.stageRef;
    if (!stage || stage.busy()) return; // never leave `wasZoomed` stuck
    this.data.updateState((s) => ({ ...s, wasZoomed: true }));
    this.data.closeZoom();
    stage.decide(decision);
  }
}