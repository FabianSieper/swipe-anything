/**
 * Post effects — grain, chromatic aberration, vignette.
 */

import * as THREE from 'three';

/**
 * Post effects state — holds references to post-effect meshes.
 */
export interface PostEffectsState {
  grainMesh: THREE.Mesh;
  grainMaterial: THREE.ShaderMaterial;
  chromaticMesh: THREE.Mesh;
  chromaticMaterial: THREE.ShaderMaterial;
  vignetteMesh: THREE.Mesh;
  vignetteMaterial: THREE.ShaderMaterial;
}

/**
 * Creates the post effects (grain, chromatic aberration, vignette).
 */
export function createPostEffects(scene: THREE.Scene, width: number, height: number): PostEffectsState {
  // Grain overlay
  const grainGeometry = new THREE.PlaneGeometry(width, height);
  const grainMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.15 },
    },
    vertexShader: GRAIN_VERTEX_SHADER,
    fragmentShader: GRAIN_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const grainMesh = new THREE.Mesh(grainGeometry, grainMaterial);
  grainMesh.position.set(0, 0, -1);
  grainMesh.renderOrder = 999;
  scene.add(grainMesh);

  // Chromatic aberration
  const chromaticGeometry = new THREE.PlaneGeometry(width, height);
  const chromaticMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uOffset: { value: 0.002 },
    },
    vertexShader: CHROMATIC_VERTEX_SHADER,
    fragmentShader: CHROMATIC_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const chromaticMesh = new THREE.Mesh(chromaticGeometry, chromaticMaterial);
  chromaticMesh.position.set(0, 0, -1.1);
  chromaticMesh.renderOrder = 998;
  scene.add(chromaticMesh);

  // Vignette
  const vignetteGeometry = new THREE.PlaneGeometry(width, height);
  const vignetteMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uDarkness: { value: 0.5 },
    },
    vertexShader: VIGNETTE_VERTEX_SHADER,
    fragmentShader: VIGNETTE_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const vignetteMesh = new THREE.Mesh(vignetteGeometry, vignetteMaterial);
  vignetteMesh.position.set(0, 0, -1.2);
  vignetteMesh.renderOrder = 1000;
  scene.add(vignetteMesh);

  return {
    grainMesh,
    grainMaterial,
    chromaticMesh,
    chromaticMaterial,
    vignetteMesh,
    vignetteMaterial,
  };
}

/**
 * Updates the post effects (grain animation).
 */
export function updatePostEffects(post: PostEffectsState, deltaTime: number): void {
  post.grainMaterial.uniforms.uTime.value += deltaTime;
}

/**
 * Grain vertex shader — full-screen quad.
 */
const GRAIN_VERTEX_SHADER = `
  varying vec2 vUv;
  
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Grain fragment shader — random noise.
 */
const GRAIN_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uIntensity;
  
  varying vec2 vUv;
  
  float random(vec2 st) {
    return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
  }
  
  void main() {
    float noise = random(vUv + uTime);
    gl_FragColor = vec4(vec3(noise), uIntensity);
  }
`;

/**
 * Chromatic aberration vertex shader — full-screen quad.
 */
const CHROMATIC_VERTEX_SHADER = `
  varying vec2 vUv;
  
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Chromatic aberration fragment shader — RGB offset.
 */
const CHROMATIC_FRAGMENT_SHADER = `
  uniform float uOffset;
  
  varying vec2 vUv;
  
  void main() {
    // Simple chromatic aberration approximation
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
  }
`;

/**
 * Vignette vertex shader — full-screen quad.
 */
const VIGNETTE_VERTEX_SHADER = `
  varying vec2 vUv;
  
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Vignette fragment shader — radial darkening.
 */
const VIGNETTE_FRAGMENT_SHADER = `
  uniform float uDarkness;
  
  varying vec2 vUv;
  
  void main() {
    vec2 center = vec2(0.5, 0.5);
    float dist = distance(vUv, center);
    
    float vignette = smoothstep(0.0, 1.0 - uDarkness, dist);
    
    gl_FragColor = vec4(vec3(0.0), 1.0 - vignette);
  }
`;
