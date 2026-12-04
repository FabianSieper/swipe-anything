/**
 * Sphere — floating iridescent sphere (calm anchor).
 */

import * as THREE from 'three';

/**
 * Sphere state — holds reference to sphere mesh.
 */
export interface SphereState {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
}

/**
 * Creates the floating iridescent sphere.
 */
export function createSphere(scene: THREE.Scene): SphereState {
  const sphereGeometry = new THREE.SphereGeometry(1.2, 32, 32);

  const sphereMaterial = new THREE.MeshStandardMaterial({
    color: 0xf6c8c3,
    roughness: 0.1,
    metalness: 0.8,
    emissive: 0xe9bdb7,
    emissiveIntensity: 0.3,
  });

  const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
  sphere.position.set(0, 6, -12);

  scene.add(sphere);

  return {
    mesh: sphere,
    material: sphereMaterial,
  };
}

/**
 * Updates the sphere (floating animation).
 */
export function updateSphere(sphere: SphereState, deltaTime: number, time: number): void {
  // Gentle floating motion
  sphere.mesh.position.y = 6 + Math.sin(time * 0.5) * 0.3;
  sphere.mesh.rotation.y += deltaTime * 0.2;
}
