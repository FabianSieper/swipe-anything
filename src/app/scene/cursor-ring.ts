/**
 * Cursor ring — a thin outline that lies on whatever surface the pointer
 * hovers: a circle on the water or a gallery slab (oriented along the
 * surface normal), or a rounded rectangle that hugs the stage card's
 * silhouette while the pointer is over it. Over the sky there is no
 * surface, so the ring stays hidden.
 *
 * Both shapes are flat meshes nudged a few centimetres off the surface so
 * they never z-fight; the ring's opacity is eased in `updateCursorRing` so
 * appearing/disappearing stays calm.
 */

import * as THREE from 'three';

/**
 * Cursor ring state — mesh, material, both cached geometries and the eased
 * visibility.
 */
export interface CursorRingState {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  /** Current eased visibility (0..1). */
  visibility: number;
  /** Target visibility the loop eases toward. */
  targetVisibility: number;
  /** The circle geometry (water / slab surfaces). */
  readonly circleGeometry: THREE.RingGeometry;
  /** The card-hug geometry — rebuilt only when the card's size changes. */
  cardGeometry: THREE.ShapeGeometry | null;
  /** Card dimensions (world units) the cached geometry was built for. */
  cardW: number;
  cardH: number;
  cardR: number;
  /** Which geometry the mesh currently carries. */
  mode: 'circle' | 'card';
}

/**
 * Ring radius in world units — a comfortable cursor-circle size at the
 * water's typical viewing distance (~50px on screen, still a circle when
 * the surface is seen at a grazing angle).
 */
const RING_RADIUS = 0.6;

/** Ring band width — thin enough to feel like a drawn circle, thick enough
 *  to survive the water's grazing-angle foreshortening. The card-hug
 *  outline keeps the same band so both modes read as one drawn line. */
const RING_WIDTH = 0.07;

/** Gap (world units) between the card's edge and the ring's inner edge —
 *  the outline floats just outside the card instead of hiding under it. */
const CARD_GAP = 0.18;

/** The ring is built in the xy plane facing +z; surfaces are oriented along it. */
const RING_NORMAL = new THREE.Vector3(0, 0, 1);

/**
 * Creates the cursor ring (hidden until the first surface hover).
 */
export function createCursorRing(scene: THREE.Scene): CursorRingState {
  const circleGeometry = new THREE.RingGeometry(RING_RADIUS - RING_WIDTH, RING_RADIUS, 48);

  const material = new THREE.MeshBasicMaterial({
    color: 0xb4643c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  const mesh = new THREE.Mesh(circleGeometry, material);
  // Never a raycast target itself, or the ring would chase its own hit.
  mesh.userData['cursor'] = false;
  mesh.visible = false;

  scene.add(mesh);

  return {
    mesh,
    material,
    visibility: 0,
    targetVisibility: 0,
    circleGeometry,
    cardGeometry: null,
    cardW: 0,
    cardH: 0,
    cardR: 0,
    mode: 'circle',
  };
}

/**
 * Traces a rounded rectangle (centred on the origin) into a shape or path.
 */
function traceRoundedRect(target: THREE.Shape | THREE.Path, width: number, height: number, radius: number): void {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);

  target.moveTo(-w + r, -h);
  target.lineTo(w - r, -h);
  target.quadraticCurveTo(w, -h, w, -h + r);
  target.lineTo(w, h - r);
  target.quadraticCurveTo(w, h, w - r, h);
  target.lineTo(-w + r, h);
  target.quadraticCurveTo(-w, h, -w, h - r);
  target.lineTo(-w, -h + r);
  target.quadraticCurveTo(-w, -h, -w + r, -h);
}

/**
 * Builds the card-hug outline: the card's rounded rectangle grown by
 * (CARD_GAP + band), with the band cut out — a constant-width frame whose
 * inner edge floats CARD_GAP off the card.
 */
function buildCardGeometry(cardWidth: number, cardHeight: number, cardRadius: number): THREE.ShapeGeometry {
  const outerW = cardWidth + 2 * (CARD_GAP + RING_WIDTH);
  const outerH = cardHeight + 2 * (CARD_GAP + RING_WIDTH);
  const outerR = cardRadius + CARD_GAP + RING_WIDTH;

  const shape = new THREE.Shape();
  traceRoundedRect(shape, outerW, outerH, outerR);

  const hole = new THREE.Path();
  traceRoundedRect(hole, outerW - 2 * RING_WIDTH, outerH - 2 * RING_WIDTH, Math.max(outerR - RING_WIDTH, 0.01));
  shape.holes.push(hole);

  return new THREE.ShapeGeometry(shape, 10);
}

/**
 * Places the ring on a hit point, oriented along the surface normal and
 * nudged slightly off the surface (circle mode).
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

  if (ring.mode !== 'circle') {
    ring.mesh.geometry = ring.circleGeometry;
    ring.mode = 'circle';
  }
}

/**
 * Places the ring as a rounded-rectangle frame around the stage card:
 * camera-facing (the card is a DOM overlay, so the ring is sized in world
 * units at the focal-plane depth to match its screen rectangle exactly).
 * The geometry is rebuilt only when the card's world size actually changes.
 */
export function placeCursorRingCard(
  ring: CursorRingState,
  center: THREE.Vector3,
  orientation: THREE.Quaternion,
  cardWidth: number,
  cardHeight: number,
  cardRadius: number
): void {
  const sizeChanged =
    Math.abs(ring.cardW - cardWidth) > 0.01 ||
    Math.abs(ring.cardH - cardHeight) > 0.01 ||
    Math.abs(ring.cardR - cardRadius) > 0.01;

  if (sizeChanged || !ring.cardGeometry) {
    ring.cardGeometry?.dispose();
    ring.cardGeometry = buildCardGeometry(cardWidth, cardHeight, cardRadius);
    ring.cardW = cardWidth;
    ring.cardH = cardHeight;
    ring.cardR = cardRadius;
    ring.mesh.geometry = ring.cardGeometry;
    ring.mode = 'card';
  }

  ring.mesh.position.copy(center);
  ring.mesh.quaternion.copy(orientation);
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
 * Releases the ring's cached geometries (called on scene disposal).
 */
export function disposeCursorRing(ring: CursorRingState): void {
  ring.circleGeometry.dispose();
  ring.cardGeometry?.dispose();
}