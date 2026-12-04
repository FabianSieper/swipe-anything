/**
 * Scene service — owns the Three.js scene lifecycle.
 *
 * A component attaches a canvas (`attach`); the service builds the scene,
 * runs the requestAnimationFrame loop, and wires pointer / resize /
 * visibility handling. It disposes everything on `detach` / destroy.
 *
 * Interaction:
 *   - pointer move  → camera parallax + water cursor (raycast onto the plane),
 *   - pointer down  → press into the water surface,
 *   - pointer up    → release a ripple wave from the pressed point.
 */

import { Injectable, OnDestroy, signal } from '@angular/core';
import * as THREE from 'three';
import { createScene, updateScene, updateSceneSize, disposeScene, type SceneState } from './scene';
import { setWaterCursor, setWaterPress, triggerWaterRipple } from './cursor-water';

@Injectable({ providedIn: 'root' })
export class SceneService implements OnDestroy {
  /** True once a scene is attached and looping. */
  readonly ready = signal(false);

  private state: SceneState | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private pressing = false;
  private lastUv: { x: number; y: number } | null = null;

  private readonly raycaster = new THREE.Raycaster();
  /** The water surface plane: y = -2  →  normal (0,1,0), constant 2. */
  private readonly waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 2);
  private readonly ndc = new THREE.Vector2();
  private readonly hitPoint = new THREE.Vector3();

  /* Bound handlers so they can be removed on detach. */
  private readonly handleResize = (): void => this.onResize();
  private readonly handleVisibility = (): void => this.onVisibilityChange();
  private readonly handlePointerMove = (event: PointerEvent): void => this.onPointerMove(event);
  private readonly handleCanvasDown = (event: PointerEvent): void => this.onCanvasPointerDown(event);
  private readonly handlePointerUp = (): void => this.onPointerUp();

  ngOnDestroy(): void {
    this.detach();
  }

  /**
   * Builds the scene on the given canvas and starts the loop.
   */
  attach(canvas: HTMLCanvasElement): void {
    if (this.state) return;
    this.canvas = canvas;

    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    this.state = createScene({ canvas, width, height });

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    canvas.addEventListener('pointerdown', this.handleCanvasDown);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.lastTime = performance.now();
    this.loop();
    this.ready.set(true);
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
    if (this.canvas) this.canvas.removeEventListener('pointerdown', this.handleCanvasDown);
    window.removeEventListener('pointerup', this.handlePointerUp);

    if (this.state) {
      disposeScene(this.state);
      this.state = null;
    }
    this.canvas = null;
    this.pressing = false;
    this.lastUv = null;
    this.ready.set(false);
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
    const uv = this.pointerToWaterUv(event);
    if (uv) setWaterCursor(this.state.water, uv.x, uv.y);
  }

  private onCanvasPointerDown(event: PointerEvent): void {
    if (!this.state) return;
    const uv = this.pointerToWaterUv(event);
    if (!uv) return;
    this.pressing = true;
    this.lastUv = uv;
    setWaterCursor(this.state.water, uv.x, uv.y);
    setWaterPress(this.state.water, 1);
  }

  private onPointerUp(): void {
    if (!this.state || !this.pressing) return;
    this.pressing = false;
    setWaterPress(this.state.water, 0);
    if (this.lastUv) triggerWaterRipple(this.state.water, this.lastUv.x, this.lastUv.y);
    this.lastUv = null;
  }

  /**
   * Converts a pointer event to a uv on the water surface plane, or null when
   * the ray misses (pointer aimed at the sky).
   */
  private pointerToWaterUv(event: PointerEvent): { x: number; y: number } | null {
    if (!this.state) return null;
    this.ndc.set(
      (event.clientX / window.innerWidth) * 2 - 1,
      -(event.clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.state.camera);
    if (!this.raycaster.ray.intersectPlane(this.waterPlane, this.hitPoint)) return null;

    const span = this.state.water.span;
    const x = this.hitPoint.x / span + 0.5;
    const y = -this.hitPoint.z / span + 0.5;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return { x, y };
  }
}