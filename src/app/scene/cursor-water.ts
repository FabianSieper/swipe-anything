/**
 * Cursor-reactive water — a still surface with planar reflection and a
 * fluid-like ripple system.
 *
 * The surface is a `Reflector` (real planar reflection: the scene is rendered
 * from a mirrored camera into a render target and sampled here with
 * wave-distorted coordinates), displaced in the vertex shader by three layers:
 *   1. base gentle waves (always animating),
 *   2. up to MAX_RIPPLES concurrent ripples — each spreads outward from its
 *      trigger point and decays in both distance and age (physics-like
 *      damping), so releases accumulate and interfere,
 *   3. a cursor "press" — holding the pointer pushes the surface down locally
 *      (the press strength is eased, not snapped).
 *
 * Coordinates: all interaction points are in the water's LOCAL plane
 * coordinates (world units): local x = world x, local y = -world z. The span
 * is a fixed world size (independent of the viewport) so wave/ripple
 * frequencies stay in a visually meaningful range at any resolution.
 */

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/**
 * Water state — mesh, material and the live ripple uniforms.
 */
export interface CursorWaterState {
  /** The water surface (a Reflector — disposes its own render target). */
  mesh: Reflector;
  material: THREE.ShaderMaterial;
  /** World size of the square surface (used to map hit points to local xy). */
  span: number;
  uniforms: {
    uTime: { value: number };
    /** (localX, localY, age, amplitude) per slot; age < 0 marks an empty slot. */
    uRipples: { value: THREE.Vector4[] };
    uCursor: { value: THREE.Vector2 };
    uPress: { value: number };
  };
  /** Press target — `updateCursorWater` eases `uPress` toward it. */
  pressTarget: number;
  /** Ring-buffer index for the next ripple slot. */
  rippleSlot: number;
}

/**
 * Concurrent ripples the shader simulates at once. A pointer sweep across
 * the (shallow-angled) water covers many world units per event, so the ring
 * buffer needs enough slots for a wake of discrete rings to stay visible.
 */
export const MAX_RIPPLES = 10;

/**
 * Fixed world span of the surface. The visible water band (camera at z=17,
 * fog ending at 110) is ~100 units wide, so 120 covers it with margin.
 * The grid stays dense enough (144 segments ≈ 0.83 units) to resolve the
 * cursor ripples' ~4-unit wavelength without aliasing, while keeping the
 * vertex load (and the per-frame reflection re-render) lean.
 */
const WATER_SPAN = 120;

/** Grid segments per side of the water plane. */
const WATER_SEGMENTS = 128;

/**
 * A ripple is considered dead after this many seconds (its envelope is
 * ~1% by then); the JS side retires the slot at this age.
 */
export const RIPPLE_LIFE = 8;

/**
 * Wrap for the shader clock: 200π is a multiple of 2π (and of every swell
 * frequency used below: 0.6×, 0.45× and 0.3×), so the wrap is phase-
 * continuous. Keeps float32 precision high over long sessions.
 */
const TIME_WRAP = 200 * Math.PI;

/**
 * Resolution of the planar-reflection render target. The reflection is
 * heavily distorted and only mixed in at grazing angles — 512 is visually
 * indistinguishable from 1024 here and halves the reflection pass cost.
 */
const REFLECTION_SIZE = 512;

/**
 * Creates the cursor-reactive water surface (with real planar reflection).
 */
export function createCursorWater(scene: THREE.Scene): CursorWaterState {
  const span = WATER_SPAN;

  const geometry = new THREE.PlaneGeometry(span, span, WATER_SEGMENTS, WATER_SEGMENTS);

  // One slot per concurrent ripple; age < 0 marks an empty slot. The Reflector
  // clones these uniforms onto its own material — we read/write through it.
  const ripples: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) ripples.push(new THREE.Vector4(0, 0, -1, 0));

  const uniforms = {
    // Overwritten by the Reflector (reflection texture + projection matrix).
    tDiffuse: { value: null },
    color: { value: new THREE.Color(0xffffff) },
    textureMatrix: { value: new THREE.Matrix4() },
    // Water simulation.
    uTime: { value: 0 },
    uRipples: { value: ripples },
    uCursor: { value: new THREE.Vector2(0, 0) },
    uPress: { value: 0 },
    uColor: { value: new THREE.Color(0xa39d94) },
    uDeepColor: { value: new THREE.Color(0x55514b) },
  };

  const water = new Reflector(geometry, {
    shader: {
      name: 'CursorWater',
      uniforms,
      vertexShader: CURSOR_WATER_VERTEX_SHADER,
      fragmentShader: CURSOR_WATER_FRAGMENT_SHADER,
    },
    color: 0xffffff,
    textureWidth: REFLECTION_SIZE,
    textureHeight: REFLECTION_SIZE,
    clipBias: 0.002,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2;
  scene.add(water);

  // Throttle the planar reflection to every second frame (~30Hz). The
  // reflected content (monoliths, sky) moves slower than the water's own
  // shimmer, so a one-frame-stale reflection is invisible — but it halves
  // the per-frame scene renders, which is the main stutter source on weak
  // GPUs. The Reflector's hook is a plain own property, safe to wrap.
  const renderReflection = water.onBeforeRender.bind(water);
  let reflectionFrame = 0;
  water.onBeforeRender = (renderer, scene2, camera, geometry, material, group) => {
    if (reflectionFrame++ % 2 === 1) return; // reuse last frame's target
    renderReflection(renderer, scene2, camera, geometry, material, group);
  };

  // Reflector types its material as the base Material — it is always the
  // ShaderMaterial built from the shader object above.
  const reflectorMaterial = water.material as THREE.ShaderMaterial;

  return {
    mesh: water,
    material: reflectorMaterial,
    span,
    uniforms: {
      uTime: reflectorMaterial.uniforms['uTime'] as { value: number },
      uRipples: reflectorMaterial.uniforms['uRipples'] as { value: THREE.Vector4[] },
      uCursor: reflectorMaterial.uniforms['uCursor'] as { value: THREE.Vector2 },
      uPress: reflectorMaterial.uniforms['uPress'] as { value: number },
    },
    pressTarget: 0,
    rippleSlot: 0,
  };
}

/**
 * Advances the water simulation: clock, ripple ages and the eased press.
 */
export function updateCursorWater(water: CursorWaterState, deltaTime: number): void {
  water.uniforms.uTime.value = (water.uniforms.uTime.value + deltaTime) % TIME_WRAP;

  // Age the live ripples; retire dead ones so their slots can be reused.
  const slots = water.uniforms.uRipples.value;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.z < 0) continue;
    const age = slot.z + deltaTime;
    if (age > RIPPLE_LIFE) slot.z = -1;
    else slot.z = age;
  }

  // Ease the press toward its target (no instant snaps).
  const press = water.uniforms.uPress;
  press.value += (water.pressTarget - press.value) * Math.min(1, deltaTime * 12);
}

