/**
 * The copper sun — a round ball hanging in the open sky.
 *
 * The scene's single warm accent: the same copper family as the UI accent.
 * A real sphere (not a flat disc) with view-dependent limb darkening: the
 * face turned towards the camera glows at full copper, the rim fades into a
 * dark edge — so it reads as a round ball from any angle, and the cursor
 * ring can lie on its curved surface and tilt with it. Unlit (a custom
 * shader, not the scene lights) and fog-free, so it stays a crisp designed
 * accent in the haze.
 */

import * as THREE from 'three';

/** Ball radius in world units. */
const SUN_RADIUS = 2;

/**
 * Sphere state — holds reference to the sun mesh.
 */
export interface SphereState {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

/**
 * Creates the floating copper sun ball.
 */
export function createSphere(scene: THREE.Scene): SphereState {
  const sphereGeometry = new THREE.SphereGeometry(SUN_RADIUS, 64, 48);

  const sphereMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xb4643c) },
    },
    vertexShader: SUN_VERTEX_SHADER,
    fragmentShader: SUN_FRAGMENT_SHADER,
  });

  const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
  // High in the open sky left of the stack — visible beside the card and
  // above the monolith row, never hidden behind the DOM overlay.
  sphere.position.set(-14, 11.5, -26);

  scene.add(sphere);

  return {
    mesh: sphere,
    material: sphereMaterial,
  };
}

/**
 * Sun vertex shader — world-space normal + position for the limb shading.
 */
const SUN_VERTEX_SHADER = `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Sun fragment shader — limb darkening: full copper where the surface faces
 * the camera, fading to a dark edge towards the silhouette. The gradient is
 * what makes the ball read as round (a flat colour would look like a disc).
 */
const SUN_FRAGMENT_SHADER = `
  uniform vec3 uColor;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(cameraPosition - vWorldPosition);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float shade = mix(0.42, 1.0, pow(facing, 0.7));

    gl_FragColor = vec4(uColor * shade, 1.0);
  }
`;

/**
 * Updates the sun (gentle floating bob; the ball never spins).
 */
export function updateSphere(sphere: SphereState, time: number): void {
  sphere.mesh.position.y = 11.5 + Math.sin(time * 0.4) * 0.25;
}