/**
 * Mountains — two silhouette ranges standing in the water at the far end of
 * the horizon.
 *
 * The ranges are flat unlit shapes (no shading detail — they read as
 * atmospheric silhouettes, not terrain) that the scene fog dissolves into
 * the sky: the near range stays a recognisable ridge, the far range is a
 * ghost behind it. Because the water is a real reflector, both ranges also
 * appear in the water's reflection near the horizon — the depth cue that
 * makes the enlarged water surface read as endless.
 *
 * The silhouettes are generated from a fixed seed, so the horizon looks the
 * same on every load (and in every screenshot test).
 */

import * as THREE from 'three';

/**
 * One mountain range: how far back it stands, its peak band, its tint and
 * how wide it must be to span the camera's view at that depth.
 */
interface RidgeSpec {
  z: number;
  /** Minimum / maximum peak height above the water line (world units). */
  minHeight: number;
  maxHeight: number;
  color: number;
  /** Half-width — must cover the frustum at `z` with margin. */
  halfWidth: number;
  /** Seed for the ridge's peak sequence. */
  seed: number;
}

const RIDGES: RidgeSpec[] = [
  { z: -140, minHeight: 7, maxHeight: 17, color: 0xc9c2b4, halfWidth: 300, seed: 7 },
  { z: -195, minHeight: 13, maxHeight: 28, color: 0xdcd6cb, halfWidth: 360, seed: 21 },
];

/** The water line the ranges stand in (same level as the gallery). */
const WATER_LEVEL = -2;

/**
 * Deterministic PRNG (mulberry32) — the horizon must not reshuffle between
 * loads, so no Math.random here.
 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds one ridge's silhouette polygon: a run of peaks and valleys across
 * the full half-width, closed along the water line.
 */
function ridgeGeometry(spec: RidgeSpec): THREE.ShapeGeometry {
  const random = seededRandom(spec.seed);
  const shape = new THREE.Shape();

  shape.moveTo(-spec.halfWidth, 0);

  let x = -spec.halfWidth;
  while (x < spec.halfWidth) {
    // Each step is either a climb to a peak or a drop to a valley; peaks
    // alternate heights so the skyline never looks like a sawtooth.
    const step = 14 + random() * 22;
    const peak = spec.minHeight + random() * (spec.maxHeight - spec.minHeight);
    const valley = random() * spec.minHeight * 0.35;

    shape.lineTo(x + step * 0.5, peak);
    shape.lineTo(x + step, valley);
    x += step;
  }

  shape.lineTo(spec.halfWidth, 0);
  shape.closePath();

  return new THREE.ShapeGeometry(shape, 1);
}

/**
 * Creates both mountain ranges (standing in the water at the horizon).
 * The ranges are backdrop only — they are deliberately not raycast targets.
 */
export function createMountains(scene: THREE.Scene): void {
  for (const spec of RIDGES) {
    const material = new THREE.MeshBasicMaterial({ color: spec.color, fog: true });
    const ridge = new THREE.Mesh(ridgeGeometry(spec), material);
    ridge.position.set(0, WATER_LEVEL, spec.z);
    ridge.userData['cursor'] = false; // never a ring target
    scene.add(ridge);
  }
}