/**
 * Cursor ring — a thin circle that lies on whatever surface the pointer
 * hovers (the water or a gallery slab), oriented along the surface normal.
 * Over the sky there is no surface, so the ring stays hidden. Over the
 * opaque DOM stage card the ring would hide behind it, so it hides there
 * too — the stage component shows a matching round DOM ring at the cursor
 * instead (the card is never outlined; the ring stays a circle).
 *
 * The ring is a flat `RingGeometry` billboarded by the hit's face normal and
 * nudged a few centimetres off the surface so it never z-fights; its opacity
 * is eased in `updateCursorRing` so appearing/disappearing stays calm.
 */

import * as THREE from 'three';

/**
 * Cursor ring state — mesh, material, geometry and the eased visibility.
 */
export interface CursorRingState {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  /** Current eased visibility (0..1). */
  visibility: number;
  /** Target visibility the loop eases toward. */
  targetVisibility: number;
  readonly geometry: THREE.RingGeometry;
}

/**
 * Ring radius in world units — a comfortable cursor-circle size at the
 * water's typical viewing distance (~50px on screen, still a circle when
 * the surface is seen at a grazing angle).
 */
const RING_RADIUS = 0.6;

/** Ring band width — thin enough to feel like a drawn circle, thick enough
 *  to survive the water's grazing-angle foreshortening. */
const RING_WIDTH = 0.07;

/** The ring lies in the xy plane facing +z; surfaces are oriented along it. */
const RING_NORMAL = new THREE.Vector3(0, 0, 1);

/**
 * Creates the cursor ring (hidden until the first surface hover).
 */
export function createCursorRing(scene: THREE.Scene): CursorRingState {
  const geometry = new THREE.RingGeometry(RING_RADIUS - RING_WIDTH, RING_RADIUS, 48);

  const material = new THREE.MeshBasicMaterial({
    color: 0xb4643c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  // Never a raycast target itself, or the ring would chase its own hit.
  mesh.userData['cursor'] = false;
  mesh.visible = false;

  scene.add(mesh);

  return { mesh, material, visibility: 0, targetVisibility: 0, geometry };
}

/**
 * Places the ring on a hit point, oriented along the surface normal and
 * nudged slightly off the surface.
 */
export function placeCursorRing(
  ring: CursorRingState,
  point: THREE.Vector3,
  normal: THREE.Vector3
): void {
  // Offset above the surface: the water swells ~±0.05, the ring must ride
  // on top of the swell, never inside it.
  ring.mesh.position.copy(point).addScaledVector(normal, 0.08);
  ring.mesh.quaternion.setFromUnitVectors(RING_NORMAL, normal);
}

/**
 * Shows or hides the ring (the opacity eases in `updateCursorRing`).
 */
export function setCursorRingVisible(ring: CursorRingState, visible: boolean): void {
  ring.targetVisibility = visible ? 1 : 0;
}

/**
 * Eases the ring visibility each frame.
 */
export function updateCursorRing(ring: CursorRingState, deltaTime: number): void {
  ring.visibility += (ring.targetVisibility - ring.visibility) * Math.min(1, deltaTime * 12);
  ring.material.opacity = ring.visibility * 0.85;
  ring.mesh.visible = ring.visibility > 0.02;
}

/**
 * Releases the ring's geometry (called on scene disposal).
 */
export function disposeCursorRing(ring: CursorRingState): void {
  ring.geometry.dispose();
}