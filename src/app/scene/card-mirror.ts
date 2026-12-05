/**
 * Card mirror — a hidden 3D stand-in for the DOM stage card.
 *
 * The stage card is a DOM overlay, so the water's planar reflection cannot
 * see it. This mirror puts a camera-facing textured plane at the card's
 * world position (its screen rectangle mapped onto the scene's focal plane),
 * so the Reflector picks the card up like any other object in the scene:
 * the card's image appears in the water below it and wobbles with every
 * ripple and press, exactly like the gallery monoliths' reflections.
 *
 * The main camera never really sees the mirror — the opaque DOM card sits
 * exactly on top of it — so the mirror can stay visible the whole time the
 * card is on stage.
 */

import * as THREE from 'three';

/**
 * Card mirror state — mesh + material (the texture is swapped per card).
 */
export interface CardMirrorState {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

/**
 * Shrink factor versus the card's rectangle: the mirror must hide behind
 * the DOM card's rounded corners and its drag tilt, so it stays a hair
 * smaller than the card instead of peeking out at the edges.
 */
const MIRROR_INSET = 0.94;

/**
 * Creates the (initially hidden) card mirror plane. It is a plain unlit
 * backdrop — never a fog or raycast target.
 */
export function createCardMirror(scene: THREE.Scene): CardMirrorState {
  const material = new THREE.MeshBasicMaterial({
    // Dimmed off white: the reflection should sit as a soft colour wash on
    // the water, never as bright as the DOM card itself.
    color: 0xcfcac2,
    side: THREE.DoubleSide, // the reflection sees the plane from behind
    fog: false,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.userData['cursor'] = false;
  mesh.visible = false;
  scene.add(mesh);

  return { mesh, material };
}

/**
 * Places the mirror camera-facing at `center`, sized to the card's world
 * rectangle, and makes it visible for this frame.
 */
export function placeCardMirror(
  mirror: CardMirrorState,
  center: THREE.Vector3,
  orientation: THREE.Quaternion,
  width: number,
  height: number
): void {
  mirror.mesh.position.copy(center);
  mirror.mesh.quaternion.copy(orientation);
  mirror.mesh.scale.set(width * MIRROR_INSET, height * MIRROR_INSET, 1);
  mirror.mesh.visible = true;
}

/**
 * Releases the mirror's card texture (the generic scene traverse takes care
 * of geometry + material).
 */
export function disposeCardMirror(mirror: CardMirrorState): void {
  mirror.material.map?.dispose();
  mirror.material.map = null;
}