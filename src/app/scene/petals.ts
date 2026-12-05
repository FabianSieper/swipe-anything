/**
 * Petals — falling cherry blossom petals.
 *
 * Soft pink point sprites on the bright pastel world: normal blending (an
 * additive leftover from the old dark-night fireflies would wash out to
 * white), alpha fading with camera distance, and a HiDPI-aware point size.
 */

import * as THREE from 'three';

/**
 * Petals state — mesh, material and the CPU-side fall velocities.
 */
export interface PetalsState {
  mesh: THREE.Points;
  material: THREE.ShaderMaterial;
  /** Per-petal fall velocities (x, y, z) — CPU-side, not a GPU attribute. */
  velocities: Float32Array;
}

/**
 * The volume petals fall through (world units, centred on the origin).
 */
const FIELD_XZ = 60;
const FIELD_TOP = 30;
const FIELD_BOTTOM = -2;

/**
 * Creates the falling petals system.
 */
export function createPetals(scene: THREE.Scene, pixelRatio: number = 1, count: number = 200): PetalsState {
  const petalGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;

    // Random position in a wide volume
    positions[i3] = (Math.random() - 0.5) * FIELD_XZ;
    positions[i3 + 1] = Math.random() * FIELD_TOP;
    positions[i3 + 2] = (Math.random() - 0.5) * FIELD_XZ;

    // Gentle downward velocity
    velocities[i3] = (Math.random() - 0.5) * 0.02;
    velocities[i3 + 1] = -0.05 - Math.random() * 0.05;
    velocities[i3 + 2] = (Math.random() - 0.5) * 0.02;
  }

  petalGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const petalMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xf2b3ae) },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: PETAL_VERTEX_SHADER,
    fragmentShader: PETAL_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });

  const petals = new THREE.Points(petalGeometry, petalMaterial);
  scene.add(petals);

  return {
    mesh: petals,
    material: petalMaterial,
    velocities,
  };
}

/**
 * Updates the petals (falling animation, respawn at the top).
 */
export function updatePetals(petals: PetalsState, deltaTime: number): void {
  petals.material.uniforms['uTime'].value = (petals.material.uniforms['uTime'].value + deltaTime) % (200 * Math.PI);

  const positions = petals.mesh.geometry.attributes['position'].array as Float32Array;
  const velocities = petals.velocities;

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] += velocities[i] * deltaTime;
    positions[i + 1] += velocities[i + 1] * deltaTime;
    positions[i + 2] += velocities[i + 2] * deltaTime;

    // Reset if below the water
    if (positions[i + 1] < FIELD_BOTTOM) {
      positions[i] = (Math.random() - 0.5) * FIELD_XZ;
      positions[i + 1] = FIELD_TOP;
      positions[i + 2] = (Math.random() - 0.5) * FIELD_XZ;
    }
  }

  petals.mesh.geometry.attributes['position'].needsUpdate = true;
}

/**
 * Petal vertex shader — gently swaying point sprite, distance-faded and
 * HiDPI-sized.
 */
const PETAL_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;

  varying float vAlpha;

  void main() {
    vec3 pos = position;

    // Gentle swaying
    pos.x += sin(uTime * 2.0 + position.y * 0.1) * 0.1;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);

    // Fade out with camera distance (full inside ~45 units, gone by ~85)
    float viewDist = -mvPosition.z;
    vAlpha = 1.0 - smoothstep(45.0, 85.0, viewDist);

    // Screen-constant size, scaled for HiDPI, singularity-guarded
    float size = uPixelRatio * 160.0 / max(viewDist, 1.0);
    gl_PointSize = min(size, 30.0 * uPixelRatio);

    gl_Position = projectionMatrix * mvPosition;
  }
`;

/**
 * Petal fragment shader — soft petal-pink sprite with a gentle edge.
 */
const PETAL_FRAGMENT_SHADER = `
  uniform vec3 uColor;

  varying float vAlpha;

  void main() {
    // Soft circular petal
    vec2 center = gl_PointCoord - vec2(0.5);
    float dist = length(center);

    float alpha = smoothstep(0.5, 0.15, dist) * vAlpha * 0.9;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(uColor, alpha);
  }
`;