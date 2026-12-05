/**
 * Sky — background gradient (warm stone zenith over a bone horizon).
 *
 * The dome is large enough to contain the whole world (the water's far
 * corners and the mountain ranges), and its horizon band uses the exact
 * scene-fog colour — so the fogged-out far end of the water melts into the
 * sky without a visible seam, and the pool reads as endless.
 */

import * as THREE from 'three';

/** Radius of the sky dome — covers every visible world geometry. */
const SKY_RADIUS = 480;

/**
 * Sky state — holds reference to sky mesh.
 */
export interface SkyState {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

/**
 * Creates the sky background (stone-to-bone gradient).
 */
export function createSky(scene: THREE.Scene): SkyState {
  const skyGeometry = new THREE.SphereGeometry(SKY_RADIUS, 32, 32);

  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColorTop: { value: new THREE.Color(0xd9d3c9) },
      // Exactly the scene-fog colour (scene.ts) — the horizon must be
      // seamless where the fogged water ends.
      uColorBottom: { value: new THREE.Color(0xe6e1d9) },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
  });

  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.position.set(0, 0, 0);

  scene.add(sky);

  return {
    mesh: sky,
    material: skyMaterial,
  };
}

/**
 * Sky vertex shader — pass position to fragment.
 */
const SKY_VERTEX_SHADER = `
  varying vec3 vWorldPosition;
  
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Sky fragment shader — vertical gradient.
 */
const SKY_FRAGMENT_SHADER = `
  uniform vec3 uColorTop;
  uniform vec3 uColorBottom;
  
  varying vec3 vWorldPosition;
  
  void main() {
    float h = normalize(vWorldPosition).y;
    float t = h * 0.5 + 0.5;
    
    vec3 color = mix(uColorBottom, uColorTop, t);
    
    gl_FragColor = vec4(color, 1.0);
  }
`;
