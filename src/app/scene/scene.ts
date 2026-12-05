/**
 * Scene — the card gallery world (monoliths, water, copper sun, sky, motes)
 * rendered through a real EffectComposer post pipeline.
 *
 * `createScene` assembles everything and returns a `SceneState`; the
 * `SceneService` drives the animation loop, pointer interaction and disposal.
 *
 * Both modes share one calm stone-and-copper palette — they are told apart
 * by emoji + name, never by a separate colour scheme.
 */

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createGallery } from './gallery';
import { createCursorWater, updateCursorWater, type CursorWaterState } from './cursor-water';
import { createCursorRing, updateCursorRing, type CursorRingState } from './cursor-ring';
import { createSphere, updateSphere, type SphereState } from './sphere';
import { createSky, type SkyState } from './sky';
import { createMotes, updateMotes, type MotesState } from './motes';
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
  /** Gallery slab meshes — the raycast surfaces for the cursor ring. */
  slabs: THREE.Mesh[];
  ring: CursorRingState;
  water: CursorWaterState;
  sphere: SphereState;
  sky: SkyState;
  motes: MotesState;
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
 * Creates the scene with renderer, camera, lights, gallery and elements.
 */
export function createScene(config: SceneConfig): SceneState {
  const { canvas, width, height } = config;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    // `antialias` is a no-op: the scene renders into the composer's targets
    // (MSAA lives there). Asking the default framebuffer for samples too just
    // burns bandwidth on a full-screen quad pass.
    antialias: false,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  // Cap the device ratio: the frame renders the scene twice (reflection +
  // main) through a post pipeline — a retina dpr of 2 quadruples that fill
  // cost and makes the water animation stutter. The canvas is a soft
  // backdrop (grain + aberration on top), so 1.25 is plenty; the DOM UI
  // stays crisp at the panel's own ratio.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(width, height);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe6e1d9, 20, 70);

  const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 300);
  camera.position.copy(CAMERA_HOME);
  camera.lookAt(CAMERA_TARGET);

  // Lighting — soft and even, no harsh dark undersides: full ambient +
  // warm hemisphere fill + one warm key light from the upper left.
  const ambient = new THREE.AmbientLight(0xffffff, 0.95);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9d5cf, 0.85);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xfff7ee, 1.1);
  moonLight.position.set(-12, 18, 10);
  scene.add(moonLight);

  // Architecture — the card gallery (monoliths + fill lights)
  const slabs = createGallery(scene);

  // Elements
  const ring = createCursorRing(scene);
  const water = createCursorWater(scene);
  const sphere = createSphere(scene);
  const sky = createSky(scene);
  const motes = createMotes(scene, renderer.getPixelRatio());
  const post = createPostProcessing(renderer, scene, camera, width, height);

  return {
    renderer,
    scene,
    camera,
    ambient,
    hemi,
    moonLight,
    slabs,
    ring,
    water,
    sphere,
    sky,
    motes,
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
  updateCursorRing(state.ring, deltaTime);
  updateSphere(state.sphere, state.time);
  updateMotes(state.motes, deltaTime);
  state.post.update(deltaTime);

  // Pointer parallax — the camera eases toward the pointer offset and keeps
  // looking at the focal point (drag instead of scroll). The easing factor is
  // delta-time based so the motion reads identically at any frame rate.
  const camera = state.camera;
  const targetX = CAMERA_HOME.x + state.pointer.x * 2.4;
  const targetY = CAMERA_HOME.y - state.pointer.y * 1.2;
  const ease = 1 - Math.exp(-deltaTime * 2.7);
  camera.position.x += (targetX - camera.position.x) * ease;
  camera.position.y += (targetY - camera.position.y) * ease;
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