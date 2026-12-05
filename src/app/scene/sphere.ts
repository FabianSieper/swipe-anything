/**
 * The copper sun — a flat graphic disc hanging in the open sky.
 *
 * The scene's single warm accent: the same copper family as the UI accent.
 * A flat unlit disc (not a lit sphere) reads as a designed sun in the haze
 * instead of a shaded ball, and stays crisp because fog is disabled.
 */

import * as THREE from 'three';

/**
 * Sphere state — holds reference to the sun mesh.
 */
export interface SphereState {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

/**
 * Creates the floating copper sun disc.
 */
export function createSphere(scene: THREE.Scene): SphereState {
  const sphereGeometry = new THREE.CircleGeometry(2, 48);

  const sphereMaterial = new THREE.MeshBasicMaterial({
    color: 0xb4643c,
    fog: false,
  });

  const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
  // High in the open sky left of the stack — visible beside the card and
  // above the monolith row, never hidden behind the DOM overlay.
  sphere.position.set(-14, 11.5, -26);

  scene.add(sphere);

  return {
    mesh: sphere,
    material: sphereMaterial,
  };
}

/**
 * Updates the sun (gentle floating bob; a disc must never spin edge-on).
 */
export function updateSphere(sphere: SphereState, time: number): void {
  sphere.mesh.position.y = 11.5 + Math.sin(time * 0.4) * 0.25;
}