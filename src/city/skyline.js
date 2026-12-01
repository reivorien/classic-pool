// The surrounding city: instanced towers with a procedural facade shader. Curtain
// walls are dark tinted glass that mirrors the sky, with crisp mullions and rooms
// behind them drawn by interior mapping; masonry and ribbon blocks sit among
// them. Everything sinks into bright blue-white aerial haze with distance.
import * as THREE from 'three/webgpu';
import {
  Fn, vec2, vec3, float, attribute, positionWorld, normalWorld, cameraPosition, normalize, mix, max, min, abs, dot, floor, fract, sin, step,
  smoothstep, clamp, exp, select, fwidth, reflect, pow, length, cubeTexture,
} from 'three/tsl';
import { skyGradient } from '../lighting/sky.js';
import { DAY } from '../lighting/daylight.js';

const v3 = (a) => vec3(a[0], a[1], a[2]);
const SUN_LIGHT = DAY.sunColor.map((c) => (c * DAY.sunIntensity) / Math.PI);

const hash11 = (n) => fract(sin(n.mul(91.3458)).mul(47453.5453));
const hash21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Glowing summer mist. Its density falls off exponentially with height, so the
 * towers' lower halves dissolve into it while their tops stand as soft tonal
 * silhouettes; looking toward the sun it flares warm white (forward scattering),
 * away from it it stays pale azure.
 */
const aerial = (skyCube) => (color) => {
  const toP = positionWorld.sub(cameraPosition);
  const dist = length(toP);
  const dir = toP.div(dist);
  const HEIGHT = 20; // metres over which the mist thins by 1/e
  const FLOOR = -4; // altitude at which its density is DENSE
  const DENSE = 0.0048;
  const START = 24;
  const raw = dir.y.div(HEIGHT);
  const slope = select(abs(raw).lessThan(1e-4), float(1e-4), raw);
  const atEye = exp(cameraPosition.y.sub(FLOOR).div(-HEIGHT));
  const heightDepth = exp(slope.mul(-START)).sub(exp(slope.mul(max(dist, START).negate()))).div(slope).mul(DENSE).mul(atEye);
  const evenDepth = max(dist.sub(START), 0).mul(0.001);
  // close blocks keep a trace of themselves even deep in the mist, so the city
  // below has streets and footings rather than a white void
  const amount = float(1).sub(exp(max(heightDepth, 0).add(evenDepth).negate())).min(mix(float(0.7), float(1), smoothstep(140, 660, dist)));

  const sunFlat = normalize(vec3(DAY.sunDir.x, 0.14, DAY.sunDir.z));
  const mie = pow(max(dot(dir, sunFlat), 0), 3);
  const sunlit = mix(v3(DAY.haze), v3(DAY.mist), mie.mul(0.9).add(0.07));
  // thickest and whitest down between the towers
  const low = smoothstep(22, -46, positionWorld.y);
  // deepening to azure between the towers, so the streets keep some weight
  const mist = mix(sunlit, sunlit.mul(vec3(0.66, 0.75, 0.9)), low);
  const behind = cubeTexture(skyCube, normalize(vec3(dir.x, max(dir.y, 0).mul(0.8).add(0.035), dir.z))).level(4).rgb;
  const fog = mix(mist, behind, smoothstep(230, 650, dist));
  // distance drains colour first, leaving clean tonal shapes
  const tonal = mix(color, vec3(dot(color, vec3(0.25, 0.6, 0.15))).mul(vec3(0.9, 1.0, 1.14)), smoothstep(45, 220, dist).mul(0.4));
  return mix(tonal, fog, max(amount, smoothstep(430, 880, dist)));
};

