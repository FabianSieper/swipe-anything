/**
 * Scene service — owns the Three.js scene lifecycle.
 *
 * A component attaches a canvas (`attach`); the service builds the scene,
 * runs the requestAnimationFrame loop, and wires pointer / resize /
 * visibility handling. It disposes everything on `detach` / destroy.
 *
 * Interaction:
 *   - pointer move  → camera parallax + water cursor (raycast onto the plane),
 *   - pointer down  → press into the water surface (eased),
 *   - pointer up    → release a ripple wave from the pressed point,
 *   - dragging while pressed → small trailing ripples along the path.
 *
 * Only the PRIMARY pointer is tracked: extra fingers are ignored until the
 * primary releases, and `pointercancel` / `lostpointercapture` / window blur
 * guarantee the press can never get stuck on.
 */

import { Injectable, OnDestroy } from '@angular/core';
import * as THREE from 'three';
import { createScene, updateScene, updateSceneSize, disposeScene, type SceneState } from './scene';
import { setWaterCursor, setWaterPress, triggerWaterRipple } from './cursor-water';

@Injectable({ providedIn: 'root' })
export class SceneService implements OnDestroy {
  private state: SceneState | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private lastTime = 0;

  /** The pointer id currently pressing the water (null = not pressing). */
  private activePointerId: number | null = null;
  /** Last pressed/released point in water-local coordinates (world units). */
  private pressX = 0;
  private pressY = 0;
  /** Last point a trailing ripple was emitted from (drag trail). */
  private trailX = 0;
  private trailY = 0;

  private readonly raycaster = new THREE.Raycaster();
  /** The water surface plane: y = -2  →  normal (0,1,0), constant 2. */
  private readonly waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 2);
  private readonly ndc = new THREE.Vector2();
  private readonly hitPoint = new THREE.Vector3();
  /** Scratch result of `pointerToWaterLocal` (allocation-free). */
  private hitX = 0;
  private hitY = 0;

  /* Bound handlers so they can be removed on detach. */
  private readonly handleResize = (): void => this.onResize();
  private readonly handleVisibility = (): void => this.onVisibilityChange();
  private readonly handlePointerMove = (event: PointerEvent): void => this.onPointerMove(event);
  private readonly handleCanvasDown = (event: PointerEvent): void => this.onCanvasPointerDown(event);
  private readonly handlePointerUp = (event: PointerEvent): void => this.onPointerUp(event);
  private readonly handlePointerCancel = (): void => this.releasePress(false);
  private readonly handleBlur = (): void => this.releasePress(false);

  ngOnDestroy(): void {
    this.detach();
  }

  /**
   * Builds the scene on the given canvas and starts the loop. When WebGL is
   * unavailable the canvas is hidden and the app keeps running without the
   * 3D stage (graceful degradation, like the reference template).
   */
  attach(canvas: HTMLCanvasElement): void {
    if (this.state) return;
    this.canvas = canvas;

    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;

    try {
      this.state = createScene({ canvas, width, height });
    } catch (error) {
      console.warn('swipe-anything: WebGL scene unavailable, continuing without it.', error);
      canvas.style.display = 'none';
      this.state = null;
      return;
    }

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    canvas.addEventListener('pointerdown', this.handleCanvasDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    window.addEventListener('blur', this.handleBlur);
    canvas.addEventListener('lostpointercapture', this.handlePointerCancel);

    this.lastTime = performance.now();
    this.loop();
  }

  /**
   * Stops the loop, removes listeners and releases all GPU resources.
   */
  detach(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('blur', this.handleBlur);
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.handleCanvasDown);
      this.canvas.removeEventListener('lostpointercapture', this.handlePointerCancel);
      this.canvas.style.display = '';
    }

    if (this.state) {
      disposeScene(this.state);
      this.state = null;
    }
    this.canvas = null;
    this.activePointerId = null;
  }

  /* ── loop ───────────────────────────────────────────────────── */
  private readonly loop = (): void => {
    this.rafId = requestAnimationFrame(this.loop);
    if (!this.state || document.hidden) return;

    const now = performance.now();
    // Clamp so a backgrounded tab (rAF paused) doesn't produce a huge step.
    const deltaTime = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    updateScene(this.state, deltaTime);
  };

  /* ── handlers ───────────────────────────────────────────────── */
  private onResize(): void {
    if (!this.state) return;
    updateSceneSize(this.state, window.innerWidth, window.innerHeight);
  }

  private onVisibilityChange(): void {
    // Avoid a time jump on the first frame after the tab becomes visible.
    this.lastTime = performance.now();
  }

  private onPointerMove(event: PointerEvent): void {
    if (!this.state) return;

    // Camera parallax target (normalised −1..1).
    this.state.pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
    this.state.pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;

    // Water cursor: ray the pointer onto the surface plane.
    if (this.pointerToWaterLocal(event)) {
      setWaterCursor(this.state.water, this.hitX, this.hitY);

      // Dragging while pressed trails small ripples along the path.
      if (this.activePointerId !== null) {
        const dx = this.hitX - this.trailX;
        const dy = this.hitY - this.trailY;
        if (dx * dx + dy * dy > 1.5 * 1.5) {
          triggerWaterRipple(this.state.water, this.hitX, this.hitY, 0.1);
          this.trailX = this.hitX;
          this.trailY = this.hitY;
        }
      }
    }
  }

  private onCanvasPointerDown(event: PointerEvent): void {
    if (!this.state || this.activePointerId !== null) return; // primary only
    if (!this.pointerToWaterLocal(event)) return;

    this.activePointerId = event.pointerId;
    this.pressX = this.hitX;
    this.pressY = this.hitY;
    this.trailX = this.hitX;
    this.trailY = this.hitY;
    setWaterCursor(this.state.water, this.hitX, this.hitY);
    setWaterPress(this.state.water, 1);
  }

  private onPointerUp(event: PointerEvent): void {
    if (this.activePointerId === null || event.pointerId !== this.activePointerId) return;
    this.releasePress(true);
  }

  /**
   * Ends the press: releases the ripple wave (when `emit`) and resets state.
   */
  private releasePress(emit: boolean): void {
    if (this.activePointerId === null || !this.state) {
      this.activePointerId = null;
      return;
    }
    this.activePointerId = null;
    setWaterPress(this.state.water, 0);
    if (emit) triggerWaterRipple(this.state.water, this.pressX, this.pressY, 0.35);
  }

  /**
   * Converts a pointer event to water-local coordinates (world units:
   * x = world x, y = -world z) via the scratch `hitX`/`hitY` fields, or false
   * when the ray misses the surface (pointer aimed at the sky) or lands
   * outside the square. Allocation-free — safe for high-frequency events.
   */
  private pointerToWaterLocal(event: PointerEvent): boolean {
    if (!this.state) return false;
    this.ndc.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.state.camera);
    if (!this.raycaster.ray.intersectPlane(this.waterPlane, this.hitPoint)) return false;

    const half = this.state.water.span / 2;
    const x = this.hitPoint.x;
    const y = -this.hitPoint.z;
    if (x < -half || x > half || y < -half || y > half) return false;
    this.hitX = x;
    this.hitY = y;
    return true;
  }
}