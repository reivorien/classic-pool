// Light that passes through or bounces off the water:
//  - sunlight on submerged tiles and ladders, focused by the live caustic maps,
//    split slightly into colours, and shaded by the raft,
//  - sunlight mirrored by the surface, and turquoise light off the bright pool,
//    dancing on walls, soffits and the underside of the diving board.
import { PhysicalLightingModel } from 'three/webgpu';
import {
  Fn, If, vec2, vec3, float, positionWorld, normalWorld, cameraViewMatrix, normalize, dot, max, min, abs, step, smoothstep, clamp, mix, select, exp, pow,
  length, sin,
} from 'three/tsl';
import { POOL, WADE, WATER_Y, OPENINGS } from '../config.js';
import { water, REFRACTED_SUN } from './state.js';
import { waveCurvature, waterTime } from './waves.js';
import { raftShade } from './raft.js';

export const ABSORB = [0.46, 0.072, 0.092]; // Beer-Lambert extinction per metre

const R0 = () => vec3(REFRACTED_SUN.x, REFRACTED_SUN.y, REFRACTED_SUN.z);
// how much of the sun gets through the flat surface
const TRANSMIT = 1 - (0.02 + 0.98 * (1 - water.sunDir.value.y) ** 5);

/** Colour factor to apply to the sun at submerged point P with normal N. */
export function underwaterSunlight(P, N, causticMain, causticWade) {
  const r0 = R0();
  const travel = max(float(WATER_Y).sub(P.y), 0).div(-REFRACTED_SUN.y);
  const entry = P.xz.sub(r0.xz.mul(travel));
  const wade = step(7.0, P.z);
  // floors take the pattern along the refracted ray; walls take it unstretched
  const flat = step(0.6, N.y);
  const xWall = step(abs(N.z), abs(N.x));
  const wallXz = vec2(P.x.add(P.y.mul(0.95).mul(xWall)), P.z.add(P.y.mul(0.95).mul(float(1).sub(xWall))));
  const along = normalize(r0.xz).mul(travel.mul(0.0064).add(0.0035));
  const channels = (c) => {
    const st = select(flat.greaterThan(0.5), c.uvAt(P), c.planar(wallXz));
    const shift = along.div(vec2(c.size[0], c.size[1]));
    return vec3(c.read(st.sub(shift)), c.read(st), c.read(st.add(shift)));
  };
  const caustic = mix(channels(causticMain), channels(causticWade), wade);
  // crisp filaments over a slightly lifted base, averaging about one
  const shaped = pow(clamp(caustic, 0, 5), vec3(1.55)).mul(0.76).add(0.13);
  const shade = raftShade(entry, travel.mul(0.05).add(0.025));
  return shaped.mul(exp(vec3(...ABSORB).mul(travel.negate()))).mul(TRANSMIT).mul(mix(shade, vec3(1), wade));
}

/** Give a material sun lighting through the water wherever it is submerged. */
export function applyUnderwaterSun(material, causticMain, causticWade) {
  const P = positionWorld;
  const within = (r) => P.x.greaterThan(r.x0 - 0.02).and(P.x.lessThan(r.x1 + 0.02)).and(P.z.greaterThan(r.z0 - 0.02)).and(P.z.lessThan(r.z1 + 0.02));
  const below = P.y.lessThan(WATER_Y - 0.004).and(within(POOL).or(within(WADE)));
  const factor = underwaterSunlight(P, normalWorld, causticMain, causticWade);
  const directionView = R0().negate().transformDirection(cameraViewMatrix);

  class UnderwaterLightingModel extends PhysicalLightingModel {
    direct(input, builder) {
      if (input.lightNode?.light?.isDirectionalLight) {
        super.direct({
          ...input,
          lightColor: input.lightColor.mul(select(below, factor, vec3(1))),
          lightDirection: select(below, directionView, input.lightDirection),
        }, builder);
      } else super.direct(input, builder);
    }
  }
  material.setupLightingModel = () => new UnderwaterLightingModel();
  // shadows are cast where the ray entered the water
  const travel = max(float(WATER_Y).sub(P.y), 0).div(-REFRACTED_SUN.y);
  material.receivedShadowPositionNode = select(below, P.sub(R0().mul(travel)), P);
}

