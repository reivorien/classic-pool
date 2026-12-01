// The sky: an azure-to-haze gradient, two layers of sunlit high cloud and the
// sun disc. The sun is fixed, so gradient and clouds are rendered once into a
// cube map; the dome, reflections and haze then cost a texture lookup.
import * as THREE from 'three/webgpu';
import {
  Fn, vec2, vec3, vec4, float, positionLocal, normalize, mix, pow, max, dot, smoothstep, clamp, mx_noise_float, select, cubeTexture, pmremTexture,
} from 'three/tsl';
import { DAY } from './daylight.js';

const v3 = (a) => vec3(a[0], a[1], a[2]);

/** Cloudless sky radiance. The light bake evaluates the same curve (bake.wgsl.js). */
export const skyGradient = Fn(([dir]) => {
  const sun = v3(DAY.sunDir.toArray());
  const h = clamp(dir.y, 0, 1);
  const flat = normalize(dir.xz.add(vec2(1e-4, 0)));
  const toward = dot(flat, normalize(sun.xz)).mul(0.5).add(0.5);
  const low = mix(v3(DAY.horizon), v3(DAY.horizonSun), pow(toward, 3));
  const upper = mix(v3(DAY.mid), v3(DAY.zenith), smoothstep(0.16, 0.92, h));
  const col = mix(low, upper, pow(smoothstep(0, 0.44, h), 0.6)).toVar();
  const c = max(dot(dir, sun), 0);
  col.addAssign(v3(DAY.halo).mul(pow(c, 5).mul(0.2).add(pow(c, 40).mul(0.42))).mul(float(1).sub(h.mul(0.5))));
  // a band of bright summer mist rests on the horizon, warmer toward the sun
  const mist = mix(v3(DAY.haze), v3(DAY.mist), pow(toward, 3).mul(0.85).add(0.08));
  col.assign(mix(col, mist, smoothstep(0.2, 0.0, h).mul(0.72)));
  // under the horizon lies the misted city, not bare ground
  const below = mix(mist, v3(DAY.haze).mul(0.86), smoothstep(0.0, 0.3, dir.y.negate()));
  return select(dir.y.lessThan(0), below, col);
});

// fractal noise with a value in about [0, 1]
const fbm = (p, octaves) => {
  let q = p;
  let sum = float(0);
  let amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(mx_noise_float(q).mul(amp));
    q = q.mul(2.07).add(vec3(17.3, 9.1, 3.7));
    amp *= 0.55;
  }
  return sum.mul(0.75).add(0.5);
};

/** rgb cloud radiance, a coverage. */
const clouds = Fn(([dir]) => {
  const sun = v3(DAY.sunDir.toArray());
  // the cloud sheets are high above, seen in perspective
  const p = dir.xz.div(max(dir.y, 0).add(0.14));
  const c = Math.cos(0.62);
  const s = Math.sin(0.62);
  const w = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s)));
  const warp = vec2(fbm(vec3(p.mul(0.55), 1.3), 4), fbm(vec3(p.mul(0.55), 7.9), 4)).sub(0.5);
  // cirrus: long combed filaments gathered into broad drifts
  const drift = smoothstep(0.4, 0.76, fbm(vec3(w.x.mul(0.22).add(warp.x), w.y.mul(0.52).add(warp.y), 3.1), 5));
  const combed = fbm(vec3(w.x.mul(0.42).add(warp.x.mul(1.6)), w.y.mul(2.6).add(warp.y.mul(2.4)), 5.7), 6);
  const hair = fbm(vec3(w.x.mul(1.1).add(warp.y.mul(2.2)), w.y.mul(9.0).add(warp.x.mul(5.0)), 9.4), 4);
  const cirrus = drift.mul(smoothstep(0.34, 0.86, combed.mul(0.72).add(hair.mul(0.42))));
  // a thinner field of small rippled puffs
  const field = smoothstep(0.54, 0.78, fbm(vec3(p.mul(0.46).add(11.7), 2.2), 4));
  const grain = fbm(vec3(w.x.mul(3.4).add(warp.x.mul(3.0)), w.y.mul(5.1).add(warp.y.mul(2.0)), 4.4), 4);
  const puffs = field.mul(smoothstep(0.5, 0.74, grain));
  const alpha = clamp(cirrus.mul(0.9).add(puffs.mul(0.55)), 0, 0.93).mul(smoothstep(0.015, 0.24, dir.y));
  // forward scattering makes cloud near the sun glow warm
  const toward = max(dot(dir, sun), 0);
  const lit = v3(DAY.cloud).mul(float(0.82).add(pow(toward, 6).mul(0.8))).mul(mix(vec3(1), vec3(1.07, 1.0, 0.89), pow(toward, 3)));
  const shade = mix(lit.mul(vec3(0.8, 0.86, 0.99)), lit, smoothstep(0.15, 0.72, alpha));
  return vec4(shade, alpha);
});

const skyColor = Fn(([dirIn]) => {
  const dir = normalize(dirIn);
  const layer = clouds(dir);
  return mix(skyGradient(dir), layer.rgb, layer.a);
});

/**
 * Render the sky once. Returns the dome mesh, the cube map and a prefiltered
 * environment (without the sun disc) for image-based reflections.
 */
export function createSky(renderer, { size = 1024 } = {}) {
  const cube = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  cube.texture.name = 'sky';
  const bake = new THREE.Scene();
  const painter = new THREE.MeshBasicNodeMaterial();
  painter.side = THREE.BackSide;
  painter.depthWrite = false;
  painter.colorNode = skyColor(positionLocal);
  bake.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), painter));
  const rig = new THREE.CubeCamera(0.1, 100, cube);
  rig.update(renderer, bake);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromCubemap(cube.texture);

  const material = new THREE.MeshBasicNodeMaterial();
  material.side = THREE.BackSide;
  material.depthWrite = false;
  material.fog = false;
  const dir = normalize(positionLocal);
  const toSun = max(dot(dir, v3(DAY.sunDir.toArray())), 0);
  // 0.53 degree disc with a tight aureole
  const disc = smoothstep(0.999984, 0.999991, toSun).mul(38).add(pow(toSun, 2600).mul(1.4));
  material.colorNode = cubeTexture(cube.texture, dir).rgb.add(v3(DAY.sunColor).mul(disc));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 24), material);
  dome.name = 'sky';
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  return {
    dome,
    cube: cube.texture,
    environment: environment.texture,
    /** Sky radiance (clouds included) in a world direction, for reflections. */
    sample: (direction, roughness = float(0.02)) => pmremTexture(environment.texture, direction, roughness),
  };
}
