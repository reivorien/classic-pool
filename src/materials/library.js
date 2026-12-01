// All surface materials. Geometry carries colour, accent bands, tile size and
// per-vertex data (see scene/builder.js); materials turn that into ceramic,
// stone, metal, timber, vinyl, cloth, glass and enamel.
import * as THREE from 'three/webgpu';
import {
  uniform, vec2, vec3, float, attribute, positionWorld, normalWorld, cameraPosition, normalize, reflect, cross, mix, max, min,
  abs, step, smoothstep, clamp, fract, floor, sin, dot, pow, select, texture, pmremTexture, transformNormalToView, exp, length, dFdx, dFdy, sqrt,
  positionGeometry, fwidth,
} from 'three/tsl';
import { SurfaceMaterial, CoatedSurfaceMaterial } from './surface.js';
import { tileSurface, planarFrame, hash22 } from './tile.js';
import { WATER_Y, POOL, WADE, COPING, GRATE, OPENINGS } from '../config.js';
import { DAY } from '../lighting/daylight.js';
import { water } from '../water/state.js';

export const materialTime = uniform(0);
export const mirrorEnabled = uniform(1); // off while capturing reflection probes

export function createMaterials({ noise, wetMap, signTexture, gi, envTexture, deckReflection }) {
  const P = positionWorld;
  const view = () => normalize(cameraPosition.sub(P));

  /**
   * Wire albedo, roughness and normal into a material with its indirect light.
   * `grain` bends reflections for brushed metal: { along: vec3, strength }.
   */
  const finish = (m, { albedo, roughness, normalW, metalness = 0, floor: isFloor = false, extra, reflective = false, grain = null, box = true }) => {
    const N = normalW || normalize(normalWorld);
    // widen the highlight where the normal changes faster than the pixel grid
    const dx = dFdx(N);
    const dy = dFdy(N);
    const variance = clamp(dot(dx, dx).add(dot(dy, dy)).mul(0.5), 0, 0.12);
    const rough = sqrt(float(roughness).mul(float(roughness)).add(variance));
    m.colorNode = albedo;
    m.roughnessNode = rough;
    m.metalnessNode = float(metalness);
    if (normalW) m.normalNode = transformNormalToView(normalW);
    const V = view();
    let bent = N;
    if (grain) {
      // anisotropy: lean the normal toward the view across the grain only
      const across = cross(grain.along, V);
      const around = normalize(cross(across, grain.along));
      bent = normalize(mix(N, around, grain.strength));
    }
    const R = normalize(mix(reflect(V.negate(), bent), N, rough.mul(rough)));
    m.irradianceNode = gi.irradiance({ normalW: N });
    let radiance = gi.radiance({ reflectW: R, normalW: N, roughness: rough, useProbes: reflective, box });
    if (isFloor) {
      // deck-level floors mirror the real scene; roughness picks a blurrier mip
      const level = step(-0.045, P.y).mul(step(P.y, 0.045)).mul(step(0.55, normalWorld.y));
      const reach = length(cameraPosition.sub(P));
      const offset = vec2(N.x.negate(), N.z).mul(float(0.45).div(reach.mul(0.4).add(1.5)));
      const mirrored = deckReflection.sample(offset, clamp(rough.mul(12).sub(0.1), 0, 7)).rgb;
      radiance = mix(radiance, mirrored, level.mul(mirrorEnabled));
    }
    m.radianceNode = radiance;
    if (extra) m.emissiveNode = extra;
    return m;
  };

  const noiseAt = (uvNode) => texture(noise, uvNode);
  /** Height-gradient from the noise texture, as a tangent-space slope. */
  const bumps = (uvNode, scale, strength, channel = 'g') => {
    const q = uvNode.mul(scale);
    const e = 1 / 512;
    const h = noiseAt(q)[channel];
    const hx = noiseAt(q.add(vec2(e * 1.5, 0)))[channel];
    const hy = noiseAt(q.add(vec2(0, e * 1.5)))[channel];
    return vec2(h.sub(hx), h.sub(hy)).mul(strength);
  };
  const perturb = (frame, slope) => normalize(frame.n.add(frame.T.mul(slope.x)).add(frame.B.mul(slope.y)));
  const color = () => attribute('color', 'vec3');

  /** Wetness from the deck map; only on up-facing surfaces near deck level. */
  const wetness = (up) => {
    const wm = texture(wetMap, vec2(P.x.add(11).div(22), P.z.add(14).div(28)));
    const level = up.mul(step(-0.06, P.y)).mul(step(P.y, 0.06));
    const puddle = smoothstep(0.39, 0.55, wm.g).mul(level);
    return { damp: wm.r.mul(level), puddle, rim: smoothstep(0.1, 0.34, wm.g).mul(level).mul(float(1).sub(puddle)) };
  };
  const rippleSlope = () => {
    const a = noiseAt(P.xz.mul(0.62).add(vec2(materialTime.mul(0.013), materialTime.mul(0.007)))).g;
    const b = noiseAt(P.xz.mul(0.91).sub(vec2(materialTime.mul(0.01), materialTime.mul(-0.012)))).g;
    return vec2(a.sub(0.5), b.sub(0.5)).mul(0.005);
  };
  /**
   * The lap line: tile and stone stay soaked for 8-12 cm above the water, with a
   * ragged upper edge and a darker thread right at the surface.
   */
  const lapBand = () => {
    const ragged = noiseAt(vec2(P.x.add(P.z).mul(0.83), P.x.sub(P.z).mul(0.11))).g.sub(0.5).mul(0.075);
    const soak = smoothstep(WATER_Y + 0.118, WATER_Y + 0.062, P.y.add(ragged));
    const thread = smoothstep(WATER_Y + 0.02, WATER_Y + 0.007, P.y);
    const dry = step(WATER_Y - 0.004, P.y);
    return { soak: soak.mul(dry), thread: thread.mul(dry) };
  };
  /** Distance in plan from the nearer pool's coping and drain. */
  const fromPool = () => {
    const to = (r) => {
      const g = COPING + GRATE;
      return length(max(max(vec2(r.x0 - g, r.z0 - g).sub(P.xz), P.xz.sub(vec2(r.x1 + g, r.z1 + g))), 0));
    };
    return min(to(POOL), to(WADE));
  };

  /**
   * Warm sunlight thrown back up by the bright floor patches inside the halls,
   * onto lockers, jambs, tiles and the slat ceiling beside them.
   */
  const patches = [
    // [x, z, strength]: inside the red wing's archways, under skylights, by the blue door
    ...OPENINGS.map(([z0, z1]) => [6.5, (z0 + z1) / 2 - 0.65, 1]),
    [8.7, -1.9, 0.75], [-8.7, 5.2, 0.7], [-8.1, -9.6, 0.4], [9.2, 1.0, 0.45],
  ];
  const floorGlow = (albedo) => {
    const N = normalize(normalWorld);
    let sum = float(0);
    for (const [x, z, power] of patches) {
      const toPatch = vec3(x, 0.05, z).sub(P);
      const d2 = dot(toPatch, toPatch);
      const facing = clamp(dot(N, toPatch.mul(d2.add(0.01).inverseSqrt())).mul(0.75).add(0.25), 0, 1);
      sum = sum.add(facing.mul(power).div(d2.mul(0.85).add(0.9)));
    }
    const inside = step(5.33, abs(P.x)).mul(step(abs(P.x), 9.68)).mul(step(P.y, 2.92)).mul(step(P.z, 7.72)).mul(smoothstep(0.02, 0.35, P.y));
    return albedo.mul(vec3(1.0, 0.68, 0.4)).mul(sum.mul(inside).mul(0.17));
  };

  const materials = {};

  // ---- floors: anti-slip porcelain with puddles, footprints and wicking grout ----
  {
    const s = tileSurface({ noise, groutWidth: 0.0065, bevelWidth: 0.0065, bevelSlope: 0.4, tilt: 0.014, ripple: 0.014, pillow: 0.014, roughness: 0.25, roughVary: 0.2, toneVary: 0.24, grout: vec3(0.2, 0.185, 0.16), grime: 0.82 });
    const { damp: soaked, puddle, rim } = wetness(s.up);
    const patchy = noiseAt(P.xz.mul(1.1)).g.sub(0.5).mul(0.7).add(1);
    const damp = clamp(soaked.mul(patchy), 0, 1);
    const fine = noiseAt(P.xz.mul(2.3)).a;
    // grout near the water stays soaked after the tile faces have dried
    const ragged = noiseAt(P.xz.mul(0.37)).r.sub(0.5).mul(1.5);
    const wick = smoothstep(1.15, 0.2, fromPool().add(ragged)).mul(s.up).mul(step(-0.05, P.y)).mul(step(P.y, 0.05));
    const groutWet = max(damp, wick).mul(s.grout);
    let albedo = s.albedo.mul(fine.sub(0.5).mul(0.11).add(1));
    // wet glaze stays pale and turns glossy; only the porous grout darkens
    albedo = albedo.mul(mix(float(1), float(0.96), damp)).mul(mix(float(1), float(0.44), groutWet));
    albedo = albedo.mul(mix(float(1), float(0.9), puddle)).mul(rim.mul(-0.06).add(1));
    // a satin film where damp, a mirror where water stands
    let rough = mix(s.roughness, mix(float(0.1), float(0.3), s.grout), damp);
    rough = mix(rough, float(0.16), wick.mul(s.grout));
    rough = mix(rough, float(0.006), puddle);
    const ripple = rippleSlope();
    const flat = normalize(vec3(ripple.x, 1, ripple.y));
    const normalW = normalize(mix(s.normalW, flat, max(puddle, damp.mul(0.2).mul(s.up))));
    materials.floor = finish(new SurfaceMaterial(), { albedo, roughness: rough, normalW, floor: true });
    // standing water mirrors more strongly than the glaze around it
    // standing water throws back a crisp, bright image of the sky and walls
    materials.floor.radianceNode = materials.floor.radianceNode.mul(max(puddle.mul(1.35), damp.mul(0.5)).add(1));
  }

  // ---- glazed wall tiles ----
  {
    const s = tileSurface({ noise, groutWidth: 0.0042, bevelWidth: 0.0062, bevelSlope: 0.5, tilt: 0.019, ripple: 0.024, pillow: 0.04, roughness: 0.082, roughVary: 0.06, toneVary: 0.085, grout: vec3(0.36, 0.35, 0.315), grime: 0.24 });
    materials.wall = finish(new SurfaceMaterial(), { albedo: s.albedo, roughness: s.roughness, normalW: s.normalW, reflective: true });
  }

  // ---- pool basin mosaic with lane lines and the waterline band ----
  {
    const frame = planarFrame();
    const tile = vec2(0.1, 0.1);
    const id = floor(frame.uv.div(tile));
    const centre = id.add(0.5).mul(tile);
    const r = hash22(id.add(frame.axis.mul(17.3)));
    const pale = vec3(0.55, 0.79, 0.8);
    const aqua = vec3(0.28, 0.63, 0.7);
    const deep = vec3(0.1, 0.42, 0.57);
    let mosaic = mix(pale, aqua, smoothstep(0.6, 0.76, r.x));
    mosaic = mix(mosaic, deep, step(0.95, r.y));
    const mid = float((POOL.x0 + POOL.x1) / 2);
    // lane lines on the main floor with T ends, drawn per mosaic tile
    const up = frame.up;
    const mainFloor = up.mul(step(P.y, -1.6));
    const cx = centre.x;
    const cz = centre.y;
    const lane = (x0) => {
      const along = step(abs(cx.sub(x0)), 0.1).mul(step(-4.1, cz)).mul(step(cz, 1.7));
      const caps = step(abs(cx.sub(x0)), 0.4).mul(max(step(abs(cz.add(4.1)), 0.1), step(abs(cz.sub(1.7)), 0.1)));
      return max(along, caps);
    };
    const lines = max(lane(mid.sub(1.1)), lane(mid.add(1.1))).mul(mainFloor);
    // waterline band and the nosing of the underwater bench and steps
    const wall = float(1).sub(up);
    const yTile = centre.y;
    const band = wall.mul(step(-0.45, yTile)).mul(step(yTile, -0.05));
    const nose = up.mul(step(-1.6, P.y)).mul(max(
      step(abs(P.z.add(4.99)), 0.05).mul(step(P.y, -1.0)),
      step(abs(fract(P.z.sub(3.4).div(0.3)).sub(0.84)), 0.17).mul(step(P.x, -0.35)).mul(step(1.9, P.z))
    ));
    const trim = max(max(lines, band), nose);
    const base = mix(mosaic, mix(vec3(0.008, 0.04, 0.19), vec3(0.016, 0.09, 0.33), r.y), trim);
    const s = tileSurface({ noise, frame, tileSize: tile, groutWidth: 0.004, bevelWidth: 0.004, bevelSlope: 0.5, tilt: 0.04, ripple: 0.022, pillow: 0.05, roughness: 0.12, roughVary: 0.08, toneVary: 0.13, grout: vec3(0.27, 0.33, 0.33), grime: 0.34, chips: false, baseColor: base });
    const lap = lapBand();
    const soaked = lap.soak.mul(wall);
    materials.pool = finish(new SurfaceMaterial(), {
      albedo: s.albedo.mul(mix(float(1), float(0.62), soaked)).mul(mix(float(1), float(0.82), lap.thread.mul(wall))),
      roughness: mix(s.roughness, float(0.045), soaked), normalW: s.normalW,
    });
    // skylight and bounce reaching the basin are filtered by the water above
    const below = max(float(WATER_Y).sub(P.y), 0);
    // treads and floor catch the light from above; risers and walls sit back from it
    materials.pool.irradianceNode = materials.pool.irradianceNode.mul(exp(vec3(0.27, 0.045, 0.055).mul(below.negate()))).mul(mix(float(0.58), float(1.12), up));
    materials.pool.name = 'pool';
  }

  // ---- cast stone coping and caps: aggregate, pores, weathered seams ----
  {
    const frame = planarFrame();
    const uv = frame.uv;
    const broad = noiseAt(uv.mul(0.55));
    const mid = noiseAt(uv.mul(2.3).add(vec2(0.31, 0.77)));
    const grit = noiseAt(uv.mul(1.9).add(vec2(0.13, 0.52))).a;
    const grit2 = noiseAt(uv.mul(3.4).add(vec2(0.71, 0.19))).a;
    const darkStone = smoothstep(0.68, 0.8, grit);
    const lightStone = smoothstep(0.72, 0.84, grit2);
    const pit = smoothstep(0.7, 0.82, mid.b);
    const { damp, puddle } = wetness(frame.up);
    const lap = lapBand();
    // the inner nosing is splashed by the lapping water
    const splash = step(P.y, 0.004).mul(step(-0.2, P.y)).mul(0.25);
    const wet = max(max(damp.mul(0.85), splash), lap.soak);
    // grime settles on the rounded edges and along the joints
    const bevel = float(1).sub(smoothstep(0.86, 0.995, max(abs(normalWorld.x), max(abs(normalWorld.y), abs(normalWorld.z)))));
    const crust = smoothstep(0.52, 0.8, noiseAt(uv.mul(1.15).add(0.4)).g);
    let albedo = color().mul(broad.r.sub(0.5).mul(0.34).add(mid.g.sub(0.5).mul(0.2)).add(1.02));
    albedo = mix(albedo, vec3(0.19, 0.16, 0.13), darkStone.mul(0.42));
    albedo = mix(albedo, vec3(0.78, 0.74, 0.64), lightStone.mul(0.35));
    albedo = mix(albedo, vec3(0.2, 0.18, 0.15), pit.mul(0.4));
    albedo = mix(albedo, albedo.mul(vec3(0.52, 0.5, 0.4)), bevel.mul(crust.mul(0.85).add(0.24)));
    // dark drip tide beneath the nose and mossy flecks along the joints
    albedo = mix(albedo, vec3(0.07, 0.085, 0.05), bevel.mul(smoothstep(0.66, 0.84, noiseAt(uv.mul(4.7).add(0.19)).g)).mul(0.6));
    // pale lime bloom left by dried splashes
    albedo = mix(albedo, vec3(0.72, 0.71, 0.66), smoothstep(0.66, 0.86, noiseAt(uv.mul(0.9).add(0.77)).r).mul(0.22).mul(float(1).sub(wet)));
    albedo = albedo.mul(mix(float(1), float(0.56), wet)).mul(mix(float(1), float(0.8), lap.thread));
    // mortar joints of the pool coping: every 0.6 m along each beam
    const joint = (r) => {
      const inside = step(r.x0 - COPING - 0.02, P.x).mul(step(P.x, r.x1 + COPING + 0.02))
        .mul(step(r.z0 - COPING - 0.02, P.z)).mul(step(P.z, r.z1 + COPING + 0.02)).mul(step(P.y, 0.05));
      const ends = max(step(P.z, r.z0 + 0.035), step(r.z1 - 0.035, P.z));
      const along = mix(P.z.sub(r.z0), P.x.sub(r.x0), ends);
      const off = abs(fract(along.div(0.6).add(0.5)).sub(0.5)).mul(0.6);
      const soft = max(fwidth(along), 0.0008);
      return float(1).sub(smoothstep(float(0.0028).sub(soft), float(0.0028).add(soft), off)).mul(inside);
    };
    const joints = max(joint(POOL), joint(WADE));
    albedo = mix(albedo, vec3(0.17, 0.155, 0.125), joints.mul(0.8));
    let rough = mix(mid.b.mul(0.2).add(0.52), float(0.16), wet);
    rough = mix(rough, float(0.02), puddle);
    const slope = bumps(uv, 6.5, 0.34, 'a').add(bumps(uv, 1.9, 0.62, 'b')).add(bumps(uv, 0.5, 0.38)).mul(float(1).sub(puddle)).mul(wet.mul(-0.55).add(1));
    materials.coping = finish(new SurfaceMaterial(), { albedo, roughness: rough, normalW: perturb(frame, slope) });
    // beads of water on the wet stone catch the sun as pinpoints
    const bead = floor(uv.div(0.0065));
    const h = hash22(bead);
    const h2 = hash22(bead.add(41.3));
    const facet = normalize(normalWorld.add(vec3(h.x.sub(0.5), h2.x.sub(0.5), h.y.sub(0.5)).mul(1.1)));
    const flash = pow(max(dot(reflect(view().negate(), facet), water.sunDir), 0), 220)
      .mul(smoothstep(0.42, 0.1, length(fract(uv.div(0.0065)).sub(0.5)))).mul(smoothstep(0.72, 0.95, h2.y));
    const lit = gi.sunAt(P.add(normalWorld.mul(0.07)));
    materials.coping.emissiveNode = water.sunE.mul(flash.mul(smoothstep(0.45, 0.85, wet)).mul(lit).mul(smoothstep(13, 4, length(cameraPosition.sub(P)))).mul(11));
  }

  // ---- painted plaster ceilings and soffits ----
  {
    const frame = planarFrame();
    const a = noiseAt(frame.uv.mul(0.14));
    const albedo = color().mul(a.r.sub(0.5).mul(0.16).add(1)).mul(mix(vec3(1), vec3(0.9, 0.84, 0.7), smoothstep(0.68, 0.85, a.g).mul(0.45)));
    materials.plaster = finish(new SurfaceMaterial(), { albedo, roughness: float(0.88), normalW: perturb(frame, bumps(frame.uv, 2.4, 0.55, 'b')) });
  }

  // ---- the dark void above the slat ceilings (bakes as plaster, reads as shadow) ----
  materials.backing = finish(new SurfaceMaterial(), { albedo: color().mul(0.09), roughness: float(0.92) });

  // ---- concrete: stairs, curbs, posts ----
  {
    const frame = planarFrame();
    const a = noiseAt(frame.uv.mul(0.35));
    const b = noiseAt(frame.uv.mul(1.9));
    const streak = noiseAt(vec2(frame.uv.x.mul(1.3), frame.uv.y.mul(0.09))).g;
    let albedo = color().mul(a.r.sub(0.5).mul(0.5).add(b.a.sub(0.5).mul(0.3)).add(1));
    albedo = albedo.mul(mix(float(1), float(0.84), smoothstep(0.54, 0.8, streak).mul(float(1).sub(frame.up))));
    albedo = albedo.mul(mix(vec3(1), vec3(0.66, 0.62, 0.52), smoothstep(0.17, 0.0, P.y.add(b.g.sub(0.5).mul(0.12))).mul(step(-0.03, P.y)).mul(float(1).sub(frame.up))));
    const rough = b.g.mul(0.22).add(0.68);
    materials.concrete = finish(new SurfaceMaterial(), { albedo, roughness: rough, normalW: perturb(frame, bumps(frame.uv, 1.3, 1.5, 'b')) });
  }

  // ---- roof membrane with lapped seams and ponding stains ----
  {
    const frame = planarFrame();
    const a = noiseAt(P.xz.mul(0.11));
    const grit = noiseAt(P.xz.mul(1.7)).a;
    const seam = fract(P.z.div(1.25).add(a.g.mul(0.01)));
    const lap = smoothstep(0.035, 0.0, seam).add(smoothstep(0.96, 1.0, seam).mul(0.5));
    const pond = smoothstep(0.56, 0.7, a.r);
    const chip = smoothstep(0.66, 0.82, noiseAt(P.xz.mul(3.9).add(0.31)).a);
    const stain = smoothstep(0.52, 0.78, noiseAt(P.xz.mul(0.47).add(0.6)).g);
    let albedo = color().mul(a.g.sub(0.5).mul(0.2).add(grit.sub(0.5).mul(0.38)).add(1));
    albedo = mix(albedo, vec3(0.5, 0.48, 0.43), chip.mul(0.16)).mul(stain.mul(-0.13).add(1));
    albedo = albedo.mul(mix(float(1), float(0.82), pond)).mul(mix(float(1), float(0.66), lap));
    // dried pond rings, repair patches and dust drifted against the seams
    const ring = smoothstep(0.028, 0.0, abs(a.r.sub(0.55)));
    const patchCell = floor(P.xz.div(vec2(1.7, 1.25)));
    const patched = step(0.9, hash22(patchCell).x).mul(step(0.14, fract(P.x.div(1.7)))).mul(step(fract(P.x.div(1.7)), 0.72));
    albedo = albedo.mul(ring.mul(-0.07).add(1));
    albedo = mix(albedo, vec3(0.12, 0.12, 0.125), patched.mul(0.3));
    albedo = mix(albedo, vec3(0.5, 0.44, 0.34), smoothstep(0.5, 0.78, noiseAt(P.xz.mul(0.8).add(0.2)).r).mul(smoothstep(0.2, 0.0, seam)).mul(0.5));
    const rough = mix(float(0.82), float(0.34), pond.mul(0.85));
    materials.roof = finish(new SurfaceMaterial(), { albedo, roughness: rough, normalW: perturb(frame, bumps(P.xz, 2.0, 0.8, 'b').add(vec2(0, lap.mul(0.25)))) });
  }

  // ---- painted metal ----
  {
    const frame = planarFrame();
    const a = noiseAt(frame.uv.mul(0.6).add(P.y.mul(0.2)));
    const scuff = smoothstep(0.66, 0.82, noiseAt(frame.uv.mul(2.6)).g);
    let albedo = color().mul(a.g.sub(0.5).mul(0.14).add(1)).mul(mix(float(1), float(0.86), scuff));
    // weather on the roof plant: dust on top, rusty water down the sides
    const aloft = step(3.38, P.y);
    const run = smoothstep(0.66, 0.84, noiseAt(vec2(frame.uv.x.mul(4.2), frame.uv.y.mul(0.28))).g).mul(float(1).sub(frame.up)).mul(aloft);
    albedo = mix(albedo, vec3(0.2, 0.1, 0.045), run.mul(0.38));
    albedo = albedo.mul(mix(float(1), noiseAt(frame.uv.mul(1.4)).r.mul(0.5).add(0.6), aloft.mul(frame.up)));
    const rough = a.b.mul(0.14).add(0.27).add(scuff.mul(0.2)).add(run.mul(0.25));
    materials.paint = finish(new SurfaceMaterial(), { albedo, roughness: rough, reflective: true });
  }

  // ---- brushed stainless steel: grain running upright, smearing reflections ----
  {
    const upright = step(abs(normalWorld.y), 0.7);
    const grainU = mix(P.x, P.x.add(P.z), upright);
    const grainV = mix(P.z, P.y, upright);
    const streak = noiseAt(vec2(grainU.mul(11.0), grainV.mul(0.16))).b;
    const hair = noiseAt(vec2(grainU.mul(37.0), grainV.mul(0.55))).a;
    const smudge = noiseAt(vec2(P.x.add(P.z), P.y).mul(0.8)).g;
    const albedo = color().mul(streak.sub(0.5).mul(0.2).add(hair.sub(0.5).mul(0.1)).add(1.04));
    const rough = float(0.27).add(streak.sub(0.5).mul(0.16)).add(hair.sub(0.5).mul(0.1)).add(smoothstep(0.62, 0.9, smudge).mul(0.09));
    const along = mix(vec3(0, 0, 1), vec3(0, 1, 0), upright);
    materials.steel = finish(new SurfaceMaterial(), { albedo, roughness: rough, metalness: 1, reflective: true, grain: { along, strength: 0.62 } });
    // locker doors are brushed and lacquered: part metal, part satin, so they
    // pick up the warm light bounced off sunlit floors
    const scratch = smoothstep(0.78, 0.9, noiseAt(vec2(grainU.mul(1.3).add(grainV.mul(0.55)), grainV.mul(13.0).sub(grainU.mul(2.1)))).a);
    const knocks = smoothstep(0.5, 0.78, noiseAt(vec2(grainU.mul(2.7), grainV.mul(2.2))).g).mul(smoothstep(0.75, 0.15, P.y));
    const paint = color().mul(1.22).mul(streak.sub(0.5).mul(0.07).add(1)).mul(smudge.sub(0.5).mul(0.16).add(1));
    materials.locker = finish(new SurfaceMaterial(), {
      albedo: mix(paint, vec3(0.74, 0.75, 0.74), scratch.mul(0.45)).mul(knocks.mul(-0.42).add(1)),
      roughness: rough.add(0.1).add(knocks.mul(0.2)), metalness: 0.38, reflective: true, grain: { along, strength: 0.4 },
    });
  }

  /** 1 on metal that is below the water inside one of the basins. */
  const sunk = () => {
    const within = (r) => step(r.x0 - 0.02, P.x).mul(step(P.x, r.x1 + 0.02)).mul(step(r.z0 - 0.02, P.z)).mul(step(P.z, r.z1 + 0.02));
    return step(P.y, WATER_Y - 0.004).mul(max(within(POOL), within(WADE)));
  };

  // ---- polished chrome ----
  {
    const smudge = noiseAt(vec2(P.x.add(P.z), P.y).mul(3.1)).g;
    const spots = smoothstep(0.76, 0.86, noiseAt(vec2(P.x.add(P.z), P.y.add(P.x)).mul(2.2)).a);
    const rough = float(0.15).add(smoothstep(0.55, 0.85, smudge).mul(0.1)).add(spots.mul(0.12));
    materials.chrome = finish(new SurfaceMaterial(), { albedo: color(), roughness: mix(rough, float(0.2), sunk()), metalness: 1, reflective: true, box: false });
  }

  // under water a rail mirrors the bright tiled floor below it, the shaded walls
  // beside it and the surface above, which is what rounds it off
  for (const name of ['chrome', 'steel']) {
    const bounced = reflect(view().negate(), normalize(normalWorld));
    const upper = mix(vec3(0.025, 0.13, 0.17), vec3(0.42, 0.95, 1.0), smoothstep(0.05, 0.9, bounced.y));
    const around = mix(vec3(0.16, 0.46, 0.5), upper, smoothstep(-0.75, -0.05, bounced.y));
    // dark flanks and one bright line along the tube
    const facing = abs(dot(view(), normalize(normalWorld)));
    const line = pow(max(dot(normalize(normalWorld), normalize(view().add(vec3(-0.35, 0.75, 0.1)))), 0), 24);
    const round = around.mul(smoothstep(0.15, 0.95, facing).mul(0.95).add(0.12)).add(vec3(0.5, 1.0, 1.0).mul(line.mul(1.1)));
    materials[name].radianceNode = mix(materials[name].radianceNode, round, sunk());
  }

  // ---- slatted timber (uv: metres along and across the grain), water stained ----
  {
    const uvw = attribute('params', 'vec4').zw;
    const warp = noiseAt(uvw.mul(vec2(0.35, 2.2))).g;
    const grain = noiseAt(vec2(uvw.x.mul(0.22), uvw.y.mul(9.0).add(warp.mul(1.4)))).b;
    const rings = smoothstep(0.35, 0.75, sin(uvw.y.mul(260).add(warp.mul(22))).mul(0.5).add(0.5));
    const damp = smoothstep(0.55, 0.78, noiseAt(uvw.mul(vec2(0.6, 0.9)).add(0.4)).r);
    // tide marks where water stood and dried
    const pool = noiseAt(uvw.mul(vec2(1.3, 1.9)).add(0.13)).r;
    const mark = smoothstep(0.022, 0.004, abs(pool.sub(0.62)));
    const bleach = smoothstep(0.5, 0.8, noiseAt(uvw.mul(0.5).add(0.9)).g);
    let albedo = color().mul(grain.mul(0.9).add(0.55)).mul(rings.mul(-0.22).add(1.09));
    albedo = mix(albedo, vec3(0.34, 0.28, 0.21).mul(grain.add(0.5)), bleach.mul(0.3));
    albedo = albedo.mul(mix(float(1), float(0.66), damp)).mul(mark.mul(-0.38).add(1));
    const normalW = perturb(planarFrame(), vec2(grain.sub(0.5).mul(0.12), rings.sub(0.5).mul(0.06)));
    materials.timber = finish(new SurfaceMaterial(), { albedo, roughness: mix(float(0.52), float(0.2), damp), normalW });
  }

  // ---- glossy vinyl and plastic (life rings, fittings) ----
  {
    const frame = planarFrame();
    const grime = smoothstep(0.55, 0.82, noiseAt(frame.uv.mul(2.4).add(P.y)).g);
    const albedo = color().mul(noiseAt(frame.uv.mul(0.9)).g.sub(0.5).mul(0.14).add(1)).mul(mix(vec3(1), vec3(0.86, 0.82, 0.74), grime.mul(0.5)));
    materials.vinyl = finish(new SurfaceMaterial(), { albedo, roughness: grime.mul(0.18).add(0.2), normalW: perturb(frame, bumps(frame.uv, 1.1, 0.7)) });
  }

  // ---- lifebuoys: sun-faded, scuffed and salted vinyl ----
  {
    const frame = planarFrame();
    const fade = noiseAt(frame.uv.mul(1.7).add(P.y)).r;
    const scuff = smoothstep(0.62, 0.8, noiseAt(frame.uv.mul(6.1).add(P.z)).g);
    const crazing = smoothstep(0.02, 0.0, abs(noiseAt(frame.uv.mul(3.3).add(0.5)).b.sub(0.5)));
    let albedo = mix(color(), vec3(0.66, 0.6, 0.52), smoothstep(0.45, 0.8, fade).mul(0.42));
    albedo = mix(albedo, vec3(0.16, 0.14, 0.12), scuff.mul(0.42).add(crazing.mul(0.18)));
    materials.buoy = finish(new SurfaceMaterial(), { albedo, roughness: fade.mul(0.3).add(scuff.mul(0.25)).add(0.24), normalW: perturb(frame, bumps(frame.uv, 4.2, 0.9, 'b')) });
  }

  // ---- the inflatable raft: thin sunlit vinyl that glows where light passes through ----
  {
    const frame = planarFrame();
    const uvw = attribute('params', 'vec4').zw;
    const crease = bumps(uvw.mul(vec2(1.0, 2.4)), 1.3, 0.85).add(bumps(frame.uv, 3.1, 0.35, 'b'));
    const albedo = color().mul(noiseAt(frame.uv.mul(1.3)).g.sub(0.5).mul(0.1).add(1));
    const n = normalize(normalWorld);
    const m = finish(new CoatedSurfaceMaterial(), { albedo, roughness: float(0.17), normalW: perturb(frame, crease), reflective: true });
    m.clearcoatNode = float(0.5);
    m.clearcoatRoughnessNode = float(0.08);
    m.coatRadianceNode = gi.radiance({ reflectW: reflect(view().negate(), n), normalW: n, roughness: float(0.08), useProbes: true });
    // light entering the sunlit skin scatters through to the shaded side and underside
    const sunSide = dot(n, water.sunDir);
    const through = smoothstep(0.55, -0.9, sunSide).mul(0.02).add(pow(clamp(n.y.negate(), 0, 1), 2.2).mul(0.01)).add(smoothstep(0.3, -0.4, n.y).mul(0.003));
    const rim = pow(float(1).sub(abs(dot(view(), n))), 2).mul(0.03);
    // thinner and thicker patches of vinyl let through uneven light
    const gauge = noiseAt(uvw.mul(vec2(0.9, 2.2)).add(0.3)).r.sub(0.5).mul(0.7).add(1);
    // seen from underneath, the sun comes through: brightest along the welded
    // seams, warm across the belly of each tube, dim where the walls double up
    const local = positionGeometry;
    const rib = fract(local.x.add(0.65).div(1.3 / 7));
    const edge = min(rib, float(1).sub(rib));
    const seam = smoothstep(0.15, 0.0, edge).mul(smoothstep(0.62, 0.55, abs(local.x))).mul(smoothstep(-0.56, -0.48, local.z));
    const belly = pow(clamp(sin(rib.mul(3.14159)), 0, 1), 1.6);
    const under = smoothstep(0.15, -0.55, n.y);
    const head = smoothstep(-0.45, -0.75, local.z);
    const lantern = under.mul(belly.mul(belly).mul(0.04).add(seam.mul(0.085)).add(head.mul(0.014))).mul(gauge)
      .mul(smoothstep(0.66, 0.48, abs(local.x)));
    // seen under water the vinyl keeps its warmth: the water takes the red out
    // again on the way to the lens
    const warm = mix(vec3(1), vec3(1.42, 0.8, 0.5), water.underwater);
    const groove = smoothstep(0.09, 0.0, edge).mul(smoothstep(0.62, 0.55, abs(local.x))).mul(smoothstep(-0.56, -0.48, local.z)).mul(smoothstep(-0.1, 0.5, n.y));
    m.colorNode = m.colorNode.mul(groove.mul(-0.34).add(1)).mul(warm);
    m.emissiveNode = color().mul(vec3(1.0, 0.82, 0.35)).mul(water.sunE).mul(through.mul(gauge).add(rim))
      .add(vec3(1.9, 0.62, 0.012).mul(water.sunE).mul(lantern)).mul(warm);
    materials.inflatable = m;
  }

  // ---- diving board: gelcoat body and a gritty non-slip tread ----
  {
    const frame = planarFrame();
    const albedo = color().mul(noiseAt(frame.uv.mul(0.8)).g.sub(0.5).mul(0.12).add(1));
    materials.board = finish(new SurfaceMaterial(), { albedo, roughness: float(0.24), normalW: perturb(frame, bumps(frame.uv, 2.2, 0.35, 'b')), reflective: true });
    const sand = noiseAt(frame.uv.mul(7.3)).a;
    const worn = smoothstep(0.55, 0.8, noiseAt(frame.uv.mul(1.1)).g);
    materials.grip = finish(new SurfaceMaterial(), {
      albedo: color().mul(sand.sub(0.5).mul(0.9).add(1)).mul(worn.mul(0.35).add(1)),
      roughness: float(0.74).sub(worn.mul(0.2)),
      normalW: perturb(frame, bumps(frame.uv, 7.3, 1.6, 'a')),
    });
  }

  // ---- terry towels with woven stripes (uv across the towel in params.zw) ----
  {
    const frame = planarFrame();
    const uvw = attribute('params', 'vec4').zw;
    const loop = noiseAt(frame.uv.mul(5.5)).a;
    const stripe = step(abs(uvw.x.sub(0.16)), 0.028).add(step(abs(uvw.x.sub(0.84)), 0.028)).add(step(abs(uvw.x.sub(0.22)), 0.008)).clamp(0, 1);
    const base = mix(color(), attribute('accent', 'vec3'), stripe);
    materials.towel = finish(new SurfaceMaterial(), {
      albedo: base.mul(loop.sub(0.5).mul(0.5).add(1)), roughness: float(0.95),
      normalW: perturb(frame, bumps(frame.uv, 5.5, 2.4, 'a').add(bumps(frame.uv, 1.4, 0.6))),
    });
  }

  // ---- braided rope ----
  {
    const twist = sin(P.x.add(P.z).mul(520).add(P.y.mul(610))).mul(0.5).add(0.5);
    materials.rope = finish(new SurfaceMaterial(), { albedo: color().mul(twist.mul(0.4).add(0.72)), roughness: float(0.85) });
  }

  // ---- matte black: rubber, drain channels, recesses ----
  materials.dark = finish(new SurfaceMaterial(), { albedo: color(), roughness: float(0.62) });

  // ---- fogged mirrors (uv across the pane in params.zw) ----
  {
    const uvw = attribute('params', 'vec4').zw;
    const a = noiseAt(uvw.mul(0.9).add(P.z.mul(0.13)));
    const edge = max(abs(uvw.x.sub(0.5)), abs(uvw.y.sub(0.5)).mul(1.1));
    const fog = smoothstep(0.44, 0.8, a.r.mul(0.65).add(edge.mul(0.75)).add(float(0.18).sub(uvw.y.mul(0.22))));
    const drops = smoothstep(0.82, 0.9, noiseAt(uvw.mul(3.0)).a).mul(fog);
    const run = smoothstep(0.7, 0.86, noiseAt(vec2(uvw.x.mul(7.0), uvw.y.mul(0.35))).g).mul(fog);
    const wipe = smoothstep(0.2, 0.0, abs(uvw.y.sub(0.52).add(sin(uvw.x.mul(7)).mul(0.07)))).mul(smoothstep(0.2, 0.45, uvw.x));
    const f = clamp(fog.sub(wipe.mul(0.8)).sub(drops.mul(0.75)).sub(run.mul(0.6)), 0, 1);
    materials.mirror = finish(new SurfaceMaterial(), {
      albedo: mix(vec3(0.82, 0.85, 0.84), vec3(0.66, 0.7, 0.7), f), roughness: mix(float(0.012), float(0.46), f), metalness: mix(float(1), float(0.5), f), reflective: true,
    });
  }

  // ---- lit diffusers: params.z = radiance ----
  {
    const prismatic = noiseAt(P.xz.add(P.y).mul(7.0)).b.mul(0.22).add(0.89);
    const m = finish(new SurfaceMaterial(), { albedo: mix(color(), vec3(0.8), 0.6).mul(0.55), roughness: float(0.22) });
    m.emissiveNode = color().mul(attribute('params', 'vec4').z).mul(DAY.lampLevel).mul(prismatic);
    materials.lamp = m;
  }

  // ---- the ribbed glass of lamps that are off ----
  {
    const ribs = sin(P.y.add(P.x).add(P.z).mul(420)).mul(0.5).add(0.5);
    materials.lens = finish(new SurfaceMaterial(), { albedo: mix(color(), vec3(0.55), 0.55).mul(ribs.mul(0.12).add(0.32)), roughness: float(0.07), reflective: true });
  }

  // ---- tempered glass balustrade and skylights ----
  {
    const m = new THREE.MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    const V = view();
    const N = normalize(normalWorld);
    const cos = abs(dot(V, N));
    const F = float(0.045).add(pow(float(1).sub(cos), 5).mul(0.95));
    const refl = pmremTexture(envTexture, reflect(V.negate(), N), float(0.015));
    const flat = vec2(P.x.add(P.z), P.y);
    const smear = smoothstep(0.52, 0.86, noiseAt(flat.mul(0.37)).r).mul(0.05).add(smoothstep(0.7, 0.9, noiseAt(flat.mul(1.9)).g).mul(0.035));
    const dirt = vec3(0.55, 0.68, 0.7);
    // the polished edge of each pane reads green
    const edge = attribute('params', 'vec4').z;
    const alpha = clamp(F.add(0.04).add(smear).add(edge.mul(0.75)), 0, 1);
    const tinted = refl.mul(F).add(dirt.mul(smear.add(0.03))).add(vec3(0.1, 0.4, 0.3).mul(edge.mul(0.7))).div(alpha);
    m.colorNode = tinted;
    m.opacityNode = alpha;
    materials.glass = m;
  }

  // ---- porcelain enamel signs (atlas uv in params.zw) ----
  {
    const uvw = attribute('params', 'vec4').zw;
    const s = texture(signTexture.color, uvw);
    const data = texture(signTexture.data, uvw); // r: chip to bare steel, g: rust, b: height
    const chip = data.r;
    const rust = data.g;
    let albedo = mix(s.rgb, vec3(0.09, 0.075, 0.065), chip);
    albedo = mix(albedo, vec3(0.2, 0.065, 0.018), rust);
    // fired enamel is never flat: orange peel over broad waves in the pressed steel
    const flatUv = vec2(P.x.add(P.z), P.y);
    const orange = bumps(flatUv, 1.6, 0.34).add(bumps(flatUv, 0.42, 0.5)).add(bumps(flatUv, 6.0, 0.09, 'b'));
    const frame = planarFrame();
    const normalW = perturb(frame, orange);
    const m = finish(new CoatedSurfaceMaterial(), {
      albedo, roughness: mix(float(0.12), float(0.66), max(chip, rust)), metalness: chip.mul(float(1).sub(rust)).mul(0.7), normalW,
    });
    m.clearcoatNode = float(1).sub(max(chip, rust)).mul(0.9);
    m.clearcoatRoughnessNode = float(0.045);
    m.coatRadianceNode = gi.radiance({ reflectW: reflect(view().negate(), normalW), normalW, roughness: float(0.045), useProbes: true });
    materials.sign = m;
  }

  // ---- the host tower below the parapet ----
  {
    const frame = planarFrame();
    const cell = vec2(frame.uv.x.div(2.2), P.y.div(3.5));
    const f = fract(cell);
    const win = step(0.12, f.x).mul(step(f.x, 0.88)).mul(step(0.3, f.y)).mul(step(f.y, 0.86));
    const albedo = mix(vec3(0.3, 0.29, 0.27), vec3(0.025, 0.035, 0.05), win);
    materials.tower = finish(new SurfaceMaterial(), { albedo, roughness: mix(float(0.7), float(0.08), win) });
  }

  materials.catchesWaterLight = ['wall', 'plaster', 'concrete', 'paint', 'board'];
  for (const [name, share] of [['wall', 0.8], ['locker', 0.3], ['steel', 0.7], ['paint', 0.8], ['timber', 1], ['chrome', 0.6]]) {
    const m = materials[name];
    const glow = floorGlow(m.colorNode).mul(share);
    m.emissiveNode = m.emissiveNode ? m.emissiveNode.add(glow) : glow;
  }
  return materials;
}