/**
 * Moves the cursor influence point (local plane coordinates, world units).
 */
export function setWaterCursor(water: CursorWaterState, x: number, y: number): void {
  water.uniforms.uCursor.value.set(x, y);
}

/**
 * Sets the press target (0 = idle, 1 = held down). The shader value eases
 * toward it in `updateCursorWater`.
 */
export function setWaterPress(water: CursorWaterState, press: number): void {
  water.pressTarget = press;
}

/**
 * Triggers a ripple wave at the given local coordinates — it spreads outward
 * and decays. Concurrent ripples coexist and interfere; the oldest slot is
 * reused when all are busy.
 */
export function triggerWaterRipple(water: CursorWaterState, x: number, y: number, amplitude = 0.2): void {
  const slots = water.uniforms.uRipples.value;
  const slot = slots[water.rippleSlot % slots.length];
  slot.set(x, y, 0, amplitude);
  water.rippleSlot = (water.rippleSlot + 1) % slots.length;
}

/**
 * Water vertex shader — base waves + superposed spreading/decaying ripples +
 * cursor press. Local plane coordinates (world units) drive the distances so
 * the frequencies are resolution-independent.
 */
const CURSOR_WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec4 uRipples[${MAX_RIPPLES}];
  uniform vec2 uCursor;
  uniform float uPress;
  uniform mat4 textureMatrix;

  varying vec2 vUv;
  varying vec4 vCoord;
  varying vec3 vWorldPos;
  varying float vElevation;

  void main() {
    vUv = uv;

    vec3 pos = position;

    // 1) Base swell — three slow, low-amplitude directional components with
    //    long wavelengths. The sum stays under ~7 cm of relief: a barely
    //    breathing surface rather than visible rolling waves.
    float wave = sin(pos.x * 0.32 + uTime * 0.6) * 0.03
               + sin(pos.y * 0.45 - uTime * 0.45) * 0.022
               + sin((pos.x + pos.y) * 0.21 + uTime * 0.3) * 0.016;

    // 2) Ripples: each wavefront moves outward (phase = dist*k - age*speed),
    //    damped hard by distance and age — real ripples are small, tight and
    //    fade fast instead of sloshing across the whole pool. Wavelength
    //    ~4 units: two or three crests inside the visible envelope.
    float ripple = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      float age = uRipples[i].z;
      if (age < 0.0) continue;
      float dist = distance(pos.xy, uRipples[i].xy);
      float phase = dist * 1.6 - age * 5.0;
      float envelope = exp(-dist * 0.45) * exp(-age * 1.6);
      ripple += sin(phase) * envelope * uRipples[i].w;
    }

    // 3) Cursor press: holding pushes the surface down in a small local dent
    float cursorDist = distance(pos.xy, uCursor);
    float press = smoothstep(2.8, 0.35, cursorDist) * uPress;

    pos.z += wave + ripple - press * 0.22;

    vElevation = wave + ripple;

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vCoord = textureMatrix * vec4(pos, 1.0);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

/**
 * Water fragment shader — stone tint with elevation shading, composited with
 * the wave-distorted planar reflection (Fresnel-weighted: grazing angles
 * reflect more).
 */
const CURSOR_WATER_FRAGMENT_SHADER = `
  uniform sampler2D tDiffuse;
  uniform vec3 uColor;
  uniform vec3 uDeepColor;

  varying vec2 vUv;
  varying vec4 vCoord;
  varying vec3 vWorldPos;
  varying float vElevation;

  void main() {
    // Base colour shifts with elevation (crests catch the light). The gain
    // is high because the swell itself is tiny — ripples must still read.
    vec3 waterColor = mix(uDeepColor, uColor, clamp(0.5 + vElevation * 4.0, 0.0, 1.0));

    // Planar reflection, distorted by the local elevation (shimmer). The
    // distortion stays small so the monoliths reflect as architecture,
    // not as melting blobs; a smaller factor also keeps the shimmer from
    // twinkling per-pixel.
    vec2 refUv = vCoord.xy / max(vCoord.w, 0.0001);
    refUv += vElevation * 0.1;
    vec3 reflection = texture2D(tDiffuse, refUv).rgb;

    // Fresnel-ish weight: looking straight down shows mostly water colour,
    // grazing angles show mostly reflection.
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.0);
    float reflectMix = clamp(0.12 + fresnel * 0.55, 0.0, 0.75);

    vec3 color = mix(waterColor, reflection, reflectMix);

    gl_FragColor = vec4(color, 1.0);
  }
`;