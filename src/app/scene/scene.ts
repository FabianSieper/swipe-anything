/**
 * Scene — the architectural pastel world (arches, steps, water, sphere, grass,
 * sky, petals) rendered through a real EffectComposer post pipeline.
 *
 * `createScene` assembles everything and returns a `SceneState`; the
 * `SceneService` drives the animation loop, pointer interaction and disposal.
 *
 * Both modes share one calm pastel palette — they are told apart by emoji +
 * name, never by a separate colour scheme (todo §1.3 / §4.5.2).
 */

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createArches, createSteps, createSkyWindows } from './arches';
import { createCursorWater, updateCursorWater, type CursorWaterState } from './cursor-water';
import { createSphere, updateSphere, type SphereState } from './sphere';
import { createGrass, updateGrass, type GrassState } from './grass';
import { createSky, type SkyState } from './sky';
import { createPetals, updatePetals, type PetalsState } from './petals';
import { createPostProcessing, type PostState } from './post';

/**
 * Scene configuration.
 */
export interface SceneConfig {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/**
 * Scene state — references to the renderer, graph, elements and the pointer
 * parallax target (normalised −1..1, updated by the service).
 */
export interface SceneState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ambient: THREE.AmbientLight;
  hemi: THREE.HemisphereLight;
  moonLight: THREE.DirectionalLight;
  water: CursorWaterState;
  sphere: SphereState;
  grass: GrassState;
  sky: SkyState;
  petals: PetalsState;
  post: PostState;
  time: number;
  pointer: { x: number; y: number };
}

/**
 * The camera's resting position + look-at target (parallax eases around these).
 */
const CAMERA_HOME = new THREE.Vector3(0, 4.6, 17);
const CAMERA_TARGET = new THREE.Vector3(0, 3.1, -10);

/**
 * Creates the scene with renderer, camera, lights, architecture and elements.
 */
export function createScene(config: SceneConfig): SceneState {
  const { canvas, width, height } = config;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf1edeb, 26, 110);

  const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 300);
  camera.position.copy(CAMERA_HOME);
  camera.lookAt(CAMERA_TARGET);

  // Lighting — matches the reference template's applied palette (soft, even,
  // no harsh dark undersides): full ambient + warm-white hemisphere fill.
  const ambient = new THREE.AmbientLight(0xffffff, 1.0);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xe7e7e7, 0.9);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xffffff, 1.2);
  moonLight.position.set(-12, 18, 10);
  scene.add(moonLight);

  // Architecture — arches, steps, sky windows
  createArches(scene);
  createSteps(scene);
  createSkyWindows(scene);

  // Elements
  const water = createCursorWater(scene);
  const sphere = createSphere(scene);
  const grass = createGrass(scene);
  const sky = createSky(scene);
  const petals = createPetals(scene, renderer.getPixelRatio());
  const post = createPostProcessing(renderer, scene, camera, width, height);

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
    pointer: { x: 0, y: 0 },
  };
}

/**
 * Updates the scene size (renderer + camera + post pipeline).
 */
export function updateSceneSize(state: SceneState, width: number, height: number): void {
  const { renderer, camera, post } = state;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  post.setSize(width, height);
}

/**
 * Advances one frame: element animation, pointer parallax, composed render.
 */
export function updateScene(state: SceneState, deltaTime: number): void {
  state.time += deltaTime;

  updateCursorWater(state.water, deltaTime);
  updateSphere(state.sphere, deltaTime, state.time);
  updateGrass(state.grass, deltaTime);
  updatePetals(state.petals, deltaTime);
  state.post.update(deltaTime);

  // Pointer parallax — the camera eases toward the pointer offset and keeps
  // looking at the focal point (drag instead of scroll).
  const camera = state.camera;
  const targetX = CAMERA_HOME.x + state.pointer.x * 2.4;
  const targetY = CAMERA_HOME.y - state.pointer.y * 1.2;
  camera.position.x += (targetX - camera.position.x) * 0.045;
  camera.position.y += (targetY - camera.position.y) * 0.045;
  camera.lookAt(CAMERA_TARGET);

  state.post.render();
}

/**
 * Releases all GPU resources held by the scene.
 */
export function disposeScene(state: SceneState): void {
  state.post.dispose();

  state.scene.traverse((obj) => {
    // Reflectors own a render target that the generic traverse cannot reach.
    if (obj instanceof Reflector) {
      obj.dispose();
      return;
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) {
      material.forEach((m) => m.dispose());
    } else if (material) {
      material.dispose();
    }
  });

  state.renderer.dispose();
}