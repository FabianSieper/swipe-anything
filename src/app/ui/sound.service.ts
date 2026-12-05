/**
 * Sound service — the quiet hover tick borrowed from the reference site
 * (unseen.co): a soft, breathy blip (~1.4 kHz, a few tens of ms) when the
 * pointer enters a button or a panel row. Synthesized with the Web Audio
 * API — no audio files, nothing to download.
 *
 * Browser autoplay rules: the AudioContext is created lazily on the first
 * real user gesture (pointerdown/keydown) and resumed when the browser
 * suspended it; until then hovers stay silent (browsers forbid audio
 * anyway). The mute state is persisted in localStorage.
 */

import { Injectable, OnDestroy, signal } from '@angular/core';
import { getStoredSoundMuted, setStoredSoundMuted } from '../data/storage';

/** Elements that answer the hover tick: every button plus the panel rows. */
const HOVER_SELECTOR = 'button, .match-row';

/** Minimum gap (ms) between two ticks — a fast sweep must not machine-gun. */
const MIN_TICK_GAP_MS = 60;

/** The blip's centre frequency — the reference tick sits around 1.4 kHz. */
const BLIP_HZ = 1400;
/** Blip peak gain — the reference tick is deliberately barely audible. */
const BLIP_PEAK = 0.06;

@Injectable({ providedIn: 'root' })
export class SoundService implements OnDestroy {
  /** Whether hover ticks are muted (persisted). */
  readonly muted = signal<boolean>(getStoredSoundMuted());

  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastTickAt = 0;
  private lastTickEl: Element | null = null;

  private readonly onGesture = (): void => this.unlock();
  private readonly onPointerOver = (event: PointerEvent): void => this.onOver(event);
  private readonly onPointerOut = (event: PointerEvent): void => this.onOut(event);

  constructor() {
    // Capture phase: gestures and pointerovers must be seen even when a
    // component stops propagation.
    document.addEventListener('pointerdown', this.onGesture, true);
    document.addEventListener('keydown', this.onGesture, true);
    document.addEventListener('pointerover', this.onPointerOver, true);
    document.addEventListener('pointerout', this.onPointerOut, true);
  }

  ngOnDestroy(): void {
    document.removeEventListener('pointerdown', this.onGesture, true);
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
    if (this.muted() || !this.ctx || this.ctx.state !== 'running') return;
    const target = event.target instanceof Element ? event.target.closest(HOVER_SELECTOR) : null;
    if (!target || target === this.lastTickEl) return;
    const now = performance.now();
    if (now - this.lastTickAt < MIN_TICK_GAP_MS) return;
    this.lastTickEl = target;
    this.lastTickAt = now;
    this.playBlip();
  }

  /** Forgets the last element when the pointer leaves it, so re-entering ticks again. */
  private onOut(event: PointerEvent): void {
    const el = this.lastTickEl;
    if (!el) return;
    const to = event.relatedTarget;
    if (!(to instanceof Node) || !el.contains(to)) this.lastTickEl = null;
  }

  /**
   * The tick itself: a ~50 ms burst — band-passed noise for the breath plus
   * a quiet sine for the 1.4 kHz body, fast attack and a short exponential
   * tail (matching the reference blip's measured envelope).
   */
  private playBlip(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.1);
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }

    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(BLIP_PEAK, t + 0.005);
    out.gain.exponentialRampToValueAtTime(0.0004, t + 0.055);
    out.connect(ctx.destination);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = BLIP_HZ;
    band.Q.value = 1.4;
    const noiseMix = ctx.createGain();
    noiseMix.gain.value = 0.5;
    src.connect(band);
    band.connect(noiseMix);
    noiseMix.connect(out);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = BLIP_HZ;
    const oscMix = ctx.createGain();
    oscMix.gain.value = 0.5;
    osc.connect(oscMix);
    oscMix.connect(out);

    src.start(t);
    src.stop(t + 0.07);
    osc.start(t);
    osc.stop(t + 0.07);
  }
}