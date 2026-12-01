// The one lighting rig: a clear summer afternoon. The sun never moves, so the
// sky, the light bake, shadows, reflection probes and the sun-shaft volume are
// all computed once at start-up.
import * as THREE from 'three/webgpu';

/** Direction toward the sun. Azimuth in degrees from +Z (south) toward +X. */
export function dirFrom(azimuth, elevation) {
  const a = THREE.MathUtils.degToRad(azimuth);
  const e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

// west of south: the light comes over the left-hand (blue) parapet in the hero
// view, rakes across the pool and pours into the red wing's archways
export const SUN_AZIMUTH = -61;
export const SUN_ELEVATION = 43;

export const DAY = Object.freeze({
  sunDir: dirFrom(SUN_AZIMUTH, SUN_ELEVATION),
  // warm golden-white key light
  sunColor: [1.0, 0.885, 0.715],
  sunIntensity: 5.5,
  // sky, linear radiance: deep azure overhead melting into a luminous hazy horizon
  zenith: [0.014, 0.085, 0.43],
  mid: [0.115, 0.33, 0.8],
  horizon: [0.66, 0.82, 1.02],
  horizonSun: [1.08, 1.02, 0.93],
  ground: [0.23, 0.26, 0.3],
  halo: [0.62, 0.5, 0.34],
  cloud: [1.08, 1.07, 1.09],
  // aerial perspective over the city
  haze: [0.68, 0.82, 1.04],
  // the sunlit side of the summer mist
  mist: [1.18, 1.08, 0.92],
  // extra warmth in light bounced off sunlit floors (used by the bake)
  floorBounce: [2.0, 1.62, 1.18],
  exposure: 0.6,
  // recessed ceiling panels in the halls
  lampLevel: 0.92,
});
