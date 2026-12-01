// Crepuscular sun shafts, ray-marched at half resolution and upsampled by depth.
//
// Above water the march reads the sun-visibility volume, so real geometry cuts
// the beams, and carves them further into sheets that run parallel to the
// sunlight with dark gaps between. Only the halls hold any haze of their own:
// out in the courtyard the air stays clear apart from the beams themselves.
//
// Underwater, rays of focused light fan down from the rippled surface along the
// refracted sun, shaded by the raft.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, vec2, vec3, vec4, float, uniform, screenUV, screenCoordinate, getViewPosition, length, dot, max, min, step, smoothstep, abs,
  clamp, exp, pow, mix, select, texture, rtt, interleavedGradientNoise, frameId, screenSize, sin,
} from 'three/tsl';
import { DAY } from './daylight.js';
import { WATER_Y, POOL, WADE, OPENINGS, CEIL_Y } from '../config.js';
import { water, REFRACTED_SUN } from '../water/state.js';
import { ABSORB } from '../water/lightfx.js';
import { raftShade } from '../water/raft.js';
import { waterTime } from '../water/waves.js';

const BOUNDS_MIN = [-10.9, 0.0, -13.9];
const BOUNDS_MAX = [10.9, 5.2, 13.9];

// interleaved gradient noise, stepped through a golden-ratio sequence each frame
const jitterNode = () => interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238)));

