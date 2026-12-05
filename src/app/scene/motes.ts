/**
 * Motes — warm dust drifting through the gallery air.
 *
 * Tiny neutral specks (not petals — the scene is architecture, not a
 * garden): normal blending, alpha fading with camera distance, and a
 * HiDPI-aware point size. They give the still space a slow, calm motion.
 */

import * as THREE from 'three';

/**
 * Motes state — mesh, material and the CPU-side drift velocities.
 */
export interface MotesState {
  mesh: THREE.Points;
  material: THREE.ShaderMaterial;
  /** Per-mote drift velocities (x, y, z) — CPU-side, not a GPU attribute. */
  velocities: Float32Array;
}

/**
 * The volume motes drift through (world units, centred on the origin).
 */
const FIELD_XZ = 60;
const FIELD_TOP = 30;
const FIELD_BOTTOM = -2;

/**
 * Creates the drifting dust motes system.
 */
export function createMotes(scene: THREE.Scene, pixelRatio: number = 1, count: number = 140): MotesState {
  const moteGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;

    // Random position in a wide volume
    positions[i3] = (Math.random() - 0.5) * FIELD_XZ;
    positions[i3 + 1] = Math.random() * FIELD_TOP;
    positions[i3 + 2] = (Math.random() - 0.5) * FIELD_XZ;

    // Very gentle downward drift with a whisper of lateral sway
    velocities[i3] = (Math.random() - 0.5) * 0.015;
    velocities[i3 + 1] = -0.03 - Math.random() * 0.03;
    velocities[i3 + 2] = (Math.random() - 0.5) * 0.015;
  }

  moteGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const moteMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xcfc8bc) },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: MOTE_VERTEX_SHADER,
    fragmentShader: MOTE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });

  const motes = new THREE.Points(moteGeometry, moteMaterial);
  scene.add(motes);

  return {
    mesh: motes,
    material: moteMaterial,
    velocities,
  };
}

/**
 * Updates the motes (drifting animation, respawn at the top).
 */
export function updateMotes(motes: MotesState, deltaTime: number): void {
  // Wrap at a multiple of 2π so the sway phase stays continuous and the
  // float32 uniform keeps precision over long sessions.
  motes.material.uniforms['uTime'].value = (motes.material.uniforms['uTime'].value + deltaTime) % (200 * Math.PI);

  const positions = motes.mesh.geometry.attributes['position'].array as Float32Array;
  const velocities = motes.velocities;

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

  motes.mesh.geometry.attributes['position'].needsUpdate = true;
}

/**
 * Mote vertex shader — gently swaying point sprite, distance-faded and
 * HiDPI-sized.
 */
const MOTE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;

  varying float vAlpha;

  void main() {
    vec3 pos = position;

    // Gentle swaying
    pos.x += sin(uTime * 1.4 + position.y * 0.1) * 0.08;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);

    // Fade out with camera distance (full inside ~45 units, gone by ~85)
    float viewDist = -mvPosition.z;
    vAlpha = 1.0 - smoothstep(45.0, 85.0, viewDist);

    // Screen-constant size, scaled for HiDPI, singularity-guarded.
    // Smaller than the old petals: these are dust, not confetti.
    float size = uPixelRatio * 110.0 / max(viewDist, 1.0);
    gl_PointSize = min(size, 20.0 * uPixelRatio);

    gl_Position = projectionMatrix * mvPosition;
  }
`;

/**
 * Mote fragment shader — soft round speck with a gentle edge.
 */
const MOTE_FRAGMENT_SHADER = `
  uniform vec3 uColor;

  varying float vAlpha;

  void main() {
    vec2 center = gl_PointCoord - vec2(0.5);
    float dist = length(center);

    float alpha = smoothstep(0.5, 0.15, dist) * vAlpha * 0.55;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(uColor, alpha);
  }
`;