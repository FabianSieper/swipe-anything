/**
 * Sound service — the quiet hover tick borrowed from the reference site
 * (unseen.co): a ~10 ms white-noise tick when the pointer enters a
 * clickable item (see HOVER_SELECTOR). The timbre is measured from the
 * reference's audio sprite and reproduced with the Web Audio API
 * (hover-tick.ts) — no audio files, nothing copyrighted shipped.
 *
 * Browser autoplay rules: the AudioContext is created lazily on the first
 * real user gesture (pointerdown/keydown) and resumed when the browser
 * suspended it; until then hovers stay silent (browsers forbid audio
 * anyway). Ticks are rate-limited, deduplicated per element, and suppressed
 * while the pointer is held down (dragging must stay silent). The mute
 * state is persisted in localStorage.
 */

import { Injectable, OnDestroy, signal } from '@angular/core';
import { buildHoverTick, tickNoiseBuffer } from './hover-tick';
import { getStoredSoundMuted, setStoredSoundMuted } from '../data/storage';

/** Elements that answer the hover tick: every button, the panel rows, and
 *  the Ask-ChatGPT anchors (D98) — the two jump anchors carry their own
 *  ghost styling, so they are listed by class rather than tagged `.btn`. */
const HOVER_SELECTOR = 'button, a.btn, a.howto-ask-chatgpt, a.panel-foot-ask, .match-row';

/** Minimum gap (ms) between two ticks — a fast sweep must not machine-gun. */
const MIN_TICK_GAP_MS = 60;

@Injectable({ providedIn: 'root' })
export class SoundService implements OnDestroy {
  /** Whether hover ticks are muted (persisted). */
  readonly muted = signal<boolean>(getStoredSoundMuted());

  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastTickAt = 0;
  private lastTickEl: Element | null = null;
  private pointerHeld = false;
  /** Ticks are ignored until this timestamp — a drag release re-fires
   *  boundary pointerovers over whatever sits under the cursor, and a drag
   *  must not end in a tick. */
  private releaseGuardUntil = 0;

  private readonly onGesture = (): void => this.unlock();
  private readonly onPointerDown = (): void => {
    this.pointerHeld = true;
    this.unlock();
  };
  private readonly onPointerUp = (): void => {
    this.pointerHeld = false;
    this.releaseGuardUntil = performance.now() + 150;
  };
  private readonly onPointerOver = (event: PointerEvent): void => this.onOver(event);
  private readonly onPointerOut = (event: PointerEvent): void => this.onOut(event);

  constructor() {
    // Capture phase: gestures and pointerovers must be seen even when a
    // component stops propagation.
    document.addEventListener('pointerdown', this.onPointerDown, true);
    document.addEventListener('pointerup', this.onPointerUp, true);
    document.addEventListener('pointercancel', this.onPointerUp, true);
    document.addEventListener('keydown', this.onGesture, true);
    document.addEventListener('pointerover', this.onPointerOver, true);
    document.addEventListener('pointerout', this.onPointerOut, true);
  }

  ngOnDestroy(): void {
    document.removeEventListener('pointerdown', this.onPointerDown, true);
    document.removeEventListener('pointerup', this.onPointerUp, true);
    document.removeEventListener('pointercancel', this.onPointerUp, true);
    document.removeEventListener('keydown', this.onGesture, true);
    document.removeEventListener('pointerover', this.onPointerOver, true);
    document.removeEventListener('pointerout', this.onPointerOut, true);
  }

  /** Creates (or resumes) the AudioContext — only works inside a gesture. */
  unlock(): void {
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMuted(): void {
    const next = !this.muted();
    this.muted.set(next);
    setStoredSoundMuted(next);
  }

  private onOver(event: PointerEvent): void {
    if (this.muted() || this.pointerHeld) return;
    if (performance.now() < this.releaseGuardUntil) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const target = event.target instanceof Element ? event.target.closest(HOVER_SELECTOR) : null;
    if (!target || target === this.lastTickEl) return;
    const now = performance.now();
    if (now - this.lastTickAt < MIN_TICK_GAP_MS) return;
    this.lastTickEl = target;
    this.lastTickAt = now;
    this.playTick();
  }

  /** Forgets the last element when the pointer leaves it, so re-entering ticks again. */
  private onOut(event: PointerEvent): void {
    const el = this.lastTickEl;
    if (!el) return;
    const to = event.relatedTarget;
    if (!(to instanceof Node) || !el.contains(to)) this.lastTickEl = null;
  }

  private playTick(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.noiseBuffer) this.noiseBuffer = tickNoiseBuffer(ctx);
    buildHoverTick(ctx, this.noiseBuffer, ctx.destination, ctx.currentTime);
  }
}