/**
 * Stage — the card stack at the centre of the app.
 *
 * Owns the swipe interaction: drag/tilt physics, the fly-off animation, the
 * like/nope badges and the action buttons — and the end-of-pool refill
 * moment: once the empty state settles, the fill dialog opens itself (D105).
 * All data + persistence is delegated to the DataService.
 *
 * Swipe choreography: the outgoing card is snapshotted into an `outgoing`
 * element that flies off in the decided direction, while the top card
 * immediately becomes the next one and rises out of the pile (a lateral
 * follow-through in the swipe direction) — as if the card that lay beneath
 * the swiped one in the deck simply took its place. The deck shows only the
 * current card: the cards behind stay hidden until the swipe makes them the
 * top card (their rise is the reveal).
 */

import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  AfterViewInit,
  effect,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService, SWIPE_MS } from '../../data/data.service';
import { SceneService } from '../../scene/scene.service';
import { UiService } from '../ui.service';
import { IconComponent } from '../icons/icon.component';
import type { SwipeItem } from '../../core/model/item';
import { itemName } from '../../core';

/** Fly-off duration (ms) — the single shared swipe timer (DataService). */
const FLY_MS = SWIPE_MS;
/** Drag distance (px) that commits a swipe. */
const SWIPE_DISTANCE = 90;
/** Flick velocity (px/s) that commits a swipe. */
const FLICK_VELOCITY = 450;

/** Everything the card face template needs — decoupled from the data model. */
interface CardFace {
  name: string;
  /** The item's own image URL (R7 Phase A: Scryfall gone, D88) — null
   *  degrades to the medallion, never to a broken-image icon. */
  image: string | null;
  desc: string;
  /** The item's price string (D86) — shown when set, where the old
   *  Scryfall price used to sit (plan step 12, N13). */
  price: string;
  tags: string[];
}

