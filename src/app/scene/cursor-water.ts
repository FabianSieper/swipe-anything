/**
 * Cursor-reactive water — planar reflection + fluid ripple simulation.
 */

import * as THREE from 'three';

/**
 * Water state — holds references to water mesh and shader uniforms.
 */
export interface CursorWaterState {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  reflectionMesh: THREE.Mesh;
  reflectionMaterial: THREE.ShaderMaterial;
  rippleUniforms: {
    uTime: { value: number };
    uRippleCenter: { value: THREE.Vector2 };
    uRippleTime: { value: number };
    uCursor: { value: THREE.Vector2 };
  };
}

/**
 * Creates the cursor-reactive water surface with planar reflection.
 */
export function createCursorWater(scene: THREE.Scene, width: number, height: number): CursorWaterState {
  // Water plane (horizontal, below the card)
  const waterGeometry = new THREE.PlaneGeometry(width * 2, height * 2, 128, 128);
  
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRippleCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRippleTime: { value: 0 },
      uCursor: { value: new THREE.Vector2(0.5, 0.5) },
      uColor: { value: new THREE.Color(0xe9bdb7) },
    },
    vertexShader: CURSOR_WATER_VERTEX_SHADER,
    fragmentShader: CURSOR_WATER_FRAGMENT_SHADER,
    transparent: true,
    opacity: 0.7,
  });

  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2;

  scene.add(water);

  // Reflection mesh (simple plane below water)
  const reflectionGeometry = new THREE.PlaneGeometry(width * 2, height * 2);
  const reflectionMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xe9bdb7) },
    },
    vertexShader: REFLECTION_VERTEX_SHADER,
    fragmentShader: REFLECTION_FRAGMENT_SHADER,
    transparent: true,
    opacity: 0.3,
  });

  const reflection = new THREE.Mesh(reflectionGeometry, reflectionMaterial);
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.y = -2.1;

  scene.add(reflection);

  return {
    mesh: water,
    material: waterMaterial,
    reflectionMesh: reflection,
    reflectionMaterial,
    rippleUniforms: {
      uTime: waterMaterial.uniforms.uTime,
      uRippleCenter: waterMaterial.uniforms.uRippleCenter,
      uRippleTime: waterMaterial.uniforms.uRippleTime,
      uCursor: waterMaterial.uniforms.uCursor,
    },
  };
}

/**
 * Updates the cursor-reactive water (ripple animation).
 */
export function updateCursorWater(water: CursorWaterState, deltaTime: number, mouse: THREE.Vector2): void {
  water.material.uniforms.uTime.value += deltaTime;
  water.rippleUniforms.uCursor.value.copy(mouse);
}

/**
 * Triggers a ripple at the given position.
 */
export function triggerWaterRipple(water: CursorWaterState, x: number, y: number): void {
  water.rippleUniforms.uRippleCenter.value.set(x, y);
  water.rippleUniforms.uRippleTime.value = 0;
}

/**
 * Cursor water vertex shader — fluid ripple simulation.
 */
const CURSOR_WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uRippleCenter;
  uniform float uRippleTime;
  uniform vec2 uCursor;
  
  varying vec2 vUv;
  varying float vElevation;
  
  void main() {
    vUv = uv;
    
    vec3 pos = position;
    
    // Base gentle waves
    float wave = sin(pos.x * 0.5 + uTime) * 0.05 + sin(pos.y * 0.5 + uTime * 0.7) * 0.05;
    
    // Ripple from cursor
    float dist = distance(uv, uRippleCenter);
    float rippleTime = uRippleTime;
    float ripple = sin(dist * 20.0 - rippleTime * 5.0) * exp(-dist * 5.0) * exp(-rippleTime * 2.0);
    
    // Cursor influence (push down when cursor is close)
    float cursorDist = distance(uv, uCursor);
    float cursorInfluence = smoothstep(0.3, 0.0, cursorDist);
    
    pos.z += wave + ripple * 0.3 - cursorInfluence * 0.2;
    
    vElevation = wave + ripple;
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

/**
 * Cursor water fragment shader — color and opacity.
 */
const CURSOR_WATER_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uTime;
  
  varying vec2 vUv;
  varying float vElevation;
  
  void main() {
    // Base color with elevation-based brightness
    vec3 color = uColor;
    color += vElevation * 0.5;
    
    // Gentle opacity variation
    float alpha = 0.7 + vElevation * 0.3;
    
    gl_FragColor = vec4(color, alpha);
  }
`;

/**
 * Reflection vertex shader — basic plane.
 */
const REFLECTION_VERTEX_SHADER = `
  varying vec2 vUv;
  
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Reflection fragment shader — simple color.
 */
const REFLECTION_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  
  varying vec2 vUv;
  
  void main() {
    gl_FragColor = vec4(uColor, 0.3);
  }
`;