// slab test of a ray against a box
const blocks = (ro, inv, mn, mx) => {
  const a = vec3(...mn).sub(ro).mul(inv);
  const b = vec3(...mx).sub(ro).mul(inv);
  const lo = min(a, b);
  const hi = max(a, b);
  const tn = max(max(lo.x, lo.y), max(lo.z, 0));
  const tf = min(min(hi.x, hi.y), hi.z);
  return smoothstep(0, 0.06, tf.sub(tn));
};

/** 1 where a point on the water sees the sun past the buildings around it. */
export const sunOnWater = (q) => {
  const d = water.sunDir;
  const inv = vec3(1).div(d.add(vec3(1e-4, 1e-4, 1e-4)));
  const a = blocks(q, inv, [4.9, 0, -14], [10, 3.82, 8]);
  const b = blocks(q, inv, [-10, 0, -14], [-4.9, 3.82, 8]);
  const c = blocks(q, inv, [-4.9, 0, -14], [4.9, 3.82, -10.85]);
  const e = blocks(q, inv, [-5, 0, 6.35], [-0.15, 1.27, 6.95]);
  const f = blocks(q, inv, [2.05, 0, 6.35], [5, 1.27, 6.95]);
  return float(1).sub(max(max(a, b), max(c, max(e, f))));
};

/** Is the straight path from water point q to p clear of the facades? */
const throughArches = (q, p) => {
  const side = select(p.x.greaterThan(0), float(5.17), float(-5.17));
  const sx = side.sub(q.x).div(p.x.sub(q.x).add(1e-5));
  const cx = q.add(p.sub(q).mul(sx));
  let arch = float(0);
  for (const [z0, z1] of OPENINGS) arch = max(arch, smoothstep(z0, z0 + 0.12, cx.z).mul(smoothstep(z1, z1 - 0.12, cx.z)));
  arch = arch.mul(smoothstep(2.47, 2.35, cx.y));
  const inHall = step(5.3, abs(p.x)).mul(step(p.y, 3.0)).mul(step(-11.35, p.z)).mul(step(p.z, 7.7));

  const sz = float(-11.17).sub(q.z).div(p.z.sub(q.z).add(1e-5));
  const cz = q.add(p.sub(q).mul(sz));
  const mouth = smoothstep(1.3, 1.42, abs(cz.x)).mul(smoothstep(4.62, 4.5, abs(cz.x))).mul(smoothstep(2.57, 2.45, cz.y));
  const inPassage = step(p.z, -11.35).mul(step(p.y, 3.0));
  return mix(mix(float(1), arch, inHall), mouth, inPassage);
};

const insideRect = (q, r, soft) =>
  smoothstep(r.x0, r.x0 + soft, q.x).mul(smoothstep(r.x1, r.x1 - soft, q.x)).mul(smoothstep(r.z0, r.z0 + soft, q.z)).mul(smoothstep(r.z1, r.z1 - soft, q.z));

/** Light concentration at distance d for a reflection or transmission off the wavy surface at q. */
const focus = (q, d) => {
  const h = waveCurvature(q.xz);
  const k = d.mul(2);
  const det = float(1).add(h.x.mul(k)).mul(float(1).add(h.y.mul(k))).sub(h.z.mul(k).mul(h.z.mul(k)));
  return clamp(float(0.62).div(abs(det).add(0.12)), 0, 4.2);
};

// distance in plan from a point to a rectangle
const away = (p, r) => length(max(max(vec2(r.x0, r.z0).sub(p), p.sub(vec2(r.x1, r.z1))), 0));
const middle = (r) => vec3((r.x0 + r.x1) / 2, WATER_Y, (r.z0 + r.z1) / 2);