@Component({
  selector: 'swipe-stage',
  standalone: true,
  imports: [CommonModule, IconComponent],
  template: `
    <main class="stage">
      @if (showEmpty()) {
        <div class="empty">
          <h2>{{ strings().emptyTitle }}</h2>
          @if (emptySummary()) {
            <div class="empty-summary">{{ emptySummary() }}</div>
          }
          <p>{{ strings().emptyHint }}</p>
          <!-- The refill entry (D92): kept as a manual re-entry — the
               empty state opens this dialog on its own once it settles
               (D105), so this click is optional. Not a restart (N13) —
               it opens the paste dialog's append frame (REQUIREMENTS
               §3 item 6). -->
          <button class="empty-add" type="button" (click)="ui.openPasteModal('append')">
            {{ strings().emptyAddButton }}
          </button>
        </div>
      }

      <div class="stack" #stack [class.hidden]="showEmpty()">
        <!-- The outgoing card: frozen snapshot, flies off in the swipe direction. -->
        @if (outgoing(); as face) {
          <div class="card flying" [attr.data-dir]="swipeDir() ?? ''" aria-hidden="true">
            <ng-container
              [ngTemplateOutlet]="cardFace"
              [ngTemplateOutletContext]="{ $implicit: face }"
            ></ng-container>
          </div>
        }

        <div
          class="card top"
          #cardTop
          [class.entering]="entering()"
          [attr.data-dir]="swipeDir() ?? ''"
          (pointerdown)="onPointerDown($event)"
          (dragstart)="$event.preventDefault()"
        >
          <ng-container
            [ngTemplateOutlet]="cardFace"
            [ngTemplateOutletContext]="{ $implicit: topFace() }"
          ></ng-container>
          <div class="card-glare" aria-hidden="true"></div>
          <!-- The cursor ring's DOM twin: while the pointer is over the card
               the 3D ring hides behind it, so this copper circle rides the
               cursor inside the card (and inherits its tilt). -->
          <div
            class="card-ring"
            aria-hidden="true"
            [class.on]="cardRing() !== null"
            [style.left.px]="cardRing()?.x ?? 0"
            [style.top.px]="cardRing()?.y ?? 0"
          ></div>
          <div class="badge like" [style.opacity]="badgeLike()">{{ strings().badgeLike }}</div>
          <div class="badge nope" [style.opacity]="badgeNope()">{{ strings().badgeNope }}</div>
        </div>
      </div>

      <!-- The card face, shared by the top and the outgoing card. One image
           path (R7 Phase A, D88): the item's own URL when set, the medallion
           otherwise — the Scryfall art branch is gone. With a live image the
           art goes full-bleed (the image fills the card, the text rides on
           top of it — D93); the class flips back the moment the image fails,
           so the medallion fallback keeps its own layout. -->
      <ng-template #cardFace let-face>
        <div
          class="card-art gift-art"
          [class.has-image]="!!face.image && !imageFailed(face.image)"
        >
          @if (face.image; as img) {
            @if (imageFailed(img)) {
              <div class="gift-medallion" aria-hidden="true">🃏</div>
            } @else {
              <img
                class="gift-img"
                [src]="img"
                [alt]="face.name"
                draggable="false"
                referrerpolicy="no-referrer"
                (error)="markImageFailed(img)"
              />
            }
          } @else {
            <div class="gift-medallion" aria-hidden="true">🃏</div>
          }
          <div class="card-text">
            <h2 class="card-name">{{ face.name }}</h2>
            <p class="card-desc" [hidden]="!face.desc">{{ face.desc }}</p>
            @if (face.tags.length) {
              <ul class="tag-chips" aria-hidden="true">
                @for (tag of face.tags; track tag) {
                  <li>{{ tag }}</li>
                }
              </ul>
            }
          </div>
          @if (face.price) {
            <div class="gift-meta">{{ face.price }}</div>
          }
        </div>
      </ng-template>

      <div class="actions" [class.hidden]="showEmpty()">
        <button
          class="act nope"
          type="button"
          [title]="strings().btnNopeTitle"
          [attr.aria-label]="strings().btnNopeTitle"
          [disabled]="busy()"
          (click)="decide('nope')"
        ><swipe-icon name="x" [size]="24" /></button>
        <button
          class="act undo"
          type="button"
          [title]="strings().btnUndoTitle"
          [attr.aria-label]="strings().btnUndoTitle"
          [disabled]="busy()"
          (click)="undo()"
        ><swipe-icon name="undo" [size]="22" /></button>
        <button
          class="act like"
          type="button"
          [title]="strings().btnLikeTitle"
          [attr.aria-label]="strings().btnLikeTitle"
          [disabled]="busy()"
          (click)="decide('like')"
        ><swipe-icon name="heart" [size]="24" /></button>
      </div>
    </main>
  `,
  styles: [],
})
export class StageComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('stack') stackRef?: ElementRef<HTMLElement>;
  @ViewChild('cardTop') cardTopRef?: ElementRef<HTMLElement>;

  /** The card currently shown (updates immediately on a swipe). */
  readonly displayed = signal<SwipeItem | null>(null);
  readonly flying = signal(false);
  /** True while the incoming card rises out of the pile. */
  readonly entering = signal(false);
  readonly swipeDir = signal<'like' | 'nope' | null>(null);
  /** Frozen face of the card that is flying off (null when idle). */
  readonly outgoing = signal<CardFace | null>(null);

  readonly badgeLike = signal(0);
  readonly badgeNope = signal(0);

  /** Local (card px) position of the hover ring while the pointer is over
   *  the card; null hides it. */
  readonly cardRing = signal<{ x: number; y: number } | null>(null);

  /* Item images arrive as third-party URLs (paste import, D58/D88): a blocked
     http image (mixed content) or a dead link must degrade to the
     medallion, never to the browser's broken-image icon. `no-referrer` on
     the img limits the tracking surface (design §2.6). */
  private readonly _failedImages = signal<ReadonlySet<string>>(new Set());

  imageFailed(url: string): boolean {
    return this._failedImages().has(url);
  }

  markImageFailed(url: string): void {
    this._failedImages.update((failed) => new Set(failed).add(url));
  }

  readonly strings = computed(() => this.data.strings());
  readonly busy = computed(() => this.data.animating() || this.flying());
  readonly showEmpty = computed(() => !this.data.loading() && this.data.isEmpty());

  readonly emptySummary = computed(() => this.data.emptySummary());

  /** The face the top card renders right now. */
  readonly topFace = computed<CardFace>(() => {
    const card = this.displayed();
    const cardTags = card?.tags;
    return {
      name: card ? itemName(card) : '',
      // The item's own image URL (R7 Phase A, D88) — the only image path.
      image: card?.image ?? null,
      desc: card?.description ?? '',
      // The item's price (D86) — shown when set (plan step 12, N13).
      price: card?.price ?? '',
      tags: Array.isArray(cardTags) ? cardTags : [],
    };
  });

  private drag: { startX: number; startY: number; startT: number; dx: number } | null = null;
  private flyTimer: ReturnType<typeof setTimeout> | null = null;
  /** The pending end-of-pool auto-open timer (D105); null when idle. */
  private emptyFillTimer: ReturnType<typeof setTimeout> | null = null;
  /** Edge tracking for the auto-open effect (D105): the previous wanted value. */
  private emptyFillWanted = false;

  constructor(
    public readonly data: DataService,
    private readonly scene: SceneService,
    public readonly ui: UiService
  ) {
    // The top card always shows the current card — the outgoing card keeps
    // its own frozen snapshot while the old one flies off.
    effect(() => {
      this.displayed.set(this.data.currentCard());
    });

    // End-of-pool auto-open (D105): the empty state IS the refill moment —
    // once it settles, the fill dialog opens itself and the "Add more"
    // click becomes optional. The window is one fly-off (FLY_MS) so the
    // summary ("X liked · Y rejected") is readable before the modal lands,
    // and every guard is re-checked at fire time: the busy gate holds
    // through the last fly-off (a paste inside it would hit K2.5), and
    // either modal may already be open. The data dialog counts as cover —
    // closing it re-arms the open (a delete-drain detour ends back at the
    // empty state); the paste dialog does NOT re-arm: closing it without
    // adding must not pop it back up.
    effect(() => {
      const wanted =
        this.showEmpty() && this.ui.modeSelectDismissed() && !this.ui.dataModalOpen();
      if (wanted === this.emptyFillWanted) return;
      this.emptyFillWanted = wanted;
      if (this.emptyFillTimer) {
        clearTimeout(this.emptyFillTimer);
        this.emptyFillTimer = null;
      }
      if (!wanted) return;
      this.emptyFillTimer = setTimeout(() => {
        this.emptyFillTimer = null;
        // Guards again at fire time (the summary window above).
        if (!this.showEmpty() || this.ui.pasteModalOpen() || this.ui.dataModalOpen()) return;
        this.ui.openPasteModal('append');
      }, FLY_MS);
    });
  }

  ngOnInit(): void {
    window.addEventListener('pointermove', this.onWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerCancel);
    // Leaving the window drops the hover ring (no further pointermove follows).
    document.addEventListener('pointerleave', this.onWindowPointerLeave);
  }

  ngAfterViewInit(): void {
    // Hand the top card to the scene: the water's card reflection mirrors
    // its on-screen rectangle each frame (see SceneService).
    this.scene.setCardElement(this.cardTopRef?.nativeElement ?? null);
  }

  ngOnDestroy(): void {
    this.scene.setCardElement(null);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('pointercancel', this.onWindowPointerCancel);
    document.removeEventListener('pointerleave', this.onWindowPointerLeave);
    if (this.flyTimer) clearTimeout(this.flyTimer);
    if (this.emptyFillTimer) clearTimeout(this.emptyFillTimer);
  }

  /* ── swipe ──────────────────────────────────────────────────── */
  decide(decision: 'like' | 'nope'): void {
    if (this.busy() || this.showEmpty()) return;
    if (!this.data.currentCard()) return;

    // Freeze the outgoing face, then let the data advance: the top card
    // becomes the next one and rises out of the pile while the snapshot
    // flies off in the decided direction.
    this.cardRing.set(null);
    this.outgoing.set(this.topFace());
    this.flying.set(true);
    this.entering.set(true);
    this.swipeDir.set(decision);
    this.data.decide(decision);

    if (this.flyTimer) clearTimeout(this.flyTimer);
    this.flyTimer = setTimeout(() => {
      this.flyTimer = null;
      this.flying.set(false);
      this.entering.set(false);
      this.outgoing.set(null);
      this.swipeDir.set(null);
      this.badgeLike.set(0);
      this.badgeNope.set(0);
      this.resetCardTransform();
    }, FLY_MS);
  }

  undo(): void {
    if (this.data.animating()) return;
    this.data.undo();
  }

  /* ── drag + tilt ────────────────────────────────────────────── */
  onPointerDown(event: PointerEvent): void {
    // Only the primary pointer drives the drag — a second finger must not
    // hijack an in-flight gesture (the scene layer is primary-only too).
    if (!event.isPrimary) return;
    if (this.data.animating() || this.flying() || this.showEmpty()) return;
    this.cardRing.set(null);
    this.drag = { startX: event.clientX, startY: event.clientY, startT: performance.now(), dx: 0 };
    const el = this.cardTopRef?.nativeElement;
    if (el) {
      el.classList.add('dragging');
      el.style.transition = 'none';
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    }
  }

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    if (this.drag) {
      this.drag.dx = event.clientX - this.drag.startX;
      this.applyDragTransform(this.drag.dx);
      this.badgeLike.set(this.drag.dx > 24 ? Math.min(1, (this.drag.dx - 24) / 60) : 0);
      this.badgeNope.set(this.drag.dx < -24 ? Math.min(1, (-this.drag.dx - 24) / 60) : 0);
      return;
    }
    // Idle tilt: the card leans towards the pointer while it is over the card.
    if (this.data.animating() || this.flying()) return;
    const stack = this.stackRef?.nativeElement;
    if (!stack) return;
    const rect = stack.getBoundingClientRect();
    const over =
      event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!over) {
      this.cardRing.set(null);
      // The tilt lives while the pointer is over the card: ease card and
      // ghost deck back to flat instead of freezing them at the last angle.
      this.resetStackTilt();
      return;
    }
    this.applyTilt(event.clientX, event.clientY, rect);
    // The card fills the stack exactly (inset: 0), so stack-local coords are
    // card-local coords — the ring rides the cursor inside the card.
    this.cardRing.set({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  private readonly onWindowPointerLeave = (): void => {
    this.cardRing.set(null);
    this.resetStackTilt();
  };

  private readonly onWindowPointerUp = (): void => {
    if (!this.drag) return;
    const dx = this.drag.dx;
    const dt = (performance.now() - this.drag.startT) / 1000;
    const velocity = dt > 0 ? dx / dt : 0;

    if (Math.abs(dx) >= SWIPE_DISTANCE || Math.abs(velocity) >= FLICK_VELOCITY) {
      this.endDrag(false);
      const decision = dx >= 0 || velocity > 0 ? 'like' : 'nope';
      setTimeout(() => this.decide(decision), 160);
    } else {
      this.endDrag(true); // snap back
    }
  };

  /**
   * A canceled gesture (system interruption, browser takeover) snaps the card
   * back — it must never become a persisted decision (review finding).
   */
  private readonly onWindowPointerCancel = (): void => {
    if (this.drag) this.endDrag(true);
  };

  /** Ends the drag; `snap` eases the card and badges back to rest. */
  private endDrag(snap: boolean): void {
    const el = this.cardTopRef?.nativeElement;
    if (el) {
      el.classList.remove('dragging');
      if (snap) {
        el.style.transition = 'transform 0.32s cubic-bezier(0.2, 0.8, 0.3, 1)';
        el.style.setProperty('--tx', '0px');
        el.style.setProperty('--rot', '0deg');
      }
    }
    this.drag = null;
    if (snap) {
      this.badgeLike.set(0);
      this.badgeNope.set(0);
    }
  }

  private applyDragTransform(dx: number): void {
    const el = this.cardTopRef?.nativeElement;
    if (!el) return;
    el.style.transition = 'none';
    el.style.setProperty('--tx', dx + 'px');
    el.style.setProperty('--rot', dx / 18 + 'deg');
    this.resetStackTilt();
  }

  private applyTilt(clientX: number, clientY: number, rect: DOMRect): void {
    const el = this.cardTopRef?.nativeElement;
    if (!el) return;
    const dx = (clientX - (rect.left + rect.width / 2)) / rect.width;
    const dy = (clientY - (rect.top + rect.height / 2)) / rect.height;
    // The card's face turns towards the cursor: the edge nearest the pointer
    // tips away from the viewer — vertically mirrored so up/down behaves
    // exactly like left/right (point right → right edge back, point up →
    // top edge back).
    const rx = Math.max(-12, Math.min(12, -dy * 14));
    const ry = Math.max(-16, Math.min(16, dx * 20));
    // --rx/--ry ride on the stack, not the card: the ghost deck below
    // inherits the same tilt and leans with the card. A ghost that stayed
    // flat while the card tilted peeked out below the receding edge as a
    // white, translucent "another card behind" rim.
    const stack = this.stackRef?.nativeElement;
    if (stack) {
      stack.style.setProperty('--rx', rx.toFixed(2) + 'deg');
      stack.style.setProperty('--ry', ry.toFixed(2) + 'deg');
    }
    const px = ((clientX - rect.left) / rect.width) * 100;
    const py = ((clientY - rect.top) / rect.height) * 100;
    el.style.setProperty('--mx', Math.max(0, Math.min(100, px)).toFixed(1) + '%');
    el.style.setProperty('--my', Math.max(0, Math.min(100, py)).toFixed(1) + '%');
  }

  private resetCardTransform(): void {
    const el = this.cardTopRef?.nativeElement;
    if (!el) return;
    el.style.transition = '';
    el.style.setProperty('--tx', '0px');
    el.style.setProperty('--rot', '0deg');
    this.resetStackTilt();
    el.style.opacity = '1';
  }

  /** Eases the stack tilt — card and ghost deck — back to flat. */
  private resetStackTilt(): void {
    const stack = this.stackRef?.nativeElement;
    if (!stack) return;
    stack.style.setProperty('--rx', '0deg');
    stack.style.setProperty('--ry', '0deg');
  }
}