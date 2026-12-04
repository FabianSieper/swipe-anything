/**
 * Petals — falling cherry blossom petals.
 */

import * as THREE from 'three';

/**
 * Petals state — holds reference to petal system.
 */
export interface PetalsState {
  mesh: THREE.Points;
  material: THREE.ShaderMaterial;
}

/**
 * Creates the falling petals system.
 */
export function createPetals(scene: THREE.Scene, count: number = 200): PetalsState {
  const petalGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const rotations = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;

    // Random position in a wide volume
    positions[i3] = (Math.random() - 0.5) * 60;
    positions[i3 + 1] = Math.random() * 30;
    positions[i3 + 2] = (Math.random() - 0.5) * 60;

    // Gentle downward velocity
    velocities[i3] = (Math.random() - 0.5) * 0.02;
    velocities[i3 + 1] = -0.05 - Math.random() * 0.05;
    velocities[i3 + 2] = (Math.random() - 0.5) * 0.02;

    rotations[i] = Math.random() * Math.PI * 2;
  }

  petalGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  petalGeometry.setAttribute('velocity', new THREE.BufferAttribute(velocities, 3));
  petalGeometry.setAttribute('rotation', new THREE.BufferAttribute(rotations, 1));

  const petalMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xf6c8c3) },
    },
    vertexShader: PETAL_VERTEX_SHADER,
    fragmentShader: PETAL_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const petals = new THREE.Points(petalGeometry, petalMaterial);
  scene.add(petals);

  return {
    mesh: petals,
    material: petalMaterial,
  };
}

/**
 * Updates the petals (falling animation).
 */
export function updatePetals(petals: PetalsState, deltaTime: number): void {
  petals.material.uniforms['uTime'].value += deltaTime;

  const positions = petals.mesh.geometry.attributes['position'].array as Float32Array;
  const velocities = petals.mesh.geometry.attributes['velocity'].array as Float32Array;
  const rotations = petals.mesh.geometry.attributes['rotation'].array as Float32Array;

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] += velocities[i] * deltaTime;
    positions[i + 1] += velocities[i + 1] * deltaTime;
    positions[i + 2] += velocities[i + 2] * deltaTime;

    // Reset if below ground
    if (positions[i + 1] < -2) {
      positions[i] = (Math.random() - 0.5) * 60;
      positions[i + 1] = 30;
      positions[i + 2] = (Math.random() - 0.5) * 60;
    }

    // Gentle rotation
    rotations[i / 3] += deltaTime * 0.5;
  }

  petals.mesh.geometry.attributes['position'].needsUpdate = true;
  petals.mesh.geometry.attributes['rotation'].needsUpdate = true;
}

/**
 * Petal vertex shader — point sprite with rotation.
 */
const PETAL_VERTEX_SHADER = `
  uniform float uTime;
  
  attribute vec3 velocity;
  attribute float rotation;
  
  varying float vAlpha;
  
  void main() {
    vec3 pos = position;
    
    // Gentle swaying
    pos.x += sin(uTime * 2.0 + position.y * 0.1) * 0.1;
    
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    
    // Fade out at distance
    vAlpha = smoothstep(0.0, 10.0, 1.0 - abs(mvPosition.z) / 50.0);
    
    gl_PointSize = 8.0 * (1.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

/**
 * Petal fragment shader — soft circular particle.
 */
const PETAL_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  
  varying float vAlpha;
  
  void main() {
    // Soft circular particle
    vec2 center = gl_PointCoord - vec2(0.5);
    float dist = length(center);
    
    float alpha = smoothstep(0.5, 0.0, dist) * vAlpha;
    
    gl_FragColor = vec4(uColor, alpha);
  }
`;