// styles: 0 punched masonry, 1 glass curtain wall, 2 ribbon windows, 3 solid stone (fins, crowns)
function facadeMaterial(skyCube) {
  const material = new THREE.MeshBasicNodeMaterial();
  material.fog = false;
  material.colorNode = Fn(() => {
    const seed = attribute('seed', 'vec4'); // id, style, floor height, bay width
    const extent = attribute('extent', 'vec2'); // base, top
    const id = seed.x;
    const style = seed.y;
    const fh = seed.z;
    const bw = seed.w;
    const n = normalWorld;
    const p = positionWorld;
    const roof = step(0.7, n.y);
    const solid = step(2.5, style);
    const xFace = abs(n.x).greaterThan(0.5);
    const u = select(xFace, p.z, p.x);
    const cell = vec2(u.div(bw), p.y.div(fh));
    const f = fract(cell);
    const ci = floor(cell);
    const fw = vec2(fwidth(cell.x), fwidth(cell.y));
    const band = (x, lo, hi, w) => smoothstep(lo.sub(w), lo.add(w), x).mul(smoothstep(hi.sub(w), hi.add(w), x).oneMinus());
    const isCurtain = step(0.5, style).mul(step(style, 1.5));
    const isRibbon = step(1.5, style).mul(step(style, 2.5));
    // window rectangle within the cell, per style
    const x0 = mix(mix(float(0.2), float(0.022), isCurtain), float(-0.2), isRibbon);
    const x1 = mix(mix(float(0.8), float(0.978), isCurtain), float(1.2), isRibbon);
    const y0 = mix(mix(float(0.24), float(0.2), isCurtain), float(0.38), isRibbon);
    const y1 = mix(mix(float(0.82), float(0.985), isCurtain), float(0.84), isRibbon);
    const sharp = band(f.x, x0, x1, fw.x.mul(0.6)).mul(band(f.y, y0, y1, fw.y.mul(0.6)));
    const coverage = clamp(x1.sub(x0), 0, 1).mul(y1.sub(y0));
    const lod = smoothstep(0.35, 0.9, max(fw.x, fw.y));
    const near = float(1).sub(smoothstep(0.06, 0.32, max(fw.x, fw.y)));
    // crown: the top storey is a plain parapet with a darker plant floor below it
    const under = extent.y.sub(p.y);
    const parapet = step(under, 1.1);
    const plant = step(under, 4.6).mul(parapet.oneMinus()).mul(step(0.55, hash11(id.add(9.1))));
    const win = mix(sharp, coverage, lod).mul(roof.oneMinus()).mul(solid.oneMinus()).mul(parapet.oneMinus()).mul(plant.mul(0.7).oneMinus());

    const wx = clamp(f.x.sub(x0).div(x1.sub(x0)), 0, 1);
    const wy = clamp(f.y.sub(y0).div(y1.sub(y0)), 0, 1);
    const cellRand = hash21(ci.add(vec2(id.mul(7.7), id.mul(3.1))));
    const view = normalize(p.sub(cameraPosition));

    // ---- wall ----
    const tone = hash11(id.add(1.7));
    const warmStone = vec3(0.45, 0.39, 0.31);
    const paleStone = vec3(0.52, 0.52, 0.5);
    const greyStone = vec3(0.26, 0.3, 0.34);
    const brick = vec3(0.28, 0.15, 0.1);
    const stoneA = mix(warmStone, paleStone, smoothstep(0.18, 0.24, tone));
    const stoneB = mix(stoneA, greyStone, smoothstep(0.55, 0.6, tone));
    const metal = mix(vec3(0.05, 0.07, 0.09), vec3(0.16, 0.19, 0.21), step(0.7, hash11(id.add(4.4))));
    const masonry = mix(stoneB, brick, smoothstep(0.86, 0.88, tone));
    // ribbon blocks have darker spandrels, so their stripes stay quiet
    const stone = mix(mix(masonry, masonry.mul(0.62), isRibbon), metal, isCurtain);
    const pier = smoothstep(0.82, 0.98, abs(fract(u.div(bw.mul(4))).sub(0.5)).mul(2)).mul(0.22);
    const cornice = step(0.92, fract(p.y.div(fh.mul(9)))).mul(isCurtain.oneMinus());
    const sill = band(f.y, y0.sub(0.07), y0, fw.y.mul(0.5)).mul(band(f.x, x0, x1, fw.x)).mul(near);
    const weather = hash21(floor(vec2(u.div(3.1), p.y.div(11.3))).add(id)).sub(0.5).mul(0.1).add(1);
    const shadeOf = hash11(id.add(12.3)).mul(0.85).add(0.5);
    let wallAlbedo = stone.mul(shadeOf).mul(float(1).sub(pier)).mul(weather).mul(cornice.mul(0.22).add(1)).mul(sill.mul(0.35).add(1));
    const louvre = smoothstep(0.55, 0.75, fract(p.y.div(0.9))).mul(solid).mul(float(1).sub(smoothstep(0.2, 0.7, fwidth(p.y.div(0.9))))).mul(0.4);
    wallAlbedo = mix(wallAlbedo, stone.mul(1.18).add(0.03), parapet).mul(float(1).sub(louvre));
    const roofPick = hash11(id.add(21.7));
    const roofTone = mix(mix(vec3(0.2, 0.2, 0.19), vec3(0.34, 0.31, 0.26), step(0.4, roofPick)), vec3(0.09, 0.1, 0.11), step(0.72, roofPick));
    const gear = hash21(floor(p.xz.div(2.6)).add(id));
    wallAlbedo = mix(wallAlbedo, roofTone.mul(gear.mul(0.45).add(0.78)), roof);

    const sun = v3(DAY.sunDir.toArray());
    const sunN = max(dot(n, sun), 0);
    const ambient = mix(v3(DAY.ground).mul(0.8), skyGradient(normalize(vec3(n.x, 0.55, n.z))), n.y.mul(0.5).add(0.5));
    // streets between the towers are darker the lower you look
    const canyon = smoothstep(-135, -15, p.y).mul(0.55).add(0.45);
    const light = v3(SUN_LIGHT).mul(sunN).add(ambient.mul(0.95).mul(canyon));
    const wallCol = wallAlbedo.mul(light);

    // ---- a room behind each pane (interior mapping) ----
    const tangent = select(xFace, vec3(0, 0, 1), vec3(1, 0, 0));
    const inward = n.negate();
    const dx = dot(view, tangent);
    const dy = view.y;
    const dz = max(dot(view, inward), 0.04);
    const px = f.x.mul(bw);
    const py = f.y.mul(fh);
    const depth = hash11(cellRand.mul(7.1).add(0.3)).mul(2.5).add(3.0);
    const tx = select(dx.greaterThan(0), bw.sub(px), px.negate()).div(dx.add(select(dx.greaterThan(0), float(1e-4), float(-1e-4))));
    const ty = select(dy.greaterThan(0), fh.sub(py), py.negate()).div(dy.add(select(dy.greaterThan(0), float(1e-4), float(-1e-4))));
    const tz = depth.div(dz);
    const t = min(min(abs(tx), abs(ty)), tz);
    const deep = clamp(t.mul(dz).div(depth), 0, 1);
    const ceiling = step(abs(ty), min(abs(tx), tz)).mul(step(0, dy));
    const ground = step(abs(ty), min(abs(tx), tz)).mul(step(dy, 0));
    const back = step(tz, min(abs(tx), abs(ty)));
    const roomTone = hash21(ci.add(vec2(id, 3.3)));
    let room = vec3(0.09, 0.1, 0.11);
    // ceilings catch light and carry strip fittings, floors stay dark
    const hx = px.add(dx.mul(t));
    const strips = step(0.66, fract(t.mul(dz).mul(0.8))).mul(step(0.15, fract(hx.div(bw)))).mul(step(fract(hx.div(bw)), 0.85));
    room = mix(room, vec3(0.2, 0.2, 0.19).add(strips.mul(step(0.45, roomTone)).mul(0.5)), ceiling);
    room = mix(room, vec3(0.045, 0.04, 0.035), ground);
    room = mix(room, mix(vec3(0.07, 0.09, 0.1), vec3(0.23, 0.19, 0.14), step(0.6, roomTone)), back);
    room = room.mul(float(1).sub(deep.mul(0.5)));
    // drawn blinds and shades
    const blindDrop = fract(cellRand.mul(7.31));
    const blind = step(0.66, cellRand).mul(step(float(1).sub(blindDrop.mul(0.8)), wy));
    room = mix(room, vec3(0.3, 0.31, 0.3), blind);
    room = mix(room, mix(vec3(0.09, 0.1, 0.11), vec3(0.16, 0.16, 0.15), roomTone), lod);

    // ---- glass ----
    // each pane leans a fraction of a degree, which breaks the reflections up
    const lean = vec3(cellRand.sub(0.5), fract(cellRand.mul(13.7)).sub(0.5), fract(cellRand.mul(5.9)).sub(0.5)).mul(0.028).mul(float(1).sub(lod));
    const r = reflect(view, normalize(n.add(lean)));
    const skyRefl = cubeTexture(skyCube, normalize(vec3(r.x, max(r.y, 0.01), r.z))).level(1.5).rgb;
    // lower reflections catch the neighbouring blocks instead of open sky
    const notch = hash21(floor(vec2(r.x, r.z).mul(11))).sub(0.5).mul(0.3);
    const open = smoothstep(0.0, 0.05, r.y.sub(0.04).add(notch));
    const blocks = mix(vec3(0.07, 0.09, 0.12), vec3(0.2, 0.24, 0.3), hash21(floor(vec2(r.x.mul(23), r.y.mul(40)))));
    const refl = mix(blocks, skyRefl, open);
    const cos = max(dot(view.negate(), n), 0);
    const fres = pow(float(1).sub(cos), 3.5).mul(0.7).add(mix(float(0.14), float(0.24), isCurtain));
    const tintPick = hash11(id.add(5.9));
    const tint = mix(mix(vec3(0.7, 0.9, 1.1), vec3(0.72, 1.0, 0.96), step(0.5, tintPick)), vec3(0.98, 0.92, 0.82), step(0.86, tintPick));
    const paneTone = mix(float(0.82), cellRand.mul(0.34).add(0.83), float(1).sub(lod)).mul(hash11(id.add(17.9)).mul(0.75).add(0.55));
    const glint = pow(max(dot(r, sun), 0), 220).mul(9);
    let glass = refl.mul(tint).mul(fres).mul(paneTone).add(room.mul(tint).mul(float(1).sub(fres)).mul(0.75)).add(v3(DAY.sunColor).mul(glint));
    // the head of the reveal shades the top of the glass
    glass = glass.mul(smoothstep(0.84, 0.98, wy).mul(near).mul(isCurtain.oneMinus()).mul(-0.45).add(1));

    // ---- mullions and transoms ----
    const half = abs(fract(f.x.mul(2)).sub(0.5)).mul(bw.mul(0.5));
    const mullionX = smoothstep(0.055, 0.03, bw.mul(0.25).sub(half)).mul(isCurtain);
    const transom = smoothstep(0.05, 0.028, abs(f.y.sub(0.56)).mul(fh)).mul(isCurtain);
    const centre = smoothstep(0.05, 0.025, abs(wx.sub(0.5)).mul(bw)).mul(isRibbon.add(isCurtain.oneMinus().mul(0.7)));
    const bars = clamp(max(max(mullionX, transom), centre), 0, 1).mul(near);
    const barColor = mix(vec3(0.16, 0.18, 0.2), vec3(0.55, 0.58, 0.6), step(0.55, hash11(id.add(8.2)))).mul(light).mul(0.8);
    glass = mix(glass, barColor, bars);
    // spandrel panels between floors on curtain walls are darker glass
    const spandrel = mix(refl.mul(tint).mul(fres.mul(0.85)).add(metal.mul(light).mul(0.5)), wallCol, isCurtain.oneMinus());
    const solidPart = mix(wallCol, spandrel, isCurtain.mul(parapet.oneMinus()).mul(roof.oneMinus()));
    // aluminium caps standing proud at every bay line
    const cap = smoothstep(0.05, 0.02, min(f.x, float(1).sub(f.x)).mul(bw)).mul(isCurtain).mul(near).mul(roof.oneMinus());
    const col = mix(mix(solidPart, glass, win), barColor.mul(1.25), cap);
    return aerial(skyCube)(col);
  })();
  return material;
}