export function createVolumetrics({ camera, gi, noise, caustics, depth }) {
  const world = uniform(camera.matrixWorld);
  const inverse = uniform(camera.projectionMatrixInverse);
  const eye = uniform(camera.position);
  const strength = uniform(1);

  const inBox = (p, x0, x1, y0, y1, z0, z1, soft) =>
    smoothstep(x0 - soft, x0 + soft, p.x).mul(smoothstep(x1 + soft, x1 - soft, p.x))
      .mul(smoothstep(y0 - soft, y0 + soft, p.y)).mul(smoothstep(y1 + soft, y1 - soft, p.y))
      .mul(smoothstep(z0 - soft, z0 + soft, p.z)).mul(smoothstep(z1 + soft, z1 - soft, p.z));

  // two axes across the sun: anything varying only along them makes straight beams
  const across = new THREE.Vector3().crossVectors(DAY.sunDir, new THREE.Vector3(0, 1, 0)).normalize();
  const upward = new THREE.Vector3().crossVectors(across, DAY.sunDir).normalize();
  const beamSpace = (p) => vec2(dot(p, vec3(across.x, across.y, across.z)), dot(p, vec3(upward.x, upward.y, upward.z)));
  const grain = (uv) => texture(noise, uv).level(0);

  /** vec2 of scattering at p: x in the halls and thresholds, y in the courtyard beams. */
  const sun = DAY.sunDir;
  const density = (p) => {
    const q = beamSpace(p);
    const t = waterTime;
    // indoors: broken, dusty rays, with nothing at all between them
    const a = grain(q.mul(vec2(0.2, 0.31)).add(vec2(t.mul(0.0028), t.mul(-0.0017))));
    const rays = smoothstep(0.52, 0.61, a.g.mul(0.62).add(a.b.mul(0.38)));
    const hall = inBox(p.abs(), 5.25, 9.85, -1, CEIL_Y, 0, 13.8, 0.25).mul(step(p.z, 7.8));
    const mouth = abs(p.x);
    let door = float(0);
    for (const [z0, z1] of OPENINGS) door = max(door, inBox(vec3(mouth, p.y, p.z), 5.3, 7.6, -1, 2.55, z0 - 0.5, z1 + 0.3, 0.35));
    const indoor = hall.mul(0.028).add(door.mul(0.024)).mul(rays.mul(2.8));
    // courtyard: the light that only just clears the blue parapet, followed back
    // to where it crossed it, and split by the height of that crossing into
    // separate sheets. They run along the wall, so a view down the courtyard
    // looks along them and the dark gaps between stay open
    const back = p.x.add(5.0).div(-sun.x);
    const crossY = p.y.add(back.mul(sun.y));
    const crossZ = p.z.add(back.mul(sun.z));
    const skim = smoothstep(3.82, 3.98, crossY).mul(smoothstep(6.4, 4.5, crossY));
    const b = grain(vec2(crossZ.mul(0.07).add(t.mul(0.0012)), crossY.mul(0.11)));
    const v = crossY.add(b.r.sub(0.5).mul(0.55)).add(t.mul(0.006));
    const comb = sin(v.mul(9.4)).mul(0.62).add(sin(v.mul(15.7).add(2.1)).mul(0.38));
    const blades = smoothstep(0.36, 0.7, comb).mul(smoothstep(0.32, 0.68, b.g).mul(0.7).add(0.3));
    // reaching back over the parapet itself, where the sheets are born
    const court = inBox(p, -6.4, 0.4, 0.55, 5.4, -9.2, 5.6, 0.8).mul(skim).mul(blades);
    return vec2(indoor, court.mul(0.52));
  };

  const march = Fn(() => {
    const d = depth.sample(screenUV).r;
    const view = getViewPosition(screenUV, d, inverse);
    const target = world.mul(vec4(view, 1)).xyz;
    const delta = target.sub(eye);
    const distance = length(delta);
    const ray = delta.div(distance);
    const jitter = jitterNode();
    const result = vec3(0).toVar();

    If(water.underwater.lessThan(0.5), () => {
      const safe = ray.add(vec3(1e-5));
      const a = vec3(...BOUNDS_MIN).sub(eye).div(safe);
      const b = vec3(...BOUNDS_MAX).sub(eye).div(safe);
      const lo = min(a, b);
      const hi = max(a, b);
      const near = max(max(max(lo.x, lo.y), lo.z), 0);
      const far = min(min(min(hi.x, hi.y), hi.z), min(distance, 30));
      const span = max(far.sub(near), 0);
      const STEPS = 48;
      const dt = span.div(STEPS);
      const sum = vec2(0).toVar();
      Loop(STEPS, ({ i }) => {
        const p = eye.add(ray.mul(near.add(float(i).add(jitter).mul(dt))));
        sum.addAssign(density(p).mul(gi.sunAt(p)));
      });
      // dust scatters mostly forward: shafts flare when looking toward the sun
      const c = dot(ray, water.sunDir);
      const g = 0.6;
      // the courtyard blades show against shade; in front of blazing tile or open
      // sky they would only grey the picture, so they are held back there
      const open = max(gi.sunAt(target.sub(ray.mul(0.06))), step(40, distance));
      const forward = float((1 - g * g) / (4 * Math.PI)).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
      const indoor = forward.mul(1.7).add(0.07);
      // the courtyard sheets also have to read with the sun behind the shoulder
      // sheets seen from high above, or end-on across the courtyard, would only
      // lay a milky slab over the picture
      const across = float(1).sub(smoothstep(0.72, 0.95, abs(ray.x)).mul(0.8));
      const aloft = mix(float(1), float(0.16), smoothstep(3.5, 7.5, eye.y));
      const court = forward.mul(0.55).add(0.15).mul(mix(float(1), float(0.2), open)).mul(across).mul(aloft);
      // the blades keep a golden cast against the blue shade they cross
      const gold = vec3(1.08, 0.98, 0.82);
      result.assign(water.sunE.mul(vec3(sum.x.mul(indoor)).add(gold.mul(sum.y.mul(court))).mul(dt)));
    }).Else(() => {
      const surface = select(ray.y.greaterThan(0.001), float(WATER_Y).sub(eye.y).div(max(ray.y, 0.001)), float(30));
      const span = clamp(min(distance, surface), 0, 6.5);
      const STEPS = 44;
      const dt = span.div(STEPS);
      const r0 = vec3(REFRACTED_SUN.x, REFRACTED_SUN.y, REFRACTED_SUN.z);
      const sigma = vec3(...ABSORB);
      const sum = vec3(0).toVar();
      Loop(STEPS, ({ i }) => {
        const t = float(i).add(jitter).mul(dt);
        const p = eye.add(ray.mul(t));
        const sunPath = max(float(WATER_Y).sub(p.y), 0).div(-REFRACTED_SUN.y);
        // every point on one ray of sunlight shares the surface it came through
        const entry = p.xz.sub(r0.xz.mul(sunPath));
        const inWade = step(7.0, p.z);
        const drift = waterTime.mul(0.011);
        const n1 = grain(entry.mul(0.46).add(vec2(drift, drift.mul(0.7))));
        const n2 = grain(entry.mul(1.07).sub(vec2(drift.mul(1.6), drift.mul(-1.1))).add(0.41));
        const ripple = smoothstep(0.54, 0.64, n1.g.mul(0.62).add(n2.g.mul(0.38)));
        const focus = mix(caustics.pool.read(caustics.pool.uvAt(p), 2.6), caustics.wade.read(caustics.wade.uvAt(p), 2.4), inWade);
        const basin = mix(
          step(POOL.x0, entry.x).mul(step(entry.x, POOL.x1)).mul(step(POOL.z0, entry.y)).mul(step(entry.y, POOL.z1)),
          step(WADE.x0, entry.x).mul(step(entry.x, WADE.x1)).mul(step(WADE.z0, entry.y)).mul(step(entry.y, WADE.z1)),
          inWade
        );
        const open = gi.sunAt(vec3(entry.x, 0.1, entry.y)).mul(raftShade(entry, sunPath.mul(0.05).add(0.04)).y).mul(basin);
        const beam = pow(ripple, 1.9).mul(clamp(focus, 0.25, 2.4)).mul(open);
        // beams build up with a little distance from the lens
        sum.addAssign(exp(sigma.mul(sunPath.mul(0.55).add(t.mul(0.6)).negate())).mul(beam).mul(smoothstep(0.15, 0.9, t)));
      });
      const c = dot(ray, r0.negate());
      const g = 0.56;
      const forward = float((1 - g * g) / (4 * Math.PI)).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
      result.assign(water.sunE.mul(sum.mul(dt)).mul(vec3(0.16, 0.56, 0.6)).mul(forward.mul(1.95).add(0.022)));
    });
    // alpha carries view depth for the upsampling
    return vec4(result.mul(strength), view.z.negate());
  });

  const half = rtt(march(), null, null, { resolutionScale: 0.5, type: THREE.HalfFloatType });

  /** Full-resolution shafts at the current pixel: a depth-aware 2x2 upsample. */
  const upsample = Fn(() => {
    const d = depth.sample(screenUV).r;
    const z = getViewPosition(screenUV, d, inverse).z.negate();
    // one texel of the half-resolution march
    const texel = vec2(2).div(screenSize);
    const sum = vec3(0).toVar();
    const total = float(0).toVar();
    // a 3x3 tent over the march also smooths away its sampling grain
    for (const ox of [-1, 0, 1]) {
      for (const oy of [-1, 0, 1]) {
        const tap = half.sample(screenUV.add(texel.mul(vec2(ox, oy))));
        const w = float((2 - Math.abs(ox)) * (2 - Math.abs(oy))).div(abs(tap.a.sub(z)).div(z.add(0.5)).mul(60).add(1));
        sum.addAssign(tap.rgb.mul(w));
        total.addAssign(w);
      }
    }
    return sum.div(max(total, 1e-4));
  });

  return { node: upsample(), strength };
}
