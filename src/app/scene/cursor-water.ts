/**
 * Cursor-reactive water — a still surface with planar reflection and a
 * fluid-like ripple system.
 *
 * The surface is a `Reflector` (real planar reflection: the scene is rendered
 * from a mirrored camera into a render target and sampled here with
 * wave-distorted coordinates). The slow swell lives in the vertex shader
 * (long wavelengths the grid resolves cleanly); the cursor ripples are
 * computed per-fragment as an analytic field of spreading/decaying
 * wavefronts with tight wavelengths — that keeps them crisp rings at any
 * grid resolution and lets them read over empty-sky reflections too:
 *   1. base gentle waves (always animating),
 *   2. up to MAX_RIPPLES concurrent ripples — each spreads outward from its
 *      trigger point, fades in over ~0.2s (no pop-in) and decays in both
 *      distance and age (physics-like damping), so releases accumulate and
 *      interfere,
 *   3. a cursor "press" — holding the pointer pushes the surface down locally
 *      (the press strength is eased, not snapped).
 * The ripple gradient (slope) drives three reads at once: concentric rings in
 * the reflection, a specular sparkle on crests, and an elevation tint — which
 * is what makes the wake legible from any viewing angle.
 *
 * Coordinates: all interaction points are in the water's LOCAL plane
 * coordinates (world units): local x = world x, local y = -world z. The span
 * is a fixed world size (independent of the viewport) so wave/ripple
 * frequencies stay in a visually meaningful range at any resolution.
 */

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { MIRROR_LAYER } from './card-mirror';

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
const MAX_RIPPLES = 10;

/**
 * Fixed world span of the surface — larger than the visible band so the
 * pool never shows a hard edge: the manual fog (below) dissolves it into
 * the horizon at ~120 units, the rest is invisible margin the mountain
 * ranges stand in. Cursor ripples are fragment-computed, so the grid only
 * has to resolve the slow swell and the press dent — 160 segments
 * (≈1.9 units) keep both clean while the vertex load stays lean.
 */
const WATER_SPAN = 300;

/** Grid segments per side of the water plane. */
const WATER_SEGMENTS = 160;

/**
 * A ripple is considered dead after this many seconds (its envelope is
 * ~1% by then); the JS side retires the slot at this age.
 */
const RIPPLE_LIFE = 8;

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
    // Manual fog — the Reflector's ShaderMaterial is outside three's fog
    // pipeline, so the surface fogs itself with the same colour and a
    // similar curve as the scene fog. The line sits close (~120 units):
    // the pool dissolves into a bone horizon exactly like the tight pool
    // did, and the mountain ranges rise out of that band (scene.ts fog
    // reaches them further out, leaving them as soft ghosts).
    uFogColor: { value: new THREE.Color(0xe6e1d9) },
    uFogNear: { value: 18 },
    uFogFar: { value: 120 },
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

  // The card mirror stands on MIRROR_LAYER so the main camera never sees it;
  // the reflection camera (Reflector.camera) must see it for the card to
  // appear in the water.
  water.camera.layers.enable(MIRROR_LAYER);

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
 * Water vertex shader — the slow swell + the cursor press dent. Long
 * wavelengths only: the vertex grid (~1.9 units) resolves them cleanly.
 * Cursor ripples are NOT displaced here — they are computed per-fragment in
 * the fragment shader, where they stay crisp rings at any grid resolution.
 */
