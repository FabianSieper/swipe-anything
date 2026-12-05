/**
 * Architektonische Elemente — Bögen, Treppen, Fenster.
 *
 * Everything stands on the water surface (y = -2): the arch feet rest in the
 * water, the staircase descends into it, and the bright "sky windows" are
 * real emissive geometry (not just lights).
 */

import * as THREE from 'three';

/**
 * The water surface level — architecture stands on it.
 */
const WATER_LEVEL = -2;

/**
 * Creates a pair of arches (torus halves) whose feet rest at water level.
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

  // A half torus has both feet at local y = 0 → place at the water level.
  const arch1 = new THREE.Mesh(archGeometry, archMaterial);
  arch1.position.set(-6, WATER_LEVEL, -8);
  arch1.rotation.y = Math.PI / 4;
  arches.add(arch1);

  const arch2 = new THREE.Mesh(archGeometry, archMaterial);
  arch2.position.set(6, WATER_LEVEL, -8);
  arch2.rotation.y = -Math.PI / 4;
  arches.add(arch2);

  scene.add(arches);
  return arches;
}

/**
 * Creates steps leading down into the water (the lowest step dips below the
 * surface).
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

  // Six steps from y = 0.5 down to the water level (y = -2)
  for (let i = 0; i < 6; i++) {
    const step = new THREE.Mesh(stepGeometry, stepMaterial);
    step.position.set(0, 0.5 - i * 0.5, -4 - i * 1.6);
    steps.add(step);
  }

  scene.add(steps);
  return steps;
}

/**
 * Creates the "sky windows" — bright emissive panels flanking the arches,
 * backed by the hard directional lights they suggest.
 */
export function createSkyWindows(scene: THREE.Scene): void {
  const windowGeometry = new THREE.PlaneGeometry(3, 7);
  const windowMaterial = new THREE.MeshBasicMaterial({ color: 0xfdfaf4 });

  const left = new THREE.Mesh(windowGeometry, windowMaterial);
  left.position.set(-15, 6, -16);
  left.rotation.y = Math.PI / 5;
  scene.add(left);

  const right = new THREE.Mesh(windowGeometry, windowMaterial);
  right.position.set(15, 6, -16);
  right.rotation.y = -Math.PI / 5;
  scene.add(right);

  // Hard light sources flooding the space from above
  const skyLight1 = new THREE.DirectionalLight(0xffffff, 0.8);
  skyLight1.position.set(-10, 20, 5);
  scene.add(skyLight1);

  const skyLight2 = new THREE.DirectionalLight(0xffffff, 0.6);
  skyLight2.position.set(10, 20, -5);
  scene.add(skyLight2);
}