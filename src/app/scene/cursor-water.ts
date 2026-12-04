/**
 * Cursor-reactive water — a still surface with a real fluid-ripple simulation.
 *
 * The surface is displaced in the vertex shader by three layers:
 *   1. base gentle waves (always animating),
 *   2. a ripple that spreads outward from the trigger point and decays in both
 *      distance and time (physics-like damping),
 *   3. a cursor "press" — holding the pointer pushes the surface down locally.
 *
 * `uRippleTime` counts up from a trigger; a large value means "inactive" so no
 * stray ripple shows before the first interaction.
 */

import * as THREE from 'three';

/**
 * Water state — mesh, material and the live ripple uniforms.
 */
export interface CursorWaterState {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  reflectionMesh: THREE.Mesh;
  /** World size of the surface (used to convert a hit point to uv). */
  span: number;
  rippleUniforms: {
    uTime: { value: number };
    uRippleCenter: { value: THREE.Vector2 };
    uRippleTime: { value: number };
    uCursor: { value: THREE.Vector2 };
    uPress: { value: number };
  };
}

/**
 * Ripples are inactive until triggered; start far in the "future" so the
 * decay term is ~0 and no stray wave is visible.
 */
const RIPPLE_INACTIVE = 1000;

/**
 * Creates the cursor-reactive water surface plus a soft reflection plane
 * underneath it.
 */
export function createCursorWater(scene: THREE.Scene, width: number, height: number): CursorWaterState {
  const span = Math.max(width, height) * 2.2;

  // Water surface (horizontal, below the card)
  const waterGeometry = new THREE.PlaneGeometry(span, span, 128, 128);
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRippleCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRippleTime: { value: RIPPLE_INACTIVE },
      uCursor: { value: new THREE.Vector2(0.5, 0.5) },
      uPress: { value: 0 },
      uColor: { value: new THREE.Color(0xe9bdb7) },
      uDeepColor: { value: new THREE.Color(0xd8c7c9) },
    },
    vertexShader: CURSOR_WATER_VERTEX_SHADER,
    fragmentShader: CURSOR_WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });

  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2;
  scene.add(water);

  // Soft reflection plane just below the surface (suggests planar reflection
  // without the cost/fragility of a full reflector render target).
  const reflectionGeometry = new THREE.PlaneGeometry(span, span);
  const reflectionMaterial = new THREE.MeshBasicMaterial({
    color: 0xe9bdb7,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const reflection = new THREE.Mesh(reflectionGeometry, reflectionMaterial);
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.y = -2.05;
  scene.add(reflection);

  return {
    mesh: water,
    material: waterMaterial,
    reflectionMesh: reflection,
    span,
    rippleUniforms: {
      uTime: waterMaterial.uniforms['uTime'],
      uRippleCenter: waterMaterial.uniforms['uRippleCenter'],
      uRippleTime: waterMaterial.uniforms['uRippleTime'],
      uCursor: waterMaterial.uniforms['uCursor'],
      uPress: waterMaterial.uniforms['uPress'],
    },
  };
}

/**
 * Advances the water simulation: base waves, ripple clock, cursor + press.
 */
export function updateCursorWater(water: CursorWaterState, deltaTime: number, cursor?: THREE.Vector2, press?: number): void {
  water.rippleUniforms.uTime.value += deltaTime;
  // Count the ripple clock up so the wave spreads and decays; clamp at the
  // "inactive" value so it stops consuming precision once fully damped.
  if (water.rippleUniforms.uRippleTime.value < RIPPLE_INACTIVE) {
    water.rippleUniforms.uRippleTime.value = Math.min(
      RIPPLE_INACTIVE,
      water.rippleUniforms.uRippleTime.value + deltaTime
    );
  }
  if (cursor) water.rippleUniforms.uCursor.value.copy(cursor);
  if (press !== undefined) water.rippleUniforms.uPress.value = press;
}

/**
 * Moves the cursor influence point (uv on the water surface).
 */
export function setWaterCursor(water: CursorWaterState, x: number, y: number): void {
  water.rippleUniforms.uCursor.value.set(x, y);
}

/**
 * Sets the press strength (0 = idle, 1 = held down).
 */
export function setWaterPress(water: CursorWaterState, press: number): void {
  water.rippleUniforms.uPress.value = press;
}

/**
 * Triggers a ripple wave at the given uv — it spreads outward and decays.
 */
export function triggerWaterRipple(water: CursorWaterState, x: number, y: number): void {
  water.rippleUniforms.uRippleCenter.value.set(x, y);
  water.rippleUniforms.uRippleTime.value = 0;
}

/**
 * Water vertex shader — base waves + spreading/decaying ripple + cursor press.
 */
const CURSOR_WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uRippleCenter;
  uniform float uRippleTime;
  uniform vec2 uCursor;
  uniform float uPress;

  varying vec2 vUv;
  varying float vElevation;

  void main() {
    vUv = uv;

    vec3 pos = position;

    // 1) Base gentle waves
    float wave = sin(pos.x * 0.5 + uTime) * 0.05 + sin(pos.y * 0.5 + uTime * 0.7) * 0.05;

    // 2) Ripple: wavefront moves outward (phase = dist - t*speed), damped by
    //    distance and time so it spreads and settles like real water.
    float dist = distance(uv, uRippleCenter);
    float phase = dist * 22.0 - uRippleTime * 6.0;
    float envelope = exp(-dist * 3.5) * exp(-uRippleTime * 1.2);
    float ripple = sin(phase) * envelope * 0.6;

    // 3) Cursor press: holding pushes the surface down locally
    float cursorDist = distance(uv, uCursor);
    float press = smoothstep(0.25, 0.0, cursorDist) * uPress;

    pos.z += wave + ripple - press * 0.35;

    vElevation = wave + ripple;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

/**
 * Water fragment shader — pastel tint with elevation shading + a soft
 * reflection-ish vertical gradient.
 */
const CURSOR_WATER_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform vec3 uDeepColor;
  uniform float uTime;

  varying vec2 vUv;
  varying float vElevation;

  void main() {
    // Base colour shifts with elevation (crests catch the light)
    vec3 color = mix(uDeepColor, uColor, clamp(0.5 + vElevation * 1.5, 0.0, 1.0));

    // Soft vertical gradient suggesting a reflection of the sky
    float grad = smoothstep(0.0, 1.0, vUv.y);
    color = mix(color, vec3(0.96, 0.94, 0.93), grad * 0.25);

    float alpha = 0.72 + vElevation * 0.3;

    gl_FragColor = vec4(color, alpha);
  }
`;