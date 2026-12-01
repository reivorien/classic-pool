// Physical pool water. From above: a Fresnel mirror of the real scene on moving
// ripples, Snell refraction solved against the basin and the depth buffer so
// submerged tiles and ladders shift without bleeding, turquoise absorption, sun
// shafts through the volume, hard sun glitter, and a meniscus that climbs the
// tiles and the ladder poles. From below: Snell's window onto the courtyard and
// sky, and total internal reflection of the basin around it.
import * as THREE from 'three/webgpu';
import {
  Fn, vec2, vec3, vec4, float, attribute, positionLocal, positionWorld, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix,
  cameraProjectionMatrixInverse, normalize, dot, max, min, abs, step, smoothstep, clamp, mix, select, exp, pow, sqrt, refract, reflect, length,
  screenUV, viewportSharedTexture, viewportDepthTexture, getViewPosition, transformNormalToView,
  floor, fract, sin, log2, exp2, sign, fwidth,
} from 'three/tsl';
import { CoatedSurfaceMaterial } from '../materials/surface.js';
import { WATER_Y, POLES, POLE_RADIUS } from '../config.js';
import { capillaries, waterTime } from './waves.js';
import { hash22 } from '../materials/tile.js';
import { water, REFRACTED_SUN } from './state.js';
import { ABSORB, sunOnWater } from './lightfx.js';
import { raftShade, raftDistance } from './raft.js';

const MENISCUS = 0.0045; // how high the water climbs a wetted surface
const REACH = 0.0065; // and how far the curve reaches out from it

