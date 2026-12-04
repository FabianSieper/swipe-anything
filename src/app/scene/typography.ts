/**
 * Cursor-reactive typography — warped title that reacts to cursor position.
 */

import * as THREE from 'three';

/**
 * Typography state — holds references to typography meshes.
 */
export interface TypographyState {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

/**
 * Creates the cursor-reactive typography (warped title).
 */
export function createTypography(scene: THREE.Scene): TypographyState {
  // Create a plane for the title
  const geometry = new THREE.PlaneGeometry(10, 2, 32, 32);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uColor: { value: new THREE.Color(0x1a1a1a) },
    },
    vertexShader: TYPOGRAPHY_VERTEX_SHADER,
    fragmentShader: TYPOGRAPHY_FRAGMENT_SHADER,
    transparent: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, 8, -15);

  scene.add(mesh);

  return {
    mesh,
    material,
  };
}

/**
 * Updates the typography (cursor-reactive warping).
 */
export function updateTypography(typography: TypographyState, deltaTime: number, mouse: THREE.Vector2): void {
  typography.material.uniforms.uTime.value += deltaTime;
  typography.material.uniforms.uMouse.value.copy(mouse);
}

/**
 * Typography vertex shader — cursor-reactive warping.
 */
const TYPOGRAPHY_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uMouse;
  
  varying vec2 vUv;
  varying float vDisplacement;
  
  void main() {
    vUv = uv;
    
    vec3 pos = position;
    
    // Cursor-reactive displacement
    float dist = distance(uv, uMouse);
    float influence = smoothstep(0.5, 0.0, dist);
    
    // Warping effect (like ink in water)
    float wave = sin(uv.x * 10.0 + uTime * 2.0) * 0.1;
    float ripple = sin(dist * 20.0 - uTime * 3.0) * 0.1;
    
    pos.z += (wave + ripple) * influence;
    pos.x += sin(uTime * 1.5 + uv.y * 5.0) * 0.05 * influence;
    
    vDisplacement = influence;
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

/**
 * Typography fragment shader — color and opacity.
 */
const TYPOGRAPHY_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uTime;
  
  varying vec2 vUv;
  varying float vDisplacement;
  
  void main() {
    // Base color with displacement-based brightness
    vec3 color = uColor;
    color += vDisplacement * 0.5;
    
    // Gentle opacity variation
    float alpha = 0.8 + vDisplacement * 0.2;
    
    gl_FragColor = vec4(color, alpha);
  }
`;
