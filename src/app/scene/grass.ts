/**
 * Grass — instanced wind-blown grass blades.
 */

import * as THREE from 'three';

/**
 * Grass state — holds reference to grass mesh.
 */
export interface GrassState {
  mesh: THREE.InstancedMesh;
  material: THREE.ShaderMaterial;
}

/**
 * Creates instanced wind-blown grass blades.
 */
export function createGrass(scene: THREE.Scene, count: number = 500): GrassState {
  // Grass blade geometry (thin triangle)
  const bladeGeometry = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    -0.05, 0, 0,
    0.05, 0, 0,
    0, 0.5, 0,
  ]);

  const normals = new Float32Array([
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
  ]);

  const uvs = new Float32Array([
    0, 0,
    1, 0,
    0.5, 1,
  ]);

  bladeGeometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  bladeGeometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  bladeGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  const grassMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xc5c5c5) },
    },
    vertexShader: GRASS_VERTEX_SHADER,
    fragmentShader: GRASS_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.1,
  });

  const grass = new THREE.InstancedMesh(bladeGeometry, grassMaterial, count);
  grass.position.set(0, -2, -6);

  // Instance matrix for random positioning and rotation
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 40;
    const z = (Math.random() - 0.5) * 40 - 10;
    const rotation = Math.random() * Math.PI * 2;
    const bladeScale = 0.8 + Math.random() * 0.4;

    position.set(x, 0, z);
    quaternion.setFromAxisAngle(axis, rotation);
    scale.set(1, bladeScale, 1);
    matrix.compose(position, quaternion, scale);

    grass.setMatrixAt(i, matrix);
  }

  grass.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  scene.add(grass);

  return {
    mesh: grass,
    material: grassMaterial,
  };
}

/**
 * Updates the grass (wind animation).
 */
export function updateGrass(grass: GrassState, deltaTime: number): void {
  // Wrap at a multiple of 2π so the wind phase stays continuous and the
  // float32 uniform keeps precision over long sessions.
  grass.material.uniforms['uTime'].value =
    (grass.material.uniforms['uTime'].value + deltaTime) % (200 * Math.PI);
}

/**
 * Grass vertex shader — wind displacement.
 */
const GRASS_VERTEX_SHADER = `
  uniform float uTime;
  
  varying vec2 vUv;
  
  void main() {
    vUv = uv;
    
    vec3 pos = position;
    
    // Wind displacement (stronger at tip)
    float windStrength = uv.y;
    float wind = sin(uTime * 2.0 + position.x * 0.5) * 0.1 * windStrength;
    
    pos.x += wind;
    
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
  }
`;

/**
 * Grass fragment shader — color gradient.
 */
const GRASS_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  
  varying vec2 vUv;
  
  void main() {
    // Gradient from base to tip
    vec3 color = uColor;
    color *= 0.5 + vUv.y * 0.5;
    
    gl_FragColor = vec4(color, 1.0);
  }
`;
