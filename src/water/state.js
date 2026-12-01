// Constants and uniforms shared by everything that interacts with the water.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { DAY } from '../lighting/daylight.js';

const ETA = 1 / 1.333;
const sun = DAY.sunDir;
const cosi = sun.y;
// sunlight direction below a flat surface
const refracted = sun.clone().multiplyScalar(-ETA);
refracted.y += ETA * cosi - Math.sqrt(1 - ETA * ETA * (1 - cosi * cosi));

export const water = {
  sunDir: uniform(sun.clone()), // toward the sun, world space
  refracted: uniform(refracted),
  sunE: uniform(new THREE.Vector3(...DAY.sunColor).multiplyScalar(DAY.sunIntensity)),
  skyLight: uniform(new THREE.Vector3(...DAY.zenith).multiplyScalar(0.4).add(new THREE.Vector3(...DAY.mid).multiplyScalar(0.4)).add(new THREE.Vector3(...DAY.horizon).multiplyScalar(0.2)).multiplyScalar(Math.PI)), // open-sky irradiance on the surface
  underwater: uniform(0), // 1 while the camera is submerged
};

export const REFRACTED_SUN = refracted;
