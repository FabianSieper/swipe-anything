/**
 * The card gallery — the thematic backdrop.
 *
 * Giant card-like monoliths stand in the still water behind the stage, like
 * an oversized deck of trading cards propped up as architecture. A graphite
 * slab and a copper slab punctuate the bone/stone row — the same material
 * story as the UI (paper, ink, copper accent), and the slabs' reflections
 * finally give the water a real subject.
 *
 * Everything stands on the water surface (y = -2). The two soft fill lights
 * replace the old "sky window" setup and keep the space evenly lit.
 */

import * as THREE from 'three';

/**
 * The water surface level — the gallery stands on it.
 */
const WATER_LEVEL = -2;

/**
 * Slab material roles — bone paper, warm stone, ink graphite, copper accent.
 */
type SlabMaterial = 'bone' | 'stone' | 'graphite' | 'copper';

/**
 * One monolith: where it stands, how big it is, how it faces the camera and
 * which material it wears. The row forms a shallow arc around the stage.
 */
interface SlabSpec {
  x: number;
  z: number;
  width: number;
  /** Card-like proportions: height ≈ width × 1.5. */
  height: number;
  rotY: number;
  material: SlabMaterial;
}

const SLABS: SlabSpec[] = [
  { x: -13.5, z: -9.5, width: 4.0, height: 6.2, rotY: 0.52, material: 'stone' },
  { x: -8.6, z: -12.5, width: 4.8, height: 7.4, rotY: 0.34, material: 'bone' },
  { x: -3.4, z: -14.5, width: 4.4, height: 6.8, rotY: 0.17, material: 'graphite' },
  { x: 2.2, z: -15.0, width: 5.0, height: 7.8, rotY: -0.13, material: 'bone' },
  { x: 7.6, z: -13.0, width: 4.4, height: 6.9, rotY: -0.31, material: 'copper' },
  { x: 12.6, z: -10.0, width: 3.8, height: 6.0, rotY: -0.5, material: 'stone' },
];

/**
 * Builds one slab material per role. Metalness stays low on purpose: without
 * an environment map a metallic surface has nothing to reflect — the copper
 * accent reads through its hue and a whisper of emissive warmth instead.
 */
function slabMaterial(role: SlabMaterial): THREE.MeshStandardMaterial {
  switch (role) {
    case 'bone':
      return new THREE.MeshStandardMaterial({ color: 0xe9e5de, roughness: 0.55, metalness: 0.05 });
    case 'stone':
      return new THREE.MeshStandardMaterial({ color: 0xd9d5cf, roughness: 0.62, metalness: 0.05 });
    case 'graphite':
      return new THREE.MeshStandardMaterial({ color: 0x35322e, roughness: 0.45, metalness: 0.2 });
    case 'copper':
      return new THREE.MeshStandardMaterial({
        color: 0xb4643c,
        roughness: 0.38,
        metalness: 0.3,
        emissive: 0x3a1e0e,
        emissiveIntensity: 0.25,
      });
  }
}

/**
 * A rounded-rectangle slab geometry (card silhouette), centred on the origin
 * in x/y and on the extrusion axis in z, with a soft bevelled edge.
 */
function slabGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const r = width * 0.09; // card corner radius
  const w = width;
  const h = height;

  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 6,
  });
  // Centre the extrusion on z so the slab stands symmetrically.
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/**
 * Creates the card gallery: the monolith row plus the two soft fill lights.
 * Returns the slab meshes — they are the scene's raycast surfaces for the
 * cursor ring (the sky is intentionally not one of them).
 */
export function createGallery(scene: THREE.Scene): THREE.Mesh[] {
  const gallery = new THREE.Group();
  const slabs: THREE.Mesh[] = [];

  for (const spec of SLABS) {
    const slab = new THREE.Mesh(slabGeometry(spec.width, spec.height, 0.35), slabMaterial(spec.material));
    // Feet rest in the water: centre at half the height above the surface.
    slab.position.set(spec.x, WATER_LEVEL + spec.height / 2, spec.z);
    slab.rotation.y = spec.rotY;
    gallery.add(slab);
    slabs.push(slab);
  }

  // Soft even fill from above-left and above-right (no harsh undersides).
  const fillLeft = new THREE.DirectionalLight(0xffffff, 0.7);
  fillLeft.position.set(-10, 20, 5);
  gallery.add(fillLeft);

  const fillRight = new THREE.DirectionalLight(0xfff6ec, 0.5);
  fillRight.position.set(10, 20, -5);
  gallery.add(fillRight);

  scene.add(gallery);
  return slabs;
}