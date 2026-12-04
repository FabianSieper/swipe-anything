/**
 * Scene — the architectural pastel world (arches, steps, water, sphere, grass, sky).
 */

import * as THREE from 'three';
import { createArches, createSteps, createSkyWindows } from './arches';
import { createWater, updateWater, triggerRipple } from './water';
import { createSphere, updateSphere } from './sphere';
import { createGrass, updateGrass } from './grass';
import { createSky } from './sky';
import { createPetals, updatePetals } from './petals';
import { createPostProcessing, updatePostProcessing } from './post';

/**
 * Scene configuration.
 */
export interface SceneConfig {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/**
 * Scene state — holds references to all scene elements.
 */
export interface SceneState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ambient: THREE.AmbientLight;
  hemi: THREE.HemisphereLight;
  moonLight: THREE.DirectionalLight;
  water: any;
  sphere: any;
  grass: any;
  sky: any;
  petals: any;
  post: any;
  time: number;
}

/**
 * Creates the scene with renderer, camera, lights, and all elements.
 */
export function createScene(config: SceneConfig): SceneState {
  const { canvas, width, height } = config;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 300);
  camera.position.set(0, 4.6, 17);

  const ambient = new THREE.AmbientLight(0xffffff, 0.9);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.85);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xffffff, 1.5);
  moonLight.position.set(-12, 18, 10);
  scene.add(moonLight);

  // Create scene elements
  createArches(scene);
  createSteps(scene);
  createSkyWindows(scene);

  const water = createWater(scene, width, height);
  const sphere = createSphere(scene);
  const grass = createGrass(scene);
  const sky = createSky(scene);
  const petals = createPetals(scene);
  const post = createPostProcessing(scene, width, height);

  return {
    renderer,
    scene,
    camera,
    ambient,
    hemi,
    moonLight,
    water,
    sphere,
    grass,
    sky,
    petals,
    post,
    time: 0,
  };
}

/**
 * Updates the scene size.
 */
export function updateSceneSize(state: SceneState, width: number, height: number): void {
  const { renderer, camera } = state;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

/**
 * Updates the scene (animation loop).
 */
export function updateScene(state: SceneState, deltaTime: number): void {
  state.time += deltaTime;

  // Update water
  updateWater(state.water, deltaTime);

  // Update sphere
  updateSphere(state.sphere, deltaTime, state.time);

  // Update grass
  updateGrass(state.grass, deltaTime);

  // Update petals
  updatePetals(state.petals, deltaTime);

  // Update post
  updatePostProcessing(state.post, deltaTime);
}

/**
 * Renders the scene.
 */
export function renderScene(state: SceneState): void {
  state.renderer.render(state.scene, state.camera);
}

/**
 * Triggers a water ripple at the given position.
 */
export function triggerRipple(state: SceneState, x: number, y: number): void {
  triggerRipple(state.water, x, y);
}