function groundMaterial(skyCube) {
  const material = new THREE.MeshBasicNodeMaterial();
  material.fog = false;
  material.colorNode = Fn(() => {
    const p = positionWorld.xz;
    const grid = fract(p.div(46));
    const fw = fwidth(p.x.div(46)).add(0.001);
    const road = max(smoothstep(float(0.12).add(fw), float(0.12).sub(fw), grid.x), smoothstep(float(0.14).add(fw), float(0.14).sub(fw), grid.y));
    const block = hash21(floor(p.div(11)));
    const ambient = skyGradient(vec3(0.2, 0.9, 0.1)).add(v3(SUN_LIGHT).mul(DAY.sunDir.y));
    const col = mix(vec3(0.1, 0.1, 0.09).add(block.mul(0.1)), vec3(0.055, 0.058, 0.064), road).mul(ambient);
    return aerial(skyCube)(col);
  })();
  return material;
}

export function createSkyline(skyCube) {
  const random = rng(20160301);
  const boxes = [];
  const add = (x, z, w, d, base, top, seed) => boxes.push({ x, z, w, d, base, top, seed });
  // projecting piers give the nearer masonry towers real depth and a broken silhouette
  const fins = (x, z, w, d, top, seed) => {
    const gap = Math.max(2.8, seed[3] * 2);
    const style = [seed[0], 3, seed[2], seed[3]];
    for (const [len, along] of [[w, 'x'], [d, 'z']]) {
      const n = Math.max(2, Math.round(len / gap));
      for (let i = 0; i <= n; i++) {
        const t = -len / 2 + (len * i) / n;
        for (const side of [-1, 1]) {
          const px = along === 'x' ? x + t : x + side * (w / 2 + 0.18);
          const pz = along === 'x' ? z + side * (d / 2 + 0.18) : z + t;
          add(px, pz, along === 'x' ? 0.42 : 0.36, along === 'x' ? 0.36 : 0.42, -140, top + (i % 3 === 0 ? 1.1 : 0.2), style);
        }
      }
    }
  };

  const tower = (x, z, w, d, top, style, bay = null) => {
    const id = boxes.length + 1;
    const fh = 3.1 + random() * 0.8;
    const bw = bay ?? (style === 1 ? 1.6 + random() : 1.9 + random() * 1.5);
    const seed = [id, style, fh, bw];
    const stepped = style === 0 && random() > 0.35;
    let shoulder = top;
    if (stepped) {
      const t1 = top - 14 - random() * 10;
      shoulder = t1;
      const t2 = top - 5 - random() * 3;
      add(x, z, w, d, -140, t1, seed);
      add(x, z, w * 0.72, d * 0.72, t1, t2, seed);
      add(x, z, w * 0.46, d * 0.46, t2, top, seed);
      const tip = top + 4 + random() * 7;
      add(x, z, w * 0.16, d * 0.16, top, tip, [id, 1, 1.2, 0.5]);
    } else {
      add(x, z, w, d, -140, top, seed);
      // rooftop plant: tanks and lift overruns
      for (let i = 0; i < 3; i++) {
        if (random() > 0.5) add(x + (random() - 0.5) * w * 0.7, z + (random() - 0.5) * d * 0.7, 1.2 + random() * 2.5, 1.2 + random() * 2.5, top, top + 0.8 + random() * 2.2, [id, 3, 2, 1]);
      }
      if (random() > 0.45) add(x + (random() - 0.5) * w * 0.3, z + (random() - 0.5) * d * 0.3, w * (0.25 + random() * 0.3), d * (0.25 + random() * 0.3), top, top + 2 + random() * 5, [id, style, 2.4, 1.4]);
      if (random() > 0.75) {
        const mast = top + 8 + random() * 14;
        add(x + w * 0.2, z - d * 0.2, 0.35, 0.35, top, mast, [id, 3, 1.2, 0.5]);
      }
    }
    if (Math.hypot(x, z) < 135 && style === 0) fins(x, z, w, d, shoulder, seed);
  };

  // landmark towers placed for the hero and rooftop compositions: slim tinted
  // glass behind the rules sign, set well back so the haze softens it
  tower(-6.5, -112, 15, 13, 47, 1, 1.8);
  add(-6.5, -112, 10.5, 9, 47, 55, [901, 1, 3.4, 1.5]);
  add(-6.5, -112, 0.4, 0.4, 55, 68, [902, 3, 1, 1]);
  tower(31, -104, 17, 16, 30, 1);
  tower(-52, -76, 15, 18, 25, 1);
  tower(58, -52, 14, 14, 34, 0);
  tower(-62, 6, 18, 20, 13, 1);
  tower(64, 22, 20, 15, 8, 2);
  tower(-30, -158, 22, 18, 58, 1);
  tower(36, 68, 18, 18, 22, 0);
  tower(-44, 56, 16, 20, -4, 0);
  // a middle layer just clearing the north parapet
  tower(19, -70, 11, 10, 14, 0);
  tower(-27, -86, 12, 12, 21, 2);
  tower(8, -150, 14, 12, 34, 1);
  tower(-68, -118, 16, 16, 38, 0);

  // west: what the red hall sees over the opposite roof
  tower(-78, -5, 13, 12, 19, 1);
  tower(-58, 11, 11, 11, 13, 0);
  tower(-97, -27, 17, 15, 24, 1);
  tower(-112, 18, 18, 16, 29, 2);

  const occupied = boxes.filter((b) => b.base < -100).map((b) => ({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.75 }));
  const place = (rMin, rMax, count, wMin, wMax, topFn) => {
    let placed = 0;
    for (let tries = 0; tries < count * 20 && placed < count; tries++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(rMin * rMin + random() * (rMax * rMax - rMin * rMin));
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const w = wMin + random() * (wMax - wMin);
      const d = wMin + random() * (wMax - wMin);
      const rad = Math.max(w, d) * 0.75;
      if (occupied.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + rad + 3)) continue;
      occupied.push({ x, z, r: rad });
      const style = random() < 0.35 ? 0 : random() < 0.75 ? 1 : 2;
      tower(x, z, w, d, topFn(r), style);
      placed++;
    }
  };
  place(46, 90, 18, 11, 19, () => -40 + random() * 48);
  place(36, 150, 60, 8, 17, () => -92 + random() * 56);
  place(30, 210, 110, 9, 20, () => -128 + random() * 50);
  place(90, 230, 120, 13, 27, () => -78 + Math.pow(random(), 1.5) * 126);
  place(230, 520, 330, 15, 34, () => -105 + Math.pow(random(), 1.8) * 160);
  place(520, 950, 380, 22, 48, () => -100 + Math.pow(random(), 2.2) * 150);

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.translate(0, 0.5, 0);
  geometry.deleteAttribute('uv');
  const seeds = new Float32Array(boxes.length * 4);
  boxes.forEach((b, i) => seeds.set(b.seed, i * 4));
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const extents = new Float32Array(boxes.length * 2);
  boxes.forEach((b, i) => extents.set([b.base, b.top], i * 2));
  geometry.setAttribute('extent', new THREE.InstancedBufferAttribute(extents, 2));
  const mesh = new THREE.InstancedMesh(geometry, facadeMaterial(skyCube), boxes.length);
  const m = new THREE.Matrix4();
  boxes.forEach((b, i) => {
    m.makeScale(b.w, b.top - b.base, b.d).setPosition(b.x, b.base, b.z);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = 'skyline';

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), groundMaterial(skyCube));
  ground.position.y = -139;
  ground.name = 'city-ground';

  const group = new THREE.Group();
  group.add(mesh, ground);
  return group;
}
