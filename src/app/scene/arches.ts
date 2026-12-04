/**
 * Architektonische Elemente — Bögen, Treppen, Fenster.
 */

import * as THREE from 'three';

/**
 * Creates a pair of arches (torus halves).
 */
export function createArches(scene: THREE.Scene): THREE.Group {
  const arches = new THREE.Group();

  // Two large arches framing the space
  const archGeometry = new THREE.TorusGeometry(8, 0.8, 16, 32, Math.PI);
  const archMaterial = new THREE.MeshStandardMaterial({
    color: 0xf6c8c3,
    roughness: 0.4,
    metalness: 0.1,
  });

  const arch1 = new THREE.Mesh(archGeometry, archMaterial);
  arch1.position.set(-6, 4, -8);
  arch1.rotation.y = Math.PI / 4;
  arches.add(arch1);

  const arch2 = new THREE.Mesh(archGeometry, archMaterial);
  arch2.position.set(6, 4, -8);
  arch2.rotation.y = -Math.PI / 4;
  arches.add(arch2);

  scene.add(arches);
  return arches;
}

/**
 * Creates steps leading down into water.
 */
export function createSteps(scene: THREE.Scene): THREE.Group {
  const steps = new THREE.Group();

  // Stacked boxes as steps
  const stepGeometry = new THREE.BoxGeometry(6, 0.5, 2);
  const stepMaterial = new THREE.MeshStandardMaterial({
    color: 0xe7e7e7,
    roughness: 0.6,
    metalness: 0.05,
  });

  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(stepGeometry, stepMaterial);
    step.position.set(0, 2 - i * 0.5, -4 - i * 2);
    steps.add(step);
  }

  scene.add(steps);
  return steps;
}

/**
 * Creates bright "sky windows" — hard light sources flooding the space.
 */
export function createSkyWindows(scene: THREE.Scene): void {
  // Hard light sources (directional lights from above)
  const skyLight1 = new THREE.DirectionalLight(0xffffff, 0.8);
  skyLight1.position.set(-10, 20, 5);
  scene.add(skyLight1);

  const skyLight2 = new THREE.DirectionalLight(0xffffff, 0.6);
  skyLight2.position.set(10, 20, -5);
  scene.add(skyLight2);
}
