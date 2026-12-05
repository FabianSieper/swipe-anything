/**
 * Scene service — owns the Three.js scene lifecycle.
 *
 * A component attaches a canvas (`attach`); the service builds the scene,
 * runs the requestAnimationFrame loop, and wires pointer / resize /
 * visibility handling. It disposes everything on `detach` / destroy.
 *
 * Interaction:
 *   - pointer move  → camera parallax; a copper ring lies on whatever 3D
 *     surface is under the pointer (gallery slab or water, oriented along
 *     the surface normal — hidden over the sky), the water cursor follows,
 *     and slow ripples trail the pointer even without pressing,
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
import { placeCursorRing, setCursorRingVisible } from './cursor-ring';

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
  /** Last point a trailing ripple was emitted from (hover/drag trail). */
  private trailX = 0;
  private trailY = 0;
  /** False when the trail point is stale (pointer left the water) — the next
   *  water hit re-seeds the trail instead of emitting a jump ripple. */
  private trailValid = false;
  /** Timestamp of the last trail ripple — rate-limited so a fast sweep over
   *  the shallow-angled water cannot outrun the ring buffer. */
  private lastTrailAt = 0;
  /** Last trail ripple position in SCREEN space (px). Spacing is measured on
   *  screen, not in world units: at shallow viewing angles a world-space
   *  threshold collapses (hundreds of px ≈ a couple of world units), while
   *  screen spacing keeps the wake visually uniform at every depth. */
  private trailSX = 0;
  private trailSY = 0;

  private readonly raycaster = new THREE.Raycaster();
  /** The water surface plane: y = -2  →  normal (0,1,0), constant 2. */
  private readonly waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 2);
  private readonly ndc = new THREE.Vector2();
  private readonly hitPoint = new THREE.Vector3();
  /** Scratch result of `pointerToWaterLocal` (allocation-free). */
  private hitX = 0;
  private hitY = 0;
  /** Scratch for slab hits: world-space face normal + its transform. */
  private readonly hitNormal = new THREE.Vector3();
  private readonly normalMatrix = new THREE.Matrix3();
  /** Water surface normal (the pool is always flat). */
  private readonly waterNormal = new THREE.Vector3(0, 1, 0);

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

    const ring = this.state.ring;

    // 1) Gallery slab under the pointer? The ring lies on its face, oriented
    //    along the world-space normal. Slabs win over water: they stand in it.
    if (this.raycastSlab(event)) {
      placeCursorRing(ring, this.hitPoint, this.hitNormal);
      setCursorRingVisible(ring, true);
      this.trailValid = false;
      return;
    }

    // 2) Water plane under the pointer? Ring flat on the surface (normal up).
    //    `pointerToWaterLocal` leaves the world hit point in `hitPoint`.
    if (this.pointerToWaterLocal(event)) {
      placeCursorRing(ring, this.hitPoint, this.waterNormal);
      setCursorRingVisible(ring, true);
      setWaterCursor(this.state.water, this.hitX, this.hitY);

      // Trail ripples follow the pointer over the water: a new ring every
      // ~48px of screen movement (64 while pressed), rate-limited to 25/s.
      // Screen-space spacing keeps the wake uniform at any water depth.
      const pressed = this.activePointerId !== null;
      const spacing = pressed ? 64 : 48;
      const sdx = event.clientX - this.trailSX;
      const sdy = event.clientY - this.trailSY;
      if (!this.trailValid) {
        // Re-entering the water: re-seed the trail, emit nothing.
        this.trailValid = true;
        this.trailX = this.hitX;
        this.trailY = this.hitY;
        this.trailSX = event.clientX;
        this.trailSY = event.clientY;
      } else if (
        sdx * sdx + sdy * sdy > spacing * spacing &&
        event.timeStamp - this.lastTrailAt > 40
      ) {
        triggerWaterRipple(this.state.water, this.hitX, this.hitY, pressed ? 0.5 : 0.45);
        this.trailX = this.hitX;
        this.trailY = this.hitY;
        this.trailSX = event.clientX;
        this.trailSY = event.clientY;
        this.lastTrailAt = event.timeStamp;
      }
      return;
    }

    // 3) Sky (or nothing): no surface, no ring.
    setCursorRingVisible(ring, false);
    this.trailValid = false;
  }

  /**
   * Raycasts the pointer onto the gallery slabs. On a hit writes the world
   * hit point into `hitPoint` and the world-space face normal into
   * `hitNormal`, and returns true; otherwise false. Allocation-free apart
   * from the raycaster's own intersection objects.
   */
  private raycastSlab(event: PointerEvent): boolean {
    if (!this.state) return false;
    this.ndc.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.state.camera);

    const hits = this.raycaster.intersectObjects(this.state.slabs, false);
    const hit = hits[0];
    if (!hit || !hit.face) return false;

    this.hitPoint.copy(hit.point);
    this.normalMatrix.getNormalMatrix(hit.object.matrixWorld);
    this.hitNormal.copy(hit.face.normal).applyMatrix3(this.normalMatrix).normalize();
    return true;
  }

  private onCanvasPointerDown(event: PointerEvent): void {
    if (!this.state || this.activePointerId !== null) return; // primary only
    if (!this.pointerToWaterLocal(event)) return;

    this.activePointerId = event.pointerId;
    this.pressX = this.hitX;
    this.pressY = this.hitY;
    this.trailX = this.hitX;
    this.trailY = this.hitY;
    this.trailSX = event.clientX;
    this.trailSY = event.clientY;
    this.trailValid = true;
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
    if (emit) triggerWaterRipple(this.state.water, this.pressX, this.pressY, 0.55);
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