/** A grid that is fine along the walls (for the meniscus) plus a collar round each pole. */
function waterGeometry(basin, spacing = 0.042) {
  const axis = (a, b) => {
    const edge = [0, 0.0022, 0.0052, 0.0096, 0.016, 0.026, 0.042];
    const out = edge.map((e) => a + e);
    const from = a + 0.062;
    const to = b - 0.062;
    const n = Math.max(1, Math.round((to - from) / spacing));
    for (let i = 0; i <= n; i++) out.push(from + ((to - from) * i) / n);
    for (let i = edge.length - 1; i >= 0; i--) out.push(b - edge[i]);
    return out;
  };
  const position = [];
  const meniscus = []; // lift, d(lift)/dx, d(lift)/dz
  const index = [];
  const xs = axis(basin.x0, basin.x1);
  const zs = axis(basin.z0, basin.z1);
  const bump = (d) => MENISCUS * Math.exp(-d / REACH);
  for (const z of zs) {
    for (const x of xs) {
      const west = bump(x - basin.x0);
      const east = bump(basin.x1 - x);
      const north = bump(z - basin.z0);
      const south = bump(basin.z1 - z);
      position.push(x, WATER_Y, z);
      meniscus.push(west + east + north + south, (east - west) / REACH, (south - north) / REACH);
    }
  }
  const nx = xs.length;
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      index.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  // collars
  const SEGMENTS = 40;
  const radii = [0.0002, 0.0014, 0.0032, 0.0058, 0.0095, 0.015, 0.023, 0.034];
  for (const [px, pz] of POLES) {
    if (px < basin.x0 || px > basin.x1 || pz < basin.z0 || pz > basin.z1) continue;
    const base = position.length / 3;
    radii.forEach((offset) => {
      const lift = bump(offset);
      for (let s = 0; s <= SEGMENTS; s++) {
        const a = (s / SEGMENTS) * Math.PI * 2;
        const r = POLE_RADIUS + offset;
        position.push(px + Math.cos(a) * r, WATER_Y, pz + Math.sin(a) * r);
        // a gentle slope: a steep collar reads as a black ring round the rail
        meniscus.push(lift * 0.5 + 0.0004, (-lift / REACH) * Math.cos(a) * 0.22, (-lift / REACH) * Math.sin(a) * 0.22);
      }
    });
    for (let j = 0; j < radii.length - 1; j++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const a = base + j * (SEGMENTS + 1) + s;
        const b = a + SEGMENTS + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('meniscus', new THREE.Float32BufferAttribute(meniscus, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createWater({ basin, waves, reflection, caustics, gi, probes, tub = false }) {
  const material = new CoatedSurfaceMaterial();
  material.transparent = true;
  material.depthWrite = true;
  material.side = THREE.DoubleSide;
  material.color = new THREE.Color(0, 0, 0);
  material.ior = 1.333;
  material.roughness = 0.018;
  material.metalness = 0;

  const bend = attribute('meniscus', 'vec3');
  material.positionNode = positionLocal.add(vec3(0, waves.at(positionLocal.xz, 0).x.add(bend.x), 0));

  const P = positionWorld;
  const slopes = Fn(() => {
    const wave = waves.at(P.xz);
    // from underneath, the finest facets would shatter the view into noise
    const fine = capillaries(P.xz).mul(tub ? 1.6 : 1.0).mul(water.underwater.mul(-0.9).add(1));
    // seen from below the swell is eased, or the mirrored basin breaks into contour lines
    const calm = water.underwater.mul(-0.32).add(1);
    return vec2(wave.y.mul(calm).add(fine.x).add(bend.y), wave.z.mul(calm).add(fine.y).add(bend.z));
  })();
  const normalW = normalize(vec3(slopes.x.negate(), 1, slopes.y.negate()));
  const below = water.underwater.greaterThan(0.5);
  material.normalNode = transformNormalToView(select(below, normalW.negate(), normalW));

  const distance = length(cameraPosition.sub(P));
  const distort = vec2(normalW.x.negate(), normalW.z).mul(float(0.6).div(distance.mul(0.45).add(1.4)));
  // read a little soft, so mirrored edges ripple rather than tear
  material.radianceNode = select(below, vec3(0), reflection.sample(distort.mul(0.17), float(1.15)).rgb.mul(1.04));

  const sigma = vec3(...ABSORB);
  const R0 = vec3(REFRACTED_SUN.x, REFRACTED_SUN.y, REFRACTED_SUN.z);

  // screen helpers
  const project = (p) => {
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)));
    const ndc = clip.xy.div(max(clip.w, 0.05));
    return vec2(ndc.x.mul(0.5).add(0.5), float(0.5).sub(ndc.y.mul(0.5)));
  };
  // one node, sampled everywhere: separate nodes would each take a texture slot
  const sceneDepth = viewportDepthTexture();
  const worldAt = (st) => cameraWorldMatrix.mul(vec4(getViewPosition(st, float(sceneDepth.sample(st)), cameraProjectionMatrixInverse), 1)).xyz;
  // both fade over a margin, so nothing switches abruptly between two sources
  const onScreen = (st) => smoothstep(0.0, 0.035, st.x).mul(smoothstep(1.0, 0.965, st.x)).mul(smoothstep(0.0, 0.035, st.y)).mul(smoothstep(1.0, 0.965, st.y));
  const submergedAt = (q) =>
    smoothstep(WATER_Y + 0.002, WATER_Y - 0.03, q.y)
      .mul(smoothstep(basin.x0 - 0.09, basin.x0 - 0.03, q.x)).mul(smoothstep(basin.x1 + 0.09, basin.x1 + 0.03, q.x))
      .mul(smoothstep(basin.z0 - 0.09, basin.z0 - 0.03, q.z)).mul(smoothstep(basin.z1 + 0.09, basin.z1 + 0.03, q.z));
  /** The tiled basin as the underside of the surface mirrors it, where the screen has no answer. */
  const mirroredTiles = (p) => {
    const onFloor = step(p.y, basin.floor + 0.03);
    const onX = step(min(abs(p.x.sub(basin.x0)), abs(p.x.sub(basin.x1))), 0.03).mul(float(1).sub(onFloor));
    const flat = mix(mix(p.xy, p.zy, onX), p.xz, onFloor);
    const cells = flat.div(0.1);
    const r = hash22(floor(cells));
    const f = abs(fract(cells).sub(0.5));
    const soft = clamp(length(fwidth(cells)), 0.01, 0.5);
    const joint = smoothstep(float(0.478).sub(soft), float(0.478).add(soft), max(f.x, f.y));
    const tile = mix(mix(vec3(0.55, 0.79, 0.8), vec3(0.28, 0.63, 0.7), smoothstep(0.6, 0.76, r.x)), vec3(0.27, 0.33, 0.33), joint);
    const middle = vec3((basin.x0 + basin.x1) / 2, 0, (basin.z0 + basin.z1) / 2);
    const wallX = vec3(sign(middle.x.sub(p.x)), 0, 0);
    const wallZ = vec3(0, 0, sign(middle.z.sub(p.z)));
    const N = mix(mix(wallZ, wallX, onX), vec3(0, 1, 0), onFloor);
    const net = caustics.read(mix(caustics.planar(vec2(p.x.add(p.y.mul(0.95).mul(onX)), p.z.add(p.y.mul(0.95).mul(float(1).sub(onX))))), caustics.uvAt(p), onFloor), 2.0);
    const direct = water.sunE.mul(max(dot(N, R0.negate()), 0)).mul(clamp(net, 0, 3).mul(0.7).add(0.22));
    const around = water.skyLight.mul(0.16).add(water.sunE.mul(0.09));
    const depth = max(float(WATER_Y).sub(p.y), 0);
    return tile.mul(direct.add(around)).mul(1 / Math.PI).mul(exp(sigma.mul(depth.negate())));
  };
  /** Distance along a downward ray until it meets the basin. */
  const toBasin = (origin, dir) => {
    const tx = select(dir.x.greaterThan(0), float(basin.x1), float(basin.x0)).sub(origin.x).div(dir.x.add(1e-5));
    const tz = select(dir.z.greaterThan(0), float(basin.z1), float(basin.z0)).sub(origin.z).div(dir.z.add(1e-5));
    const ty = float(basin.floor).sub(origin.y).div(min(dir.y, -0.001));
    return clamp(min(ty, min(abs(tx), abs(tz))), 0.01, 12);
  };

  /** Light scattered toward the eye along `length_` metres of water from `origin`. */
  const shafts = (origin, dir, length_) => {
    const STEPS = 8;
    let sum = vec3(0);
    for (let i = 0; i < STEPS; i++) {
      const s = float((i + 0.5) / STEPS).mul(length_);
      const q = origin.add(dir.mul(s));
      const sunPath = max(float(WATER_Y).sub(q.y), 0).div(-REFRACTED_SUN.y);
      const entry = q.xz.sub(R0.xz.mul(sunPath));
      const pattern = caustics.read(caustics.uvAt(q), 3.2);
      const open = gi.sunAt(vec3(entry.x, 0.1, entry.y)).mul(raftShade(entry, sunPath.mul(0.05).add(0.04)).y);
      sum = sum.add(exp(sigma.mul(sunPath.add(s).negate())).mul(pow(clamp(pattern, 0, 3), 2.0).mul(open)));
    }
    return sum.div(STEPS).mul(length_);
  };

  /**
   * Pinpoint glints: one small tilted facet per drifting cell of the surface.
   * A facet keeps its place and its slope, so a glint swells and dies smoothly
   * as the wave under it turns, instead of jumping about from frame to frame.
   */
  const sparkles = (n, incident, level) => {
    const drift = vec2(waterTime.mul(0.014), waterTime.mul(0.009));
    const cell = exp2(level).mul(0.011);
    const g = P.xz.sub(drift).add(n.xz.mul(0.015)).div(cell);
    const id = floor(g);
    const h = hash22(id.add(level.mul(17.31)));
    const h2 = hash22(id.add(vec2(71.7, 13.1)).add(level.mul(5.7)));
    const tipped = normalize(n.add(vec3(h.x.sub(0.5), 0, h.y.sub(0.5)).mul(0.46)));
    const offset = fract(g).sub(0.5).sub(h2.sub(0.5).mul(0.5)).mul(vec2(1.0, h.x.mul(1.1).add(0.9)));
    const spot = smoothstep(0.3, 0.05, length(offset));
    const align = max(dot(reflect(incident, tipped), water.sunDir), 0);
    const flash = pow(align, 70).mul(pow(h2.y, 7)).mul(115);
    // a few crests catch the bright sky and twinkle slowly whatever the angle
    const slow = sin(waterTime.mul(h2.x.mul(1.1).add(0.7)).add(h.x.mul(40))).mul(0.5).add(0.5);
    const twinkle = pow(slow, 6).mul(step(0.925, h.y)).mul(h2.y.mul(h2.y).mul(60));
    // glints gather in drifting patches along the crests, never as an even dusting
    const patch = smoothstep(0.05, 0.75, sin(P.x.mul(3.1).add(P.z.mul(1.4)).add(waterTime.mul(0.5))).mul(sin(P.z.mul(2.6).sub(P.x.mul(1.7)).sub(waterTime.mul(0.37)))));
    const crest = smoothstep(-0.0004, 0.0022, waves.at(P.xz).x);
    return spot.mul(flash.mul(patch.mul(1.7).add(0.15)).add(twinkle.mul(patch).mul(crest.mul(0.8).add(0.2)).mul(4.0)));
  };

  material.emissiveNode = Fn(() => {
    const n = normalW;
    const toCamera = normalize(cameraPosition.sub(P));
    const incident = toCamera.negate();
    const sunE = water.sunE;

    // ---------- looking into the water ----------
    const r = refract(incident, n, float(1 / 1.333));
    const t0 = toBasin(P, r);
    // solve for the point seen: project the estimate, read what is there, refine once
    const uv1 = project(P.add(r.mul(t0)));
    const w1 = worldAt(uv1);
    const t1 = clamp(dot(w1.sub(P), r), 0.01, t0.mul(1.25).add(0.05));
    const uv2 = project(P.add(r.mul(t1)));
    const w2 = worldAt(uv2);
    // where the bent ray finds nothing under water (the screen edge, something
    // standing in front) fade to the straight view instead of tearing
    const v1 = submergedAt(w1).mul(onScreen(uv1));
    const v2 = submergedAt(w2).mul(onScreen(uv2));
    const bent = mix(uv1, uv2, v2);
    const trust = max(v1, v2);
    const seen = mix(worldAt(screenUV), mix(w1, w2, v2), trust);
    const path = min(length(seen.sub(P)), t0.mul(1.5).add(0.1));
    const behind = mix(viewportSharedTexture(screenUV).rgb, viewportSharedTexture(bent).rgb, trust);
    const transmittance = exp(sigma.mul(path.negate()));
    // clear in the shallows, a radiant jewel turquoise where the water runs deep
    const ambient = water.skyLight.mul(0.2).add(sunE.mul(water.sunDir.y).mul(0.15));
    const sunlit = gi.sunAt(vec3(P.x.add(r.x.mul(0.5)), 0.1, P.z.add(r.z.mul(0.5))));
    const body = vec3(0.0, 0.27, 0.34).mul(ambient).mul(sunlit.mul(0.8).add(0.42)).mul(float(1).sub(exp(path.mul(path).mul(-0.1))));
    const beams = shafts(P, r, path).mul(sunE).mul(vec3(0.002, 0.015, 0.017));
    const into = behind.mul(transmittance).add(body).add(beams);

    const cos = clamp(dot(n, toCamera), 0, 1);
    const fresnel = float(0.02).add(pow(float(1).sub(cos), 5).mul(0.98));
    // glitter: the sun caught by the moving waves themselves, and by tiny facets
    const mirrorSun = max(dot(reflect(incident, n), water.sunDir), 0);
    // cells grow with distance to stay about a pixel, cross-fading between sizes
    const scale = log2(max(distance.div(2.4), 1));
    const level = floor(scale);
    const spark = mix(sparkles(n, incident, level), sparkles(n, incident, level.add(1)), smoothstep(0.6, 1.0, fract(scale)))
      .mul(smoothstep(17, 7, distance));
    // none on the meniscus itself, which would string beads along the far wall
    const open = float(1).sub(smoothstep(0.0005, 0.0022, bend.x));
    // and only where the sun truly reaches the water
    const inSun = sunOnWater(P).mul(pow(gi.sunAt(vec3(P.x, 0.08, P.z)), 3));
    const glitter = pow(mirrorSun, 1400).mul(36).add(spark).mul(inSun).mul(open);
    // water drawn up round the float: a soft shade under its edge and a bright lip
    const hull = raftDistance(P.xz).x;
    const contact = mix(float(0.5), float(1), smoothstep(0.0, 0.17, hull));
    const lip = smoothstep(0.022, 0.0, abs(hull.sub(0.014))).mul(0.09);
    const above = into.mul(float(1).sub(fresnel)).mul(contact).add(water.skyLight.mul(lip)).add(sunE.mul(glitter).mul(0.2));

    // ---------- looking up from below ----------
    const down = n.negate();
    const cosUp = clamp(dot(incident.negate(), down), 0, 1);
    const sin2 = float(1.333 * 1.333).mul(float(1).sub(cosUp.mul(cosUp)));
    const cosAir = sqrt(max(float(1).sub(sin2), 0));
    const total = smoothstep(0.9, 1.05, sin2);
    const reflectance = mix(float(0.02).add(pow(float(1).sub(cosAir), 5).mul(0.98)), float(1), total);
    // the ray into the air, sliding along the surface beyond the critical angle
    const air = normalize(incident.mul(1.333).add(down.mul(cosUp.mul(1.333).sub(cosAir))));
    // what floats on the water is seen directly; the rest bends through the window
    const floatsAt = (st) => {
      const w = worldAt(st);
      return step(length(w.sub(P)), 1.5).mul(step(WATER_Y - 0.12, w.y));
    };
    const floating = floatsAt(screenUV);
    // water clings round whatever floats, a thin dark line on its outline
    let around = float(0);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) around = max(around, floatsAt(screenUV.add(vec2(x * 0.0028, y * 0.005))));
    const grip = around.mul(float(1).sub(floating));
    const sunDisc = pow(max(dot(air, water.sunDir), 0), 1600).mul(32);
    const outdoors = probes.courtyard(air, float(0.0)).add(sunE.mul(sunDisc)).mul(grip.mul(-0.2).add(1));
    const through = mix(outdoors, viewportSharedTexture(screenUV).rgb, floating);
    // total internal reflection: the basin seen again in the underside
    const back = reflect(incident, down);
    const tb = toBasin(P, back);
    const bounce = P.add(back.mul(tb));
    const bounceUv = project(bounce);
    const bounceWorld = worldAt(bounceUv);
    const found = onScreen(bounceUv).mul(smoothstep(0.26, 0.04, length(bounceWorld.sub(bounce))));
    const mirrored = mix(mirroredTiles(bounce), viewportSharedTexture(bounceUv).rgb, found).mul(exp(sigma.mul(tb.negate())))
      .add(vec3(0.0, 0.16, 0.2).mul(ambient).mul(float(1).sub(exp(tb.mul(-0.35)))));
    const under = mix(mix(through.mul(0.97), mirrored, reflectance), through, floating);
    return select(below, under, above);
  })();

  const mesh = new THREE.Mesh(waterGeometry(basin), material);
  mesh.name = tub ? 'water-tub' : 'water';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}