const CURSOR_WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uCursor;
  uniform float uPress;
  uniform mat4 textureMatrix;

  varying vec2 vUv;
  varying vec4 vCoord;
  varying vec3 vWorldPos;
  varying float vElevation;
  varying vec2 vPlane;

  void main() {
    vUv = uv;

    vec3 pos = position;

    // Base swell — three slow, low-amplitude directional components with
    // long wavelengths. The sum stays under ~7 cm of relief: a barely
    // breathing surface rather than visible rolling waves.
    float wave = sin(pos.x * 0.32 + uTime * 0.6) * 0.03
               + sin(pos.y * 0.45 - uTime * 0.45) * 0.022
               + sin((pos.x + pos.y) * 0.21 + uTime * 0.3) * 0.016;

    // Cursor press: holding pushes the surface down in a small local dent.
    float cursorDist = distance(pos.xy, uCursor);
    float press = smoothstep(2.8, 0.35, cursorDist) * uPress;

    pos.z += wave - press * 0.22;

    vElevation = wave;
    vPlane = pos.xy; // undisplaced plane coords — the fragment ripple field

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vCoord = textureMatrix * vec4(pos, 1.0);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

/**
 * Water fragment shader — stone tint, slope-distorted planar reflection
 * (Fresnel-weighted) and a specular sparkle, all driven by an analytic
 * per-fragment ripple field: up to MAX_RIPPLES spreading/decaying wavefronts
 * with tight wavelengths (crisp rings) plus the swell slope.
 */
const CURSOR_WATER_FRAGMENT_SHADER = `
  uniform sampler2D tDiffuse;
  uniform vec3 uColor;
  uniform vec3 uDeepColor;
  uniform vec4 uRipples[${MAX_RIPPLES}];
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying vec4 vCoord;
  varying vec3 vWorldPos;
  varying float vElevation;
  varying vec2 vPlane;

  void main() {
    // ── analytic ripple field at this fragment ─────────────────────────
    // Tight wavefronts (wavelength ~1.9 units) that spread outward and die
    // fast — real cursor ripples, not pool swells. The slope (gradient) is
    // what makes them read: clean concentric rings in the reflection and
    // specular glints, independent of the vertex grid.
    float ripple = 0.0;
    vec2 slope = vec2(0.0);
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      float age = uRipples[i].z;
      if (age < 0.0) continue;
      vec2 toPoint = vPlane - uRipples[i].xy;
      float dist = length(toPoint);
      float phase = dist * 3.4 - age * 15.0;
      // Fade in over the first ~0.2s so a ripple never pops into existence
      // at full amplitude (the ring grows out of the spawn point instead).
      float envelope = smoothstep(0.0, 0.2, age) * exp(-dist * 0.7) * exp(-age * 1.8);
      ripple += sin(phase) * envelope * uRipples[i].w;
      float dEnv = (3.4 * cos(phase) - 0.7 * sin(phase)) * envelope * uRipples[i].w;
      slope += (toPoint / max(dist, 0.0001)) * dEnv;
    }
    slope = clamp(slope, vec2(-1.2), vec2(1.2));

    // ── surface colour ─────────────────────────────────────────────────
    // The gain is high because the swell itself is tiny — the ripple rings
    // and the press dent must still read as light and shade on the surface.
    float elevation = vElevation + ripple;
    vec3 waterColor = mix(uDeepColor, uColor, clamp(0.5 + elevation * 4.0, 0.0, 1.0));

    // ── planar reflection, distorted twice over ────────────────────────
    // 1. the swell's own height (and the press dent, which rides in the
    //    vertex position) shifts the reflection gently — the calm water
    //    shimmers instead of sitting still, and pressing the surface
    //    makes the whole reflection wobble with the dent;
    // 2. the ripple slope adds the tight concentric distortion of the
    //    wake, so touching the water bends the reflection visibly.
    vec2 refUv = vCoord.xy / max(vCoord.w, 0.0001);
    refUv += vElevation * 0.1 + slope * 0.085;
    vec3 reflection = texture2D(tDiffuse, refUv).rgb;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.0);
    float reflectMix = clamp(0.12 + fresnel * 0.55, 0.0, 0.75);

    vec3 color = mix(waterColor, reflection, reflectMix);

    // ── specular sparkle on crests ─────────────────────────────────────
    vec3 normal = normalize(vec3(-slope.x, 1.0, slope.y));
    vec3 lightDir = normalize(vec3(-0.45, 0.75, 0.5));
    vec3 halfVec = normalize(lightDir + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 70.0);
    color += spec * 0.22;

    // ── distance fog (linear, same curve as the scene fog) ─────────────
    // The pool runs far past the visible band; fogging it by view distance
    // is what dissolves its far end into the sky instead of a hard edge.
    float fogFactor = clamp((length(cameraPosition - vWorldPos) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
  }
`;