/**
 * Root shell — the 3D stage plus the floating UI.
 *
 * Wires the two services together: the DataService drives all data/state and
 * the SceneService renders the architectural 3D world on the background
 * canvas. Owns the shell-level concerns: the custom cursor, global keyboard
 * shortcuts, the start-up mode-select screen, and the toast / hint / error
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
  ],
  template: `
    <div class="app-shell" [attr.data-category]="data.category()">
      <canvas #bgCanvas class="bg-canvas" aria-hidden="true"></canvas>
      <div class="vignette" aria-hidden="true"></div>

      <!-- Custom cursor: a thin thread with a glow (replaces the system one) -->
      <div class="cursor" #cursor aria-hidden="true"><span class="cursor-glow"></span><span class="cursor-dot"></span></div>

      <div class="app-content">
        <swipe-topbar />
        <swipe-stage #stage />
      </div>

      <swipe-panels />
      <swipe-zoom />
      <swipe-preview />
      <swipe-mode-select />

      @for (t of toasts(); track t.id) {
        <div class="toast show" role="status">{{ t.message }}</div>
      }

      <div class="hint">{{ data.strings().hint }}</div>

      @if (error(); as e) {
        <div class="overlay show" role="alertdialog" aria-modal="true">
          <div class="overlay-card">
            <div class="emoji">🔌</div>
            <h2>{{ e.title }}</h2>
            <p class="sub">{{ e.message }}</p>
          </div>
        </div>
      }
    </div>
  `,
  styles: [],
})
export class AppComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('bgCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('cursor') cursorRef?: ElementRef<HTMLDivElement>;
  @ViewChild(StageComponent) stageRef?: StageComponent;

  readonly toasts = computed(() => this.data.toasts());
  readonly error = computed(() => this.data.error());

  /* rAF-throttled pointer (keeps the typography effect from firing per move) */
  private pointerRaf = 0;
  private pendingPointer: { x: number; y: number } | null = null;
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
    // Load the persisted mode's data immediately (todo §4.5.5).
    void this.data.load();
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (canvas) this.scene.attach(canvas);
  }

  ngOnDestroy(): void {
    this.scene.detach();
    this.modeEffect.destroy();
    if (this.pointerRaf) cancelAnimationFrame(this.pointerRaf);
  }

  /* ── pointer → custom cursor + reactive typography ──────────── */
  @HostListener('window:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    const cursor = this.cursorRef?.nativeElement;
    if (cursor) {
      // First real move reveals the thread cursor (it starts hidden).
      cursor.style.opacity = '1';
      cursor.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    }
    this.pendingPointer = {
      x: event.clientX / window.innerWidth,
      y: event.clientY / window.innerHeight,
    };
    if (!this.pointerRaf) {
      this.pointerRaf = requestAnimationFrame(() => {
        this.pointerRaf = 0;
        if (this.pendingPointer) this.ui.setPointer(this.pendingPointer.x, this.pendingPointer.y);
      });
    }
  }

  /* ── global keyboard shortcuts ──────────────────────────────── */
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    // The start-up mode-select screen owns the keyboard (it is a modal dialog).
    if (!this.ui.modeSelectDismissed()) return;
    // The picker / category menus own their keys while open.
    if (this.ui.pickerMenuOpen() || this.ui.categoryMenuOpen()) return;

    if (event.key === ' ' || event.code === 'Space') {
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