/**
 * Radiance added to a dry surface by the water, to be put in emissiveNode.
 * albedo and normalW are the surface's own; `caustics` is the main pool's map.
 */
export function waterBounceLight(albedo, normalW, caustics) {
  const P = positionWorld;
  return Fn(() => {
    const result = vec3(0).toVar();
    const near = step(WATER_Y + 0.03, P.y).mul(step(abs(P.x), 10.2)).mul(step(P.z, 15)).mul(step(P.y, 4.2));
    // ---- sun mirrored off the surface ----
    const s = water.sunDir;
    const r = vec3(s.x.negate(), max(s.y, 0.02), s.z.negate());
    const t = P.y.sub(WATER_Y).div(r.y);
    const q = P.sub(r.mul(t));
    const facing = max(dot(normalW, r.negate()), 0);
    const onPool = max(insideRect(q, POOL, 0.25), insideRect(q, WADE, 0.2));
    const weight = onPool.mul(facing).mul(near).mul(smoothstep(16, 6, t));
    If(weight.greaterThan(0.002), () => {
      const cos = max(s.y, 0.001);
      const fresnel = float(0.02).add(pow(float(1).sub(cos), 5).mul(0.98));
      const d = min(t.mul(0.4), 1.6);
      const E = water.sunE.mul(fresnel).mul(focus(q, d)).mul(weight).mul(sunOnWater(q)).mul(throughArches(q, P));
      // a theatrical gain so the pattern reads on pale tile at midday
      result.addAssign(albedo.mul(E).mul(1.45 / Math.PI));
    });
    // ---- turquoise light thrown up by the sunlit pool itself ----
    const dPool = away(P.xz, POOL);
    const dWade = away(P.xz, WADE);
    const centre = mix(middle(POOL), middle(WADE), step(dWade, dPool));
    const toPool = normalize(centre.sub(P));
    const sees = clamp(dot(normalW, toPool).mul(1.25).add(0.16), 0, 1);
    const reach = smoothstep(5.6, 0.4, min(dPool, dWade)).mul(smoothstep(4.0, 0.7, P.y)).mul(smoothstep(0.015, 0.16, P.y.sub(WATER_Y)));
    // sunlit faces wash it out; shade shows it
    const shade = float(1).sub(smoothstep(0.0, 0.45, dot(normalW, water.sunDir)).mul(0.65));
    const glow = sees.mul(reach).mul(near).mul(shade).mul(float(1).sub(smoothstep(0.35, 0.85, normalW.y)))
      // quieter on soffits, where a strong net reads as wood grain
      .mul(float(1).sub(smoothstep(0.5, 0.95, normalW.y.negate()).mul(0.65)));
    If(glow.greaterThan(0.004), () => {
      // read the live caustic net along and up the surface, mirrored to repeat
      const along = P.z.mul(0.93).add(P.x.mul(0.71));
      const up = P.y.mul(1.35).add(P.x.mul(0.22)).sub(P.z.mul(0.13));
      // folded back and forth smoothly, so the pattern never shows a seam
      const weave = (v) => sin(v.mul(3.14159)).mul(0.3).add(0.5);
      const st = vec2(weave(along.mul(0.3).add(sin(up.mul(2.1).add(waterTime.mul(0.7))).mul(0.025))), weave(up.mul(0.24)));
      const split = vec2(0.0022, 0.0013);
      const net = vec3(caustics.read(st.add(split), 1.3), caustics.read(st, 1.3), caustics.read(st.sub(split), 1.3));
      const bands = pow(clamp(net.sub(0.62), 0, 2.2), vec3(1.35));
      const E = vec3(0.34, 0.94, 1.0).mul(bands.mul(0.66).add(0.09)).mul(glow).mul(throughArches(centre, P)).mul(0.3);
      result.addAssign(albedo.mul(E));
    });
    return result;
  })();
}
