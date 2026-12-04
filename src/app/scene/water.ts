/**
 * Water — still water surface with cursor-reactive ripples.
 */

import * as THREE from 'three';

/**
 * Water state — holds references to water mesh and shader uniforms.
 */
export interface WaterState {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  rippleUniforms: {
    uTime: { value: number };
    uRippleCenter: { value: THREE.Vector2 };
    uRippleTime: { value: number };
  };
}

/**
 * Creates the water surface with planar reflection and cursor-reactive ripples.
 */
export function createWater(scene: THREE.Scene, width: number, height: number): WaterState {
  // Water plane (horizontal, below the card)
  const waterGeometry = new THREE.PlaneGeometry(width * 2, height * 2, 64, 64);
  
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRippleCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRippleTime: { value: 0 },
      uColor: { value: new THREE.Color(0xe9bdb7) },
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    opacity: 0.7,
  });

  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2;

  scene.add(water);

  return {
    mesh: water,
    material: waterMaterial,
    rippleUniforms: {
      uTime: waterMaterial.uniforms.uTime,
      uRippleCenter: waterMaterial.uniforms.uRippleCenter,
      uRippleTime: waterMaterial.uniforms.uRippleTime,
    },
  };
}

/**
 * Updates the water (ripple animation).
 */
export function updateWater(water: WaterState, deltaTime: number): void {
  water.material.uniforms.uTime.value += deltaTime;
}

/**
 * Triggers a ripple at the given position.
 */
export function triggerRipple(water: WaterState, x: number, y: number): void {
  water.rippleUniforms.uRippleCenter.value.set(x, y);
  water.rippleUniforms.uRippleTime.value = 0;
}

/**
 * Water vertex shader — basic displacement for ripples.
 */
const WATER_VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uRippleCenter;
  uniform float uRippleTime;
  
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
    
    pos.z += wave + ripple * 0.3;
    
    vElevation = wave + ripple;
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

/**
 * Water fragment shader — color and opacity.
 */
const WATER_FRAGMENT_SHADER = `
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
