// Furnishings and fixtures. Round parts are real geometry (merged per material,
// lit from the irradiance volume); each one also registers simple collision and
// bake occluder boxes where it matters.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { POOL, WADE, COPING, GRATE, CEIL_Y, ROOF_Y, JETS, SKIMMERS, POLE_RADIUS, COLORS as C } from '../config.js';
import { signUv, LOCKER_NUMBERS } from './signage.js';
import { SKYLIGHTS, wing } from './layout.js';
import { OPENINGS, OPENING_H, FACADE_IN, FACADE_OUT } from '../config.js';
import { mulberry } from '../materials/noise.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const random = mulberry(4242);


function kit(b) {
  const matrix = (pos, rot = [0, 0, 0], scale = [1, 1, 1]) =>
    new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scale));
  const aim = (pos, dir, scale = [1, 1, 1]) =>
    new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromUnitVectors(UP, V(...dir).normalize()), V(...scale));
  const add = (geometry, m, mat, color, extra = {}) => b.mesh(geometry, m, { mat, color, ...extra });
  let plates = 0; // locker numbers handed out in building order
  const rbox = (size, pos, mat, color, radius = 0.008, rot, extra) =>
    add(new RoundedBoxGeometry(size[0], size[1], size[2], 2, Math.min(radius, Math.min(...size) * 0.49)), matrix(pos, rot), mat, color, extra);
  const box = (size, pos, mat, color, rot, extra) => add(new THREE.BoxGeometry(...size), matrix(pos, rot), mat, color, extra);
  const cyl = (r, h, pos, mat, color, rot, seg = 20, r2 = r) => add(new THREE.CylinderGeometry(r, r2, h, seg), matrix(pos, rot), mat, color);
  const rod = (a, c, r, mat, color, seg = 12) => {
    const p = V(...a);
    const q = V(...c);
    const d = q.clone().sub(p);
    add(new THREE.CylinderGeometry(r, r, d.length(), seg), aim(p.add(q).multiplyScalar(0.5).toArray(), d.toArray()), mat, color);
  };
  const tube = (points, r, mat, color, segments = 64, radial = 14) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, 'centripetal');
    add(new THREE.TubeGeometry(curve, segments, r, radial, false), null, mat, color);
  };
  const torus = (R, r, pos, mat, color, rot, seg = 40) => add(new THREE.TorusGeometry(R, r, 10, seg), matrix(pos, rot), mat, color);
  // a lit diffuser (power > 0) or the glass of a lamp that is off in daylight
  const lens = (geometry, m, color, power = 0) => b.mesh(geometry, m, { mat: power ? 'lamp' : 'lens', color, useUv: false, data: [power, 0] });
  return { matrix, aim, add, rbox, box, cyl, rod, tube, torus, lens, number: () => (plates++ % LOCKER_NUMBERS) + 1 };
}

export function buildProps(b, lamps) {
  const k = kit(b);
  rulesSign(b, k);
  ladders(b, k);
  divingBoard(b, k);
  grates(k);
  benches(b, k);
  for (const s of [-1, 1]) {
    const w = wing(s);
    lockerRooms(b, k, w);
    showers(b, k, w);
    washroom(b, k, w);
  }
  lampFixtures(k, lamps);
  courtyardDetails(b, k);
  stairRails(k);
  roofEquipment(b, k);
  glazing(b, k);
  slatCeilings(k, lamps);
  filtration(k);
  doorFrames(k);
  wallMirrors(k);
  passageFittings(b, k);
}

/** Brushed aluminium thresholds, corner guards and head trims at the archways. */
function doorFrames(k) {
  const alu = [0.62, 0.63, 0.62];
  for (const s of [-1, 1]) {
    for (const [z0, z1] of OPENINGS) {
      const zm = (z0 + z1) / 2;
      const w = z1 - z0 - 0.008;
      const inX = s * (FACADE_IN - 0.035);
      const outX = s * (FACADE_OUT + 0.035);
      // ribbed threshold plate
      k.rbox([0.09, 0.008, w], [s * (FACADE_IN + 0.175), 0.002, zm], 'steel', alu, 0.003);
      for (const dx of [-0.028, 0, 0.028]) k.box([0.006, 0.004, w - 0.04], [s * (FACADE_IN + 0.175) + dx, 0.0072, zm], 'steel', [0.4, 0.41, 0.41]);
      for (const z of [z0 + 0.004, z1 - 0.004]) {
        const dz = z === z0 + 0.004 ? 1 : -1;
        for (const x of [inX, outX]) {
          const dir = x === inX ? s : -s;
          k.rbox([0.032, OPENING_H, 0.004], [x + dir * 0.016, OPENING_H / 2, z + dz * 0.002], 'steel', alu, 0.0016);
          k.rbox([0.004, OPENING_H, 0.032], [x - dir * 0.001, OPENING_H / 2, z - dz * 0.014], 'steel', alu, 0.0016);
          for (const y of [0.22, 0.9, 1.6, 2.25]) k.cyl(0.0045, 0.004, [x - dir * 0.0035, y, z - dz * 0.018], 'chrome', [0.7, 0.7, 0.7], [0, 0, Math.PI / 2], 8);
        }
      }
      // head trim
      for (const x of [s * (FACADE_IN - 0.004), s * (FACADE_OUT + 0.004)]) k.rbox([0.012, 0.05, w], [x, OPENING_H + 0.026, zm], 'steel', alu, 0.004);
    }
  }
}

/** Small fogged mirrors on the bay partitions, with shelves beneath. */
function wallMirrors(k) {
  for (const s of [-1, 1]) {
    for (const [z, face] of [[3.65, 1], [-6.3, -1]]) {
      const x = s * 8.5;
      const fz = z + face * 0.108;
      k.add(new THREE.PlaneGeometry(0.62, 0.84), k.matrix([x, 1.52, fz], [0, face > 0 ? 0 : Math.PI, 0]), 'mirror', [0.85, 0.87, 0.87]);
      for (const dx of [-0.322, 0.322]) k.rbox([0.022, 0.86, 0.018], [x + dx, 1.52, fz], 'chrome', [0.72, 0.74, 0.75], 0.006);
      for (const dy of [-0.432, 0.432]) k.rbox([0.664, 0.022, 0.018], [x, 1.52 + dy, fz], 'chrome', [0.72, 0.74, 0.75], 0.006);
      k.rbox([0.66, 0.014, 0.1], [x, 1.04, fz + face * 0.05], 'chrome', [0.74, 0.75, 0.76], 0.005);
      k.cyl(0.026, 0.12, [x - 0.2, 1.11, fz + face * 0.05], 'vinyl', [0.06, 0.22, 0.42]);
      k.cyl(0.021, 0.09, [x - 0.12, 1.095, fz + face * 0.06], 'vinyl', [0.78, 0.74, 0.62]);
    }
  }
}

/** Skimmer mouths at the water line, return jets and the floor drains. */
function filtration(k) {
  const abs = [0.74, 0.75, 0.73];
  const chrome = [0.78, 0.8, 0.82];
  for (const [x, z, dx, dz] of SKIMMERS) {
    const yaw = Math.atan2(dx, dz);
    const at = (out, y, along = 0) => [x + dx * out + dz * along, y, z + dz * out - dx * along];
    k.rbox([0.3, 0.12, 0.014], at(0.007, -0.163), 'vinyl', abs, 0.006, [0, yaw, 0]);
    k.rbox([0.23, 0.052, 0.006], at(0.0145, -0.158), 'dark', [0.012, 0.014, 0.016], 0.003, [0, yaw, 0]);
    // the weir flap bobbing in the mouth
    k.rbox([0.215, 0.026, 0.004], at(0.019, -0.176), 'vinyl', [0.62, 0.64, 0.63], 0.002, [0.35 * dz, yaw, -0.35 * dx]);
    for (const along of [-0.132, 0.132]) k.cyl(0.0055, 0.005, at(0.016, -0.115, along), 'chrome', chrome, [Math.PI / 2, 0, -yaw], 10);
  }
  for (const [x, y, z, dx, dz] of JETS) {
    const yaw = Math.atan2(dx, dz);
    const at = (out) => [x + dx * out, y, z + dz * out];
    k.cyl(0.062, 0.012, at(0.006), 'chrome', chrome, [Math.PI / 2, 0, -yaw], 32);
    k.torus(0.036, 0.008, at(0.014), 'chrome', chrome, [0, yaw, 0], 32);
    k.cyl(0.028, 0.006, at(0.015), 'dark', [0.008, 0.01, 0.012], [Math.PI / 2, 0, -yaw], 24);
    k.add(new THREE.SphereGeometry(0.014, 16, 10), k.matrix(at(0.016), [0, yaw, 0], [1, 1, 0.6]), 'vinyl', [0.6, 0.62, 0.62]);
  }
  // main drain covers: slatted squares set into the floor
  for (const [x, z, floor, size] of [[0.65, -2.95, POOL.floor, 0.46], [0.65, 0.9, POOL.floor, 0.46], [2.0, 11.75, WADE.floor, 0.26]]) {
    k.box([size, 0.006, size], [x, floor + 0.003, z], 'dark', [0.09, 0.12, 0.13]);
    for (let i = 0; i < Math.round(size / 0.036); i++) k.box([size - 0.03, 0.004, 0.014], [x, floor + 0.0062, z - size / 2 + 0.03 + i * 0.036], 'steel', [0.6, 0.65, 0.68]);
    for (const d of [-size / 2, size / 2]) {
      k.box([0.014, 0.006, size + 0.014], [x + d, floor + 0.0045, z], 'steel', [0.4, 0.43, 0.45]);
      k.box([size, 0.006, 0.014], [x, floor + 0.0045, z + d], 'steel', [0.4, 0.43, 0.45]);
    }
  }
}

/** Aluminium slat ceilings in the halls and the north passage, open at lamps and skylights. */
function slatCeilings(k, lamps) {
  const y = CEIL_Y - 0.052;
  const color = [0.6, 0.61, 0.6];
  const holes = [
    ...lamps.filter((l) => l.type === 'panel').map((l) => ({ x0: l.pos[0] - l.size[0] / 2 - 0.05, x1: l.pos[0] + l.size[0] / 2 + 0.05, z0: l.pos[2] - l.size[1] / 2 - 0.05, z1: l.pos[2] + l.size[1] / 2 + 0.05 })),
    ...SKYLIGHTS.map((s) => ({ x0: s.x[0] - 0.02, x1: s.x[1] + 0.02, z0: s.z[0] - 0.02, z1: s.z[1] + 0.02 })),
  ];
  const run = (x0, x1, z) => {
    const cuts = holes.filter((h) => z + 0.036 > h.z0 && z - 0.036 < h.z1 && h.x1 > x0 && h.x0 < x1).sort((a, c) => a.x0 - c.x0);
    let from = x0;
    for (const h of [...cuts, { x0: x1, x1 }]) {
      const to = Math.min(h.x0, x1);
      if (to - from > 0.02) k.box([to - from, 0.012, 0.072], [(from + to) / 2, y, z], 'paint', color);
      from = Math.max(from, h.x1);
    }
  };
  for (const [x0, x1] of [[5.36, 9.64], [-9.64, -5.36]]) for (let z = -11.3; z < 7.62; z += 0.105) run(x0, x1, z);
  for (let z = -13.59; z < -11.36; z += 0.105) run(-9.64, 9.64, z);
  // dark carrier rails above the slats, clear of the openings
  const rail = [0.09, 0.095, 0.1];
  for (const s of [-1, 1]) {
    for (const x of [5.55, 6.9, 8.15, 9.45]) {
      let from = -11.3;
      const cuts = holes.filter((h) => s * x + 0.03 > h.x0 && s * x - 0.03 < h.x1).sort((a, c) => a.z0 - c.z0);
      for (const h of [...cuts, { z0: 7.62, z1: 7.62 }]) {
        const to = Math.min(h.z0, 7.62);
        if (to - from > 0.05) k.box([0.03, 0.036, to - from], [s * x, y + 0.026, (from + to) / 2], 'paint', rail);
        from = Math.max(from, h.z1);
      }
    }
    // angle trim where ceiling meets wall
    for (const x of [5.372, 9.628]) k.box([0.03, 0.022, 18.9], [s * x, y - 0.004, -1.84], 'paint', [0.72, 0.73, 0.72]);
  }
}

/** Props that animate: the yellow raft. Built into its own builder. */
export function buildFloat(b) {
  const k = kit(b);
  const yellow = [0.9, 0.56, 0.006];
  const weld = [0.78, 0.43, 0.004];
  const ribs = 7;
  const width = 1.3;
  const len = 1.85;
  const r = width / ribs / 2;
  for (let i = 0; i < ribs; i++) {
    const x = -width / 2 + r + i * r * 2;
    k.add(new THREE.CapsuleGeometry(r * 1.05, len - r * 2 - 0.44, 12, 28), k.matrix([x, 0, 0.125], [Math.PI / 2, 0, 0], [1, 1, 0.8]), 'inflatable', i % 2 ? yellow : [0.93, 0.62, 0.012]);
  }
  // welded seams between the tubes
  for (let i = 1; i < ribs; i++) k.rod([-width / 2 + i * r * 2, 0.036, -len / 2 + 0.4], [-width / 2 + i * r * 2, 0.036, len / 2 - 0.1], 0.0055, 'inflatable', weld, 8);
  // perimeter bolsters and the raised pillow at the head
  k.add(new THREE.CapsuleGeometry(0.092, width - 0.1, 10, 24), k.matrix([0, 0.012, len / 2 - 0.09], [0, 0, Math.PI / 2], [0.85, 1, 1]), 'inflatable', yellow);
  k.add(new THREE.CapsuleGeometry(0.135, width - 0.2, 12, 28), k.matrix([0, 0.05, -len / 2 + 0.2], [0, 0, Math.PI / 2], [0.74, 1, 1.12]), 'inflatable', [0.93, 0.62, 0.012]);
  // the welded sheet that every tube grows out of, head to foot
  k.rbox([width - 0.2, 0.014, len - 0.34], [0, -0.046, -0.02], 'inflatable', [0.7, 0.39, 0.004], 0.0068);
  for (const z of [-len / 2 + 0.36, len / 2 - 0.17]) k.rod([-width / 2 + 0.05, 0.02, z], [width / 2 - 0.05, 0.02, z], 0.007, 'inflatable', weld, 8);
  for (const x of [-width / 2 + 0.004, width / 2 - 0.004]) k.rod([x, -0.004, -len / 2 + 0.2], [x, -0.004, len / 2 - 0.12], 0.006, 'inflatable', weld, 8);
  // air valve and the two grab lines
  k.cyl(0.026, 0.012, [0.5, 0.098, len / 2 - 0.12], 'vinyl', [0.75, 0.75, 0.72]);
  k.cyl(0.014, 0.022, [0.5, 0.11, len / 2 - 0.12], 'vinyl', [0.86, 0.86, 0.82]);
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.005);
    k.tube([[x, 0.012, -0.28], [x + side * 0.035, 0.0, -0.18], [x + side * 0.045, -0.004, 0], [x + side * 0.035, 0.0, 0.18], [x, 0.012, 0.28]], 0.0065, 'rope', [0.8, 0.79, 0.74], 40, 8);
    for (const z of [-0.29, 0.29]) k.cyl(0.022, 0.02, [x, 0.014, z], 'inflatable', weld, [0, 0, Math.PI / 2]);
  }
}

function rulesSign(b, k) {
  const cx = 0;
  const cy = 1.7;
  const w = 1.98;
  const h = 1.82;
  const z = -11.0;
  k.rbox([w + 0.03, h + 0.03, 0.022], [cx, cy, z + 0.017], 'dark', [0.03, 0.032, 0.035], 0.012);
  k.add(signUv(new THREE.PlaneGeometry(w, h), 'rules'), k.matrix([cx, cy, z + 0.0295]), 'sign', [1, 1, 1]);
  const bx = (w / 2) * (1 - (92 / 1240) * 2);
  const by = (h / 2) * (1 - (92 / 1140) * 2);
  const top = (h / 2) * (1 - (56 / 1140) * 2);
  for (const [dx, dy] of [[-bx, by], [bx, by], [-bx, -by], [bx, -by], [0, top], [0, -top]]) {
    k.cyl(0.03, 0.006, [cx + dx, cy + dy, z + 0.033], 'steel', [0.4, 0.39, 0.37], [Math.PI / 2, 0, 0], 24);
    k.cyl(0.018, 0.017, [cx + dx, cy + dy, z + 0.043], 'steel', [0.45, 0.43, 0.4], [Math.PI / 2, random() * 1, 0], 6);
  }
  // the rolled steel rim, enamelled navy
  const rim = [];
  const rx = w / 2 - 0.006;
  const ry = h / 2 - 0.006;
  const corner = 0.045;
  for (const [ox, oy, from] of [[rx - corner, ry - corner, 0], [-rx + corner, ry - corner, 1], [-rx + corner, -ry + corner, 2], [rx - corner, -ry + corner, 3]]) {
    for (let i = 0; i <= 6; i++) {
      const a = ((from + i / 6) * Math.PI) / 2;
      rim.push(V(cx + ox + Math.cos(a) * corner, cy + oy + Math.sin(a) * corner, z + 0.031));
    }
  }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true, 'catmullrom', 0.02), 320, 0.011, 12, true), null, 'paint', [0.012, 0.025, 0.07]);
  b.collider([-1.02, 0.75, z], [1.02, 2.64, z + 0.06]);
}

function ladders(b, k) {
  const steel = [0.62, 0.64, 0.66];
  const one = (edgeX, dir, z) => {
    // dir: +1 when the pool lies toward +x of the edge
    for (const dz of [-0.27, 0.27]) {
      const X = (u) => edgeX + dir * u;
      k.tube([
        [X(-0.46), 0.0, z + dz], [X(-0.46), 0.44, z + dz], [X(-0.41), 0.74, z + dz], [X(-0.22), 0.87, z + dz], [X(0.02), 0.84, z + dz],
        [X(0.14), 0.66, z + dz], [X(0.17), 0.3, z + dz], [X(0.14), -0.3, z + dz], [X(0.12), -0.9, z + dz], [X(0.11), -1.38, z + dz], [X(0.015), -1.46, z + dz],
      ], POLE_RADIUS, 'chrome', steel, 110, 20);
      k.cyl(0.052, 0.014, [X(0.008), -1.46, z + dz], 'chrome', steel, [0, 0, Math.PI / 2], 24);
      // escutcheon, collar and bolts
      k.cyl(0.062, 0.012, [X(-0.46), 0.006, z + dz], 'chrome', steel, undefined, 32, 0.066);
      k.cyl(0.038, 0.03, [X(-0.46), 0.026, z + dz], 'chrome', steel);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        k.cyl(0.0075, 0.008, [X(-0.46) + Math.cos(a) * 0.046, 0.016, z + dz + Math.sin(a) * 0.046], 'steel', [0.35, 0.34, 0.32], undefined, 6);
      }
      b.collider([Math.min(X(-0.52), X(-0.4)), 0, z + dz - 0.03], [Math.max(X(-0.52), X(-0.4)), 0.86, z + dz + 0.03], 'metal');
    }
    for (const y of [-0.34, -0.64, -0.94, -1.24]) {
      k.rbox([0.085, 0.032, 0.53], [edgeX + dir * 0.135, y, z], 'steel', [0.62, 0.63, 0.64], 0.012);
    }
  };
  one(POOL.x0, 1, 2.15);
  one(POOL.x1, -1, -3.75);
  // grab rail into the wading pool
  for (const dz of [-0.22, 0.22]) {
    const z = 11.15 + dz;
    k.tube([[WADE.x1 + 0.42, 0, z], [WADE.x1 + 0.4, 0.6, z], [WADE.x1 + 0.18, 0.76, z], [WADE.x1 - 0.12, 0.5, z], [WADE.x1 - 0.18, -0.1, z], [WADE.x1 - 0.2, -0.5, z]], 0.019, 'chrome', steel, 60, 12);
    k.cyl(0.055, 0.012, [WADE.x1 + 0.42, 0.006, z], 'chrome', steel);
  }
}

function divingBoard(b, k) {
  const x = 0.65;
  const white = [0.76, 0.77, 0.75];
  // the tiled block under the rear of the plank, on a low plinth
  b.box([x - 0.42, 0, -7.42], [x + 0.42, 0.09, -6.3], { mat: 'concrete', color: [0.66, 0.66, 0.63], bevel: 0.025, surface: 'concrete' });
  b.box([x - 0.29, 0.09, -7.24], [x + 0.29, 0.47, -6.46], { color: [0.77, 0.78, 0.76], tile: [0.1, 0.1], bevel: 0.025, surface: 'concrete' });
  // rubber fulcrum pad and the bolted saddle
  k.rbox([0.5, 0.035, 0.14], [x, 0.488, -6.53], 'dark', [0.03, 0.03, 0.032], 0.012);
  k.rbox([0.5, 0.035, 0.1], [x, 0.488, -7.12], 'steel', [0.6, 0.62, 0.63], 0.01);
  for (const dx of [-0.16, 0, 0.16]) k.cyl(0.015, 0.012, [x + dx, 0.62, -7.12], 'chrome', [0.74, 0.75, 0.76], undefined, 6);
  // short chrome grab rails either side
  for (const dx of [-0.37, 0.37]) {
    k.tube([[x + dx, 0.09, -7.34], [x + dx, 0.8, -7.34], [x + dx, 0.9, -7.24], [x + dx, 0.9, -6.88], [x + dx, 0.8, -6.78], [x + dx, 0.09, -6.78]], 0.021, 'chrome', [0.74, 0.76, 0.78], 70, 14);
  }
  // the plank: a thick moulded slab with a blue non-slip tread
  const plank = (half, from, to, depth, bevel) => {
    const shape = new THREE.Shape();
    shape.moveTo(-half, from);
    shape.lineTo(half, from);
    shape.lineTo(half, to - 0.07);
    shape.quadraticCurveTo(half, to, half - 0.08, to);
    shape.lineTo(-half + 0.08, to);
    shape.quadraticCurveTo(-half, to, -half, to - 0.07);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 12 });
    geo.rotateX(Math.PI / 2);
    return geo;
  };
  k.add(plank(0.26, 0, 3.02, 0.07, 0.018), k.matrix([x, 0.593, -7.3]), 'board', white);
  k.add(plank(0.17, 0.75, 2.94, 0.004, 0), k.matrix([x, 0.6145, -7.3]), 'grip', [0.075, 0.22, 0.38]);
  b.collider([x - 0.26, 0.5, -7.3], [x + 0.26, 0.62, -4.28], 'wood');
  b.occluder([x - 0.26, 0.51, -7.3], [x + 0.26, 0.6, -4.28], [0.62, 0.64, 0.63]);
}

function grates(k) {
  const white = [0.6, 0.61, 0.59];
  for (const R of [POOL, WADE]) {
    const o = COPING + 0.004;
    const w = GRATE - 0.008;
    const x0 = R.x0 - COPING - GRATE;
    const x1 = R.x1 + COPING + GRATE;
    const z0 = R.z0 - COPING - GRATE;
    const z1 = R.z1 + COPING + GRATE;
    const pitch = 0.027;
    const bar = (size, pos) => k.box(size, pos, 'paint', white);
    for (let x = x0 + pitch / 2; x < x1; x += pitch) {
      bar([0.017, 0.022, w], [x, -0.012, R.z0 - o - w / 2]);
      bar([0.017, 0.022, w], [x, -0.012, R.z1 + o + w / 2]);
    }
    for (let z = R.z0 - COPING + pitch / 2; z < R.z1 + COPING; z += pitch) {
      bar([w, 0.022, 0.017], [R.x0 - o - w / 2, -0.012, z]);
      bar([w, 0.022, 0.017], [R.x1 + o + w / 2, -0.012, z]);
    }
    // continuous rails holding the slats
    for (const z of [R.z0 - o - w + 0.004, R.z0 - o - 0.006, R.z1 + o + 0.006, R.z1 + o + w - 0.004]) bar([x1 - x0, 0.01, 0.009], [(x0 + x1) / 2, -0.021, z]);
    for (const x of [R.x0 - o - w + 0.004, R.x0 - o - 0.006, R.x1 + o + 0.006, R.x1 + o + w - 0.004]) bar([0.009, 0.01, R.z1 - R.z0 + COPING * 2], [x, -0.021, (R.z0 + R.z1) / 2]);
  }
}

function bench(b, k, cx, cz, length, along, frame, y = 0) {
  const alongX = along === 'x';
  const put = (u, v, h) => (alongX ? [cx + u, y + h, cz + v] : [cx + v, y + h, cz + u]);
  const dims = (u, h, v) => (alongX ? [u, h, v] : [v, h, u]);
  const slatW = 0.074;
  for (let i = 0; i < 5; i++) {
    const v = -0.172 + i * 0.086;
    const geo = new RoundedBoxGeometry(...dims(length, 0.036, slatW), 3, 0.012);
    // grain coordinates in metres along and across each slat
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const offset = random() * 7;
    for (let j = 0; j < pos.count; j++) {
      const u = alongX ? pos.getX(j) : pos.getZ(j);
      const across = (alongX ? pos.getZ(j) : pos.getX(j)) + pos.getY(j);
      uv.setXY(j, u + offset, across + offset * 0.37);
    }
    const tone = 0.86 + random() * 0.3;
    k.add(geo, k.matrix(put(0, v, 0.448)), 'timber', C.timber.map((c) => c * tone));
    for (const u of [-length / 2 + 0.2, length / 2 - 0.2]) k.cyl(0.007, 0.004, put(u, v, 0.4675), 'steel', [0.4, 0.4, 0.4], undefined, 8);
  }
  for (const u of [-length / 2 + 0.2, length / 2 - 0.2]) {
    k.rbox(dims(0.05, 0.036, 0.44), put(u, 0, 0.412), 'paint', frame, 0.008);
    for (const v of [-0.17, 0.17]) {
      k.rbox(dims(0.05, 0.39, 0.045), put(u, v, 0.2), 'paint', frame, 0.01);
      k.cyl(0.036, 0.01, put(u, v, 0.005), 'dark', [0.03, 0.03, 0.03]);
    }
    k.rbox(dims(0.036, 0.03, 0.34), put(u, 0, 0.09), 'paint', frame, 0.008);
  }
  const min = put(-length / 2, -0.21, 0);
  const max = put(length / 2, 0.21, 0.466);
  b.collider(min, max, 'wood');
  b.occluder(put(-length / 2, -0.21, 0.41), max, [0.25, 0.13, 0.06]);
}

function towel(k, pos, color, rot = 0, accent = [0.8, 0.8, 0.76]) {
  const turn = (u, v) => [pos[0] + u * Math.cos(rot) + v * Math.sin(rot), pos[2] - u * Math.sin(rot) + v * Math.cos(rot)];
  const slab = (w, h, d, y, u, v, twist, tone) => {
    const [x, z] = turn(u, v);
    k.rbox([w, h, d], [x, pos[1] + y, z], 'towel', color.map((c) => c * tone), Math.min(0.017, h * 0.48), [0, rot + twist, 0], { accent });
  };
  // three folds, each with its rounded spine toward one side
  slab(0.36, 0.024, 0.25, 0.012, 0, 0, 0, 0.96);
  slab(0.35, 0.022, 0.242, 0.035, 0.004, -0.003, 0.025, 1.0);
  slab(0.335, 0.021, 0.236, 0.056, -0.003, 0.004, -0.04, 1.04);
  for (const [y, w] of [[0.0235, 0.35], [0.046, 0.338]]) {
    const [x, z] = turn(0, -0.12);
    k.add(new THREE.CylinderGeometry(0.0125, 0.0125, w, 14), k.matrix([x, pos[1] + y, z], [0, rot, Math.PI / 2]), 'towel', color, { accent });
  }
}

/** A towel rolled up, its spiral showing at both ends. */
function rolled(k, pos, color, rot = 0, accent = [0.8, 0.8, 0.76]) {
  const axis = [Math.cos(rot), 0, -Math.sin(rot)];
  const centre = [pos[0], pos[1] + 0.056, pos[2]];
  k.add(new THREE.CylinderGeometry(0.056, 0.056, 0.34, 28, 1), k.matrix(centre, [0, rot, Math.PI / 2], [0.94, 1, 1]), 'towel', color, { accent });
  for (const side of [-1, 1]) {
    const at = (r) => [centre[0] + axis[0] * side * r, centre[1], centre[2] + axis[2] * side * r];
    const spiral = [];
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 5.5;
      const radius = 0.006 + (i / 60) * 0.044;
      const base = at(0.171);
      spiral.push([base[0] + Math.sin(rot) * Math.cos(a) * radius, base[1] + Math.sin(a) * radius * 0.94, base[2] + Math.cos(rot) * Math.cos(a) * radius]);
    }
    k.tube(spiral, 0.0048, 'towel', color.map((c) => c * 0.82), 120, 6);
  }
}

/** A towel thrown over a bench running along z: across the seat, hanging both sides. */
function draped(k, x, z, color, accent = [0.8, 0.8, 0.76]) {
  const along = 0.46;
  const geo = new THREE.PlaneGeometry(1, along, 64, 18);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  const half = 0.222; // seat half width
  const length = 1.02; // length of cloth across
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) * length; // distance across the cloth, from the middle
    const v = p.getZ(i);
    const side = Math.sign(s) || 1;
    const a = Math.abs(s + 0.05);
    const over = Math.max(0, a - half);
    const round = 0.028;
    let px = Math.sign(s + 0.05) * Math.min(a, half);
    let py = 0.472;
    if (over > 0) {
      const bend = Math.min(over / (round * 1.57), 1);
      px += Math.sign(s + 0.05) * Math.sin(bend * 1.57) * round * 0.7;
      py -= (1 - Math.cos(bend * 1.57)) * round + Math.max(0, over - round * 1.57);
    }
    // soft folds, deeper where it hangs free
    const fold = Math.sin(v * 38 + s * 9) * 0.006 + Math.sin(v * 17 - s * 23) * 0.004;
    px += over > 0 ? side * fold * Math.min(1, over / 0.12) * 1.6 : 0;
    py += over > 0 ? 0 : Math.abs(fold) * 0.9;
    p.setXYZ(i, x + px, py, z + v + Math.sin(s * 11) * 0.012);
    uv.setXY(i, v / along + 0.5, s / length + 0.5);
  }
  geo.computeVertexNormals();
  k.add(geo, null, 'towel', color, { accent });
}

/** The two north bays: a bench, a service door, towels on a rail. */
function passageFittings(b, k) {
  for (const s of [-1, 1]) {
    const accent = s > 0 ? C.red : C.blue;
    bench(b, k, s * 3.25, -13.4, 1.35, 'x', accent);
    // service door in a steel frame
    k.rbox([0.98, 2.12, 0.04], [s * 1.98, 1.06, -13.632], 'locker', [0.45, 0.47, 0.48], 0.01);
    k.rbox([0.86, 2.0, 0.03], [s * 1.98, 1.01, -13.612], 'paint', [0.74, 0.76, 0.76], 0.008);
    for (let i = 0; i < 6; i++) k.box([0.5, 0.018, 0.008], [s * 1.98, 0.28 + i * 0.045, -13.595], 'dark', [0.02, 0.022, 0.024]);
    k.rbox([0.03, 0.16, 0.035], [s * 1.64, 1.05, -13.58], 'chrome', [0.74, 0.76, 0.78], 0.01);
    // rail with two towels and a lifebuoy-sized hose reel
    k.rod([s * 3.75, 1.62, -13.55], [s * 4.5, 1.62, -13.55], 0.014, 'chrome', [0.74, 0.76, 0.78]);
    k.rbox([0.27, 0.62, 0.05], [s * 3.93, 1.33, -13.545], 'towel', [0.74, 0.74, 0.7], 0.022, undefined, { accent: s > 0 ? [0.55, 0.05, 0.04] : [0.04, 0.18, 0.5] });
    k.rbox([0.24, 0.5, 0.05], [s * 4.3, 1.39, -13.542], 'towel', accent.map((c) => Math.min(0.8, c * 1.3)), 0.022, undefined, { accent: [0.8, 0.8, 0.76] });
    k.torus(0.2, 0.024, [s * 2.9, 1.42, -13.6], 'vinyl', [0.04, 0.22, 0.09], [0, 0, 0], 36);
    k.torus(0.15, 0.024, [s * 2.9, 1.42, -13.585], 'vinyl', [0.045, 0.24, 0.1], [0, 0, 0], 36);
    k.cyl(0.05, 0.08, [s * 2.9, 1.42, -13.6], 'locker', [0.4, 0.42, 0.43], [Math.PI / 2, 0, 0]);
  }
}

function benches(b, k) {
  bench(b, k, -3.92, -1.82, 1.7, 'x', C.blue);
  bench(b, k, -0.48, 5.4, 1.75, 'z', C.blue);
  bench(b, k, 3.85, 5.55, 1.5, 'x', C.red);
  for (const s of [-1, 1]) {
    const frame = s > 0 ? C.red : C.blue;
    bench(b, k, s * 8.6, -4.35, 1.7, 'x', frame);
    bench(b, k, s * 8.3, 6.35, 1.5, 'x', frame);
  }
  towel(k, [-4.4, 0.466, -1.82], [0.74, 0.74, 0.7], 0.15, [0.04, 0.18, 0.5]);
  rolled(k, [-3.55, 0.466, -1.79], [0.05, 0.2, 0.52], -0.25);
  draped(k, -0.48, 5.02, [0.05, 0.2, 0.52]);
  rolled(k, [3.45, 0.466, 5.55], [0.62, 0.07, 0.05], 0.35);
  towel(k, [8.05, 0.466, -4.33], [0.62, 0.06, 0.05], -0.2);
  rolled(k, [-8.2, 0.466, -4.33], [0.72, 0.72, 0.68], 1.2, [0.04, 0.18, 0.5]);
  towel(k, [-8.9, 0.466, 6.36], [0.65, 0.66, 0.62], 0.3, [0.04, 0.18, 0.5]);
}

/**
 * A bank of lockers. `face` is the direction the doors look: [x, z]. `open`
 * names a door left ajar, with a fogged mirror stuck inside it.
 */
function lockerBank(b, k, start, step, count, face, accent, open = -1) {
  const W = 0.38;
  const D = 0.48;
  const H = 1.82;
  const [fx, fz] = face;
  const alongX = fz !== 0;
  const total = count * W;
  const cx = start[0] + (alongX ? (step * total) / 2 : 0);
  const cz = start[1] + (alongX ? 0 : (step * total) / 2);
  const size = (w, h, d) => (alongX ? [w, h, d] : [d, h, w]);
  const at = (u, h, depth) => [cx + (alongX ? u : fx * depth), h, cz + (alongX ? fz * depth : u)];
  const yaw = Math.atan2(fx, fz);
  const chrome = [0.76, 0.77, 0.78];
  // tiled plinth and carcass (start is on the wall; depth measured from it)
  b.box(
    [cx - size(total, 0, D)[0] / 2 + (alongX ? 0 : (fx * D) / 2), 0, cz - size(total, 0, D)[2] / 2 + (alongX ? (fz * D) / 2 : 0)],
    [cx + size(total, 0, D)[0] / 2 + (alongX ? 0 : (fx * D) / 2), 0.11, cz + size(total, 0, D)[2] / 2 + (alongX ? (fz * D) / 2 : 0)],
    { mat: 'wall', color: [0.32, 0.32, 0.31], bevel: 0.008, skip: ['ny'] }
  );
  if (open < 0) k.box(size(total, H, D - 0.03), at(0, 0.11 + H / 2, (D - 0.03) / 2), 'locker', [0.2, 0.21, 0.22]);
  else {
    // carcass around the open compartment
    const u = -total / 2 + W * (open + 0.5);
    const left = u - W / 2 + total / 2;
    const right = total / 2 - (u + W / 2);
    if (left > 0.01) k.box(size(left, H, D - 0.03), at(-total / 2 + left / 2, 0.11 + H / 2, (D - 0.03) / 2), 'locker', [0.2, 0.21, 0.22]);
    if (right > 0.01) k.box(size(right, H, D - 0.03), at(total / 2 - right / 2, 0.11 + H / 2, (D - 0.03) / 2), 'locker', [0.2, 0.21, 0.22]);
    k.box(size(W - 0.02, H, 0.02), at(u, 0.11 + H / 2, 0.02), 'dark', [0.05, 0.052, 0.055]);
    for (const h of [0.13, 1.52, H + 0.1]) k.box(size(W - 0.02, 0.018, D - 0.05), at(u, h, (D - 0.05) / 2), 'locker', [0.3, 0.31, 0.32]);
    // a towel on the hook and a bottle on the shelf
    k.rbox(size(0.17, 0.5, 0.05), at(u - 0.05, 1.12, 0.13), 'towel', [0.06, 0.24, 0.55], 0.022, undefined, { accent: [0.8, 0.8, 0.76] });
    k.cyl(0.032, 0.17, at(u + 0.07, 1.62, 0.22), 'vinyl', [0.75, 0.45, 0.05]);
  }
  k.rbox(size(total + 0.02, 0.03, D + 0.012), at(0, 0.11 + H + 0.012, D / 2), 'locker', C.steel, 0.008);
  for (let i = 0; i < count; i++) {
    const u = -total / 2 + W * (i + 0.5);
    const tone = 0.94 + random() * 0.12;
    const door = C.locker.map((c) => c * tone);
    const plate = k.number();
    // door-local placement: ajar doors swing about their left edge
    const swing = i === open ? 1.25 : 0;
    const hinge = u - (W - 0.012) / 2;
    const place = (du, h, out) => {
      const x = du - hinge;
      return at(hinge + x * Math.cos(swing) - out * Math.sin(swing), h, D - 0.016 + x * Math.sin(swing) + out * Math.cos(swing));
    };
    const turn = [0, yaw - swing * (alongX ? Math.sign(fz) : -Math.sign(fx)), 0];
    const part = (geo, du, h, out, mat, color, extra) => k.add(geo, k.matrix(place(du, h, out), turn), mat, color, extra);
    part(new RoundedBoxGeometry(W - 0.012, H - 0.025, 0.022, 2, 0.006), u, 0.11 + H / 2, 0, 'locker', door);
    // pressed louvre vents: angled blades over a dark slot
    for (const base of [H - 0.12, 0.23]) {
      part(new THREE.BoxGeometry(W * 0.56, 0.15, 0.002), u, 0.11 + base - 0.052, 0.0114, 'dark', [0.01, 0.01, 0.011]);
      for (let v = 0; v < 5; v++) {
        const blade = new RoundedBoxGeometry(W * 0.56, 0.019, 0.005, 1, 0.002);
        blade.rotateX(-0.5);
        part(blade, u, 0.11 + base - v * 0.026, 0.0148, 'locker', door);
      }
      part(new RoundedBoxGeometry(W * 0.6, 0.008, 0.007, 1, 0.003), u, 0.11 + base + 0.02, 0.013, 'locker', door);
    }
    // number plate and the wing's colour tab
    part(signUv(new THREE.PlaneGeometry(0.09, 0.045), `num${plate}`), u, 0.11 + H - 0.34, 0.0125, 'sign', [1, 1, 1]);
    for (const du of [-0.052, 0.052]) part(new THREE.SphereGeometry(0.0035, 8, 6), u + du, 0.11 + H - 0.34, 0.012, 'chrome', chrome);
    part(new RoundedBoxGeometry(0.06, 0.012, 0.004, 1, 0.002), u, 0.11 + H - 0.385, 0.0125, 'paint', accent);
    // escutcheon, D-handle and cylinder lock
    const hu = u + W * 0.32;
    part(new RoundedBoxGeometry(0.036, 0.17, 0.006, 2, 0.0028), hu, 1.09, 0.013, 'locker', [0.38, 0.4, 0.42]);
    for (const dh of [-0.05, 0.05]) {
      const post = new THREE.CylinderGeometry(0.0055, 0.0055, 0.026, 10);
      post.rotateX(Math.PI / 2);
      part(post, hu, 1.07 + dh, 0.028, 'chrome', chrome);
    }
    part(new THREE.CapsuleGeometry(0.0085, 0.1, 4, 12), hu, 1.07, 0.042, 'locker', [0.55, 0.57, 0.58]);
    const lock = new THREE.CylinderGeometry(0.0115, 0.0125, 0.014, 18);
    lock.rotateX(Math.PI / 2);
    part(lock, hu, 1.19, 0.02, 'locker', [0.5, 0.52, 0.53]);
    part(new THREE.BoxGeometry(0.0022, 0.011, 0.002), hu, 1.19, 0.028, 'dark', [0.01, 0.01, 0.01]);
    // the shadow line down the edge of each door
    part(new THREE.BoxGeometry(0.007, H - 0.03, 0.004), u - W / 2 + 0.002, 0.11 + H / 2, 0.009, 'dark', [0.012, 0.012, 0.012]);
    if (i === open) {
      // the mirror inside the door
      const mirror = new THREE.PlaneGeometry(0.23, 0.34);
      mirror.rotateY(Math.PI);
      part(mirror, u, 1.47, -0.0125, 'mirror', [0.85, 0.87, 0.87]);
      part(new RoundedBoxGeometry(0.25, 0.014, 0.004, 1, 0.002), u, 1.3, -0.0128, 'chrome', chrome);
      part(new RoundedBoxGeometry(0.25, 0.014, 0.004, 1, 0.002), u, 1.645, -0.0128, 'chrome', chrome);
    }
  }
  const lo = at(-total / 2, 0.11, 0);
  const hi = at(total / 2, 0.11 + H + 0.03, D);
  const min = [Math.min(lo[0], hi[0]), 0.11, Math.min(lo[2], hi[2])];
  const max = [Math.max(lo[0], hi[0]), 0.11 + H + 0.03, Math.max(lo[2], hi[2])];
  b.collider(min, max, 'metal');
  b.occluder(min, max, [0.3, 0.31, 0.32]);
}

function lockerRooms(b, k, w) {
  const s = w.s;
  const x = s * 7.66;
  // cross passage at the middle archway: two facing banks
  lockerBank(b, k, [x, -2.35], s, 5, [0, 1], w.accent);
  lockerBank(b, k, [x, 0.35], s, 5, [0, -1], w.accent);
  // bay B
  lockerBank(b, k, [x, -6.2], s, 5, [0, 1], w.accent, 3);
  lockerBank(b, k, [x, -2.55], s, 5, [0, -1], w.accent);
  // bay D along the outer wall, north of the walkway door
  lockerBank(b, k, [s * 9.65, 3.78], 1, 3, [-s, 0], w.accent);
  // far ends of the aisle
  lockerBank(b, k, [s * 5.5, 7.65], s, 5, [0, -1], w.accent, 2);
  lockerBank(b, k, [s * 5.5, -13.65], s, 6, [0, 1], w.accent);
  // placards
  const key = s > 0 ? 'lockersRed' : 'lockersBlue';
  k.add(signUv(new THREE.PlaneGeometry(0.72, 0.225), key), k.matrix([s * 6.55, 2.3, -13.637]), 'sign', [1, 1, 1]);
}

function showers(b, k, w) {
  const s = w.s;
  const wallX = s * 9.65;
  const out = -s; // direction away from the wall
  const chrome = [0.82, 0.83, 0.84];
  for (const z of [-10.4, -9.4, -8.4, -7.4]) {
    const X = (d) => wallX + out * d;
    k.tube([[X(0.035), 1.05, z], [X(0.035), 1.9, z], [X(0.05), 2.12, z], [X(0.15), 2.2, z], [X(0.29), 2.17, z]], 0.014, 'chrome', chrome, 44, 12);
    k.add(new THREE.CylinderGeometry(0.03, 0.085, 0.045, 28), k.matrix([X(0.31), 2.14, z], [0, 0, -s * 0.32]), 'chrome', chrome);
    k.add(new THREE.CylinderGeometry(0.076, 0.076, 0.006, 32), k.matrix([X(0.318), 2.115, z], [0, 0, -s * 0.32]), 'chrome', [0.62, 0.64, 0.66]);
    const rose = k.matrix([X(0.318), 2.115, z], [0, 0, -s * 0.32]);
    for (const [ring, count] of [[0, 1], [0.02, 8], [0.041, 14], [0.062, 20]]) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const q = V(Math.cos(a) * ring, -0.0042, Math.sin(a) * ring).applyMatrix4(rose);
        k.add(new THREE.CylinderGeometry(0.0034, 0.0034, 0.003, 8), k.matrix(q.toArray(), [0, 0, -s * 0.32]), 'dark', [0.05, 0.055, 0.06]);
      }
    }
    k.torus(0.016, 0.006, [X(0.27), 2.172, z], 'chrome', chrome, [0, 0, -s * 0.32], 20);
    for (const y of [1.45, 1.82]) k.cyl(0.026, 0.018, [X(0.012), y, z], 'chrome', chrome, [0, 0, Math.PI / 2]);
    // mixer
    k.cyl(0.058, 0.022, [X(0.012), 1.12, z], 'chrome', chrome, [0, 0, Math.PI / 2], 28);
    k.cyl(0.026, 0.06, [X(0.05), 1.12, z], 'chrome', chrome, [0, 0, Math.PI / 2]);
    k.rbox([0.018, 0.022, 0.12], [X(0.082), 1.12, z + 0.03], 'chrome', chrome, 0.007);
    // soap shelf
    k.rbox([0.11, 0.012, 0.22], [X(0.058), 0.98, z + 0.28], 'chrome', chrome, 0.005);
    if (random() > 0.4) k.cyl(0.024, 0.13, [X(0.06), 1.05, z + 0.3], 'vinyl', random() > 0.5 ? [0.1, 0.35, 0.5] : [0.75, 0.7, 0.55]);
  }
  for (const z of [-9.9, -8.9, -7.9]) {
    const x = w.x(8.78, 9.65);
    b.box([x[0], 0.16, z - 0.025], [x[1], 1.86, z + 0.025], { mat: 'wall', color: C.tileWhite, accent: w.floor, bands: [1, 1.65, 1.8, 0], bevel: 0.012 });
    for (const lx of [8.84, 9.55]) k.cyl(0.018, 0.16, [s * lx, 0.08, z], 'steel', C.steel);
  }
  // slotted drain trench in front of the showers
  const tx = s * 8.55;
  k.box([0.17, 0.004, 3.8], [tx, 0.001, -9.0], 'dark', [0.008, 0.008, 0.008]);
  for (let z = -10.89; z < -7.1; z += 0.03) k.box([0.15, 0.008, 0.016], [tx, 0.003, z], 'steel', [0.45, 0.46, 0.46]);
  for (const dx of [-0.087, 0.087]) k.box([0.012, 0.009, 3.8], [tx + dx, 0.0035, -9.0], 'steel', [0.5, 0.5, 0.5]);
  const key = s > 0 ? 'showersRed' : 'showersBlue';
  k.add(signUv(new THREE.PlaneGeometry(0.62, 0.194), key), k.matrix([s * 9.643, 2.45, -9.0], [0, (-s * Math.PI) / 2, 0]), 'sign', [1, 1, 1]);
  // floor gullies elsewhere
  for (const [gx, gz] of [[6.4, -12.4], [6.35, -3.6], [6.35, 2.2], [8.5, 5.0]]) gully(k, s * gx, gz);
}

function gully(k, x, z) {
  k.box([0.17, 0.004, 0.17], [x, 0.001, z], 'dark', [0.008, 0.008, 0.008]);
  for (let i = 0; i < 6; i++) k.box([0.15, 0.007, 0.0105], [x, 0.0025, z - 0.063 + i * 0.025], 'paint', [0.3, 0.31, 0.31]);
  for (const d of [-0.083, 0.083]) {
    k.box([0.012, 0.008, 0.178], [x + d, 0.003, z], 'steel', [0.5, 0.5, 0.5]);
    k.box([0.178, 0.008, 0.012], [x, 0.003, z + d], 'steel', [0.5, 0.5, 0.5]);
  }
}

function washroom(b, k, w) {
  const s = w.s;
  const wallX = s * 9.65;
  const out = -s;
  const X = (d) => wallX + out * d;
  // stone vanity on brackets with three basins
  const cx = w.x(9.12, 9.65);
  b.box([cx[0], 0.8, 0.75], [cx[1], 0.875, 3.35], { mat: 'coping', color: [0.48, 0.45, 0.4], bevel: 0.012, surface: 'stone' });
  const profile = [[0.0, -0.085], [0.085, -0.08], [0.14, -0.05], [0.168, 0.0], [0.18, 0.012], [0.195, 0.012], [0.19, 0.0], [0.15, -0.062], [0.09, -0.094], [0, -0.1]];
  const bowl = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 36);
  for (const z of [1.18, 2.05, 2.92]) {
    k.add(bowl, k.matrix([X(0.29), 0.968, z]), 'vinyl', [0.82, 0.83, 0.8]);
    k.cyl(0.02, 0.003, [X(0.29), 0.872, z], 'chrome', [0.8, 0.8, 0.8]);
    k.tube([[X(0.07), 0.875, z], [X(0.07), 1.06, z], [X(0.1), 1.11, z], [X(0.19), 1.095, z]], 0.014, 'chrome', [0.82, 0.83, 0.84], 30, 12);
    k.rbox([0.018, 0.016, 0.075], [X(0.07), 1.135, z], 'chrome', [0.82, 0.83, 0.84], 0.006);
    k.tube([[X(0.29), 0.87, z], [X(0.29), 0.62, z], [X(0.2), 0.56, z], [X(0.0), 0.56, z]], 0.022, 'chrome', [0.7, 0.71, 0.72], 24, 10);
  }
  // fogged mirror in a thin stainless frame
  const mw = 2.35;
  const mh = 0.98;
  k.add(new THREE.PlaneGeometry(mw, mh), k.matrix([X(0.012), 1.66, 2.05], [0, (-s * Math.PI) / 2, 0]), 'mirror', [0.85, 0.87, 0.87]);
  for (const dy of [-mh / 2 - 0.012, mh / 2 + 0.012]) k.rbox([0.024, 0.026, mw + 0.05], [X(0.012), 1.66 + dy, 2.05], 'chrome', [0.7, 0.72, 0.73], 0.006);
  for (const dz of [-mw / 2 - 0.012, mw / 2 + 0.012]) k.rbox([0.024, mh, 0.026], [X(0.012), 1.66, 2.05 + dz], 'chrome', [0.7, 0.72, 0.73], 0.006);
  // soap dispensers, towel dryer, bin
  for (const z of [1.62, 2.49]) k.rbox([0.07, 0.13, 0.085], [X(0.04), 1.04, z], 'steel', C.steel, 0.016);
  k.rbox([0.14, 0.34, 0.27], [s * 8.2, 1.25, 0.62], 'paint', [0.7, 0.7, 0.68], 0.05, [0, Math.PI / 2, 0]);
  k.cyl(0.16, 0.5, [s * 9.38, 0.25, 0.62], 'steel', [0.45, 0.46, 0.47], undefined, 28, 0.14);
}

function lampFixtures(k, lamps) {
  for (const l of lamps) {
    if (!l.visible) continue;
    const [x, y, z] = l.pos;
    const [dx, dy, dz] = l.dir;
    const flat = Math.hypot(dx, dz) || 1;
    const nx = dx / flat;
    const nz = dz / flat;
    const yaw = Math.atan2(nx, nz);
    if (l.type === 'panel') {
      const [wx, wz] = l.size;
      // recessed into the slat ceiling: a deep trim ring around the diffuser
      for (const side of [-1, 1]) {
        k.box([0.035, 0.065, wz + 0.1], [x + side * (wx / 2 + 0.032), CEIL_Y - 0.033, z], 'paint', [0.72, 0.73, 0.72]);
        k.box([wx + 0.03, 0.065, 0.035], [x, CEIL_Y - 0.033, z + side * (wz / 2 + 0.032)], 'paint', [0.72, 0.73, 0.72]);
      }
      k.lens(new RoundedBoxGeometry(wx, 0.016, wz, 2, 0.006), k.matrix([x, CEIL_Y - 0.05, z]), l.color, 1.25);
      // egg-crate bars across the diffuser
      const long = wz > wx;
      for (let i = 1; i < 5; i++) {
        const t = -0.5 + i / 5;
        k.box(long ? [wx, 0.01, 0.009] : [0.009, 0.01, wz], long ? [x, CEIL_Y - 0.062, z + t * wz] : [x + t * wx, CEIL_Y - 0.062, z], 'paint', [0.62, 0.63, 0.62]);
      }
      k.box(long ? [0.009, 0.01, wz] : [wx, 0.01, 0.009], [x, CEIL_Y - 0.062, z], 'paint', [0.62, 0.63, 0.62]);
    } else if (l.id === 'bulkhead') {
      const back = [x + nx * 0.025, y, z + nz * 0.025];
      k.rbox([0.27, 0.17, 0.05], back, 'paint', [0.05, 0.055, 0.06], 0.045, [0, yaw, 0]);
      k.lens(new THREE.SphereGeometry(0.5, 24, 14), k.matrix([x + nx * 0.062, y, z + nz * 0.062], [0, yaw, 0], [0.21, 0.12, 0.07]), l.color);
      for (const du of [-0.055, 0.055]) {
        k.add(new THREE.TorusGeometry(0.068, 0.0045, 6, 20, Math.PI), k.matrix([x + nx * 0.06 + nz * du, y, z + nz * 0.06 - nx * du], [0, yaw - Math.PI / 2, -Math.PI / 2], [1, 0.75, 1]), 'paint', [0.05, 0.055, 0.06]);
      }
    } else if (l.id === 'signlamp') {
      k.add(new THREE.CylinderGeometry(0.075, 0.075, 1.3, 24, 1, false, 0, Math.PI * 1.25), k.matrix([0, 2.84, -10.7], [0.5, 0, Math.PI / 2]), 'paint', [0.045, 0.06, 0.055]);
      for (const ax of [-0.45, 0.45]) k.tube([[ax, 2.76, -11.0], [ax, 2.86, -10.88], [ax, 2.87, -10.76]], 0.012, 'paint', [0.045, 0.06, 0.055], 16, 8);
      k.lens(new THREE.CylinderGeometry(0.024, 0.024, 1.22, 16), k.matrix([0, 2.805, -10.695], [0, 0, Math.PI / 2]), l.color);
    } else if (l.id === 'flood') {
      const s = Math.sign(x);
      k.rod([s * 4.92, 3.78, z], [x, y + 0.04, z], 0.022, 'paint', [0.08, 0.085, 0.09]);
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), V(...l.dir));
      const place = (offset, geo, mat, color) => {
        const p = V(...l.pos).addScaledVector(V(...l.dir), offset);
        k.add(geo, new THREE.Matrix4().compose(p, q, V(1, 1, 1)), mat, color);
      };
      place(0.0, new RoundedBoxGeometry(0.34, 0.13, 0.26, 3, 0.035), 'paint', [0.08, 0.085, 0.09]);
      k.lens(new THREE.BoxGeometry(0.27, 0.012, 0.19), new THREE.Matrix4().compose(V(...l.pos).addScaledVector(V(...l.dir), 0.07), q, V(1, 1, 1)), l.color);
    } else if (l.id === 'post') {
      k.cyl(0.065, 0.06, [x, y - 0.12, z], 'paint', [0.1, 0.1, 0.11]);
      k.lens(new THREE.SphereGeometry(0.075, 20, 14), k.matrix([x, y - 0.035, z], [0, 0, 0], [1, 1.2, 1]), l.color);
      k.torus(0.078, 0.005, [x, y - 0.03, z], 'paint', [0.08, 0.08, 0.09], [Math.PI / 2, 0, 0], 24);
    } else if (l.id === 'beacon') {
      k.cyl(0.075, 0.035, [x, y, z], 'paint', [0.08, 0.08, 0.09], l.type === 'omni' ? undefined : [Math.PI / 2, 0, 0]);
      k.lens(new THREE.SphereGeometry(0.052, 16, 10), k.matrix([x + dx * 0.03, y + (l.type === 'omni' ? 0.05 : 0), z + dz * 0.03]), l.color);
    } else if (l.id === 'step') {
      k.rbox([0.27, 0.095, 0.025], [x - nx * 0.018, y, z - nz * 0.018], 'steel', [0.4, 0.4, 0.4], 0.012, [0, yaw, 0]);
      k.lens(new THREE.BoxGeometry(0.21, 0.044, 0.008), k.matrix([x - nx * 0.003, y, z - nz * 0.003], [0, yaw, 0]), l.color);
      k.rbox([0.25, 0.016, 0.03], [x, y + 0.032, z], 'steel', [0.4, 0.4, 0.4], 0.005, [0.4 * nz, yaw, 0]);
    } else if (l.underwater) {
      const q = new THREE.Quaternion().setFromUnitVectors(UP, V(...l.dir));
      const at = (o) => V(...l.pos).addScaledVector(V(...l.dir), o);
      k.add(new THREE.CylinderGeometry(0.135, 0.145, 0.018, 36), new THREE.Matrix4().compose(at(-0.018), q, V(1, 1, 1)), 'chrome', [0.75, 0.77, 0.78]);
      k.add(new THREE.CylinderGeometry(0.098, 0.108, 0.022, 36), new THREE.Matrix4().compose(at(-0.006), q, V(1, 1, 1)), 'vinyl', [0.15, 0.27, 0.31]);
      k.add(new THREE.RingGeometry(0.104, 0.128, 40), new THREE.Matrix4().compose(at(0.0052), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(...l.dir)), V(1, 1, 1)), 'vinyl', [0.5, 0.6, 0.63]);
      for (let i = 0; i < 4; i++) {
        const a = (i + 0.5) * (Math.PI / 2);
        const side = V(-l.dir[2], 0, l.dir[0]);
        const p = at(0.0035).addScaledVector(side, Math.cos(a) * 0.114).add(V(0, Math.sin(a) * 0.114, 0));
        k.add(new THREE.SphereGeometry(0.0065, 8, 6), k.matrix(p.toArray()), 'steel', [0.4, 0.42, 0.43]);
      }
    }
  }
}

function lifebuoy(k, pos, yaw) {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
  for (let i = 0; i < 8; i++) {
    const geo = new THREE.TorusGeometry(0.27, 0.062, 18, 16, Math.PI / 4);
    const m = new THREE.Matrix4().compose(V(...pos), turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), (i * Math.PI) / 4)), V(1, 1, 0.76));
    k.add(geo, m, 'buoy', i % 2 ? [0.76, 0.73, 0.65] : [0.74, 0.085, 0.014]);
  }
  const m = new THREE.Matrix4().compose(V(...pos), turn, V(1, 1, 1));
  const p = (x, y, z) => V(x, y, z).applyMatrix4(m).toArray();
  // grab line: lashed at four points, hanging in loose loops between them
  const line = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2 + Math.PI / 8;
    const slack = Math.pow(Math.abs(Math.sin((i / 96) * Math.PI * 4)), 0.8);
    const r = 0.33 + slack * 0.026;
    line.push(p(Math.cos(a) * r, Math.sin(a) * r - slack * 0.012, 0.006 + Math.sin(i * 1.7) * 0.002));
  }
  k.tube(line, 0.0115, 'rope', [0.7, 0.66, 0.56], 260, 10);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 8;
    const lash = new THREE.TorusGeometry(0.066, 0.0075, 10, 28);
    const at = V(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0);
    for (const off of [-0.011, 0.004, 0.019]) {
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(-Math.sin(a), Math.cos(a), 0));
      const local = new THREE.Matrix4().compose(at.clone().addScaledVector(V(-Math.sin(a), Math.cos(a), 0), off), q, V(0.78, 1.02, 1));
      k.add(lash.clone(), m.clone().multiply(local), 'rope', [0.6, 0.55, 0.45]);
    }
    k.add(new THREE.SphereGeometry(0.014, 10, 8), m.clone().multiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.335, Math.sin(a) * 0.335, 0.012)), 'rope', [0.66, 0.62, 0.52]);
  }
}

function courtyardDetails(b, k) {
  // lifebuoys on pegs, pool clock, skimmer pole, depth plates, deck gullies
  lifebuoy(k, [-4.9, 1.5, 1.05], Math.PI / 2);
  lifebuoy(k, [4.9, 1.5, -6.05], -Math.PI / 2);
  for (const [x, z] of [[-4.93, 1.05], [4.93, -6.05]]) {
    // wall bracket with two pegs the ring rests on
    const s = Math.sign(x);
    k.rbox([0.016, 0.07, 0.2], [s * 4.99, 1.815, z], 'steel', [0.3, 0.31, 0.32], 0.006);
    for (const dz of [-0.09, 0.09]) k.tube([[s * 4.99, 1.8, z + dz], [s * 4.9, 1.79, z + dz], [s * 4.855, 1.82, z + dz]], 0.011, 'chrome', [0.74, 0.75, 0.76], 18, 10);
  }
  // clock above the middle of the blue facade
  k.cyl(0.33, 0.07, [-4.965, 2.07, -3.55], 'steel', [0.5, 0.51, 0.52], [0, 0, Math.PI / 2], 48);
  k.add(signUv(new THREE.CircleGeometry(0.295, 48), 'clock'), k.matrix([-4.925, 2.07, -3.55], [0, Math.PI / 2, 0]), 'sign', [1, 1, 1]);
  const plate = (key, w, h, x, z, rot) => k.add(signUv(new THREE.PlaneGeometry(w, h), key), k.matrix([x, 0.0185, z], [-Math.PI / 2, 0, rot]), 'sign', [1, 1, 1]);
  plate('deep', 0.28, 0.14, -1.915, -3.55, Math.PI / 2);
  plate('deep', 0.28, 0.14, 3.215, 0.9, -Math.PI / 2);
  plate('shallow', 0.28, 0.14, 2.0, 10.19, 0);
  plate('noDiving', 0.56, 0.15, 2.4, 3.56, 0);
  for (const [x, z] of [[-3.6, 1.7], [3.95, -2.3], [-2.9, -5.9], [1.6, 5.3], [-0.1, 11.9], [-3.9, 10.8], [4.2, 12.6]]) gully(k, x, z);
  // a coiled hose by the stairs
  for (let i = 0; i < 4; i++) k.torus(0.2 - i * 0.008, 0.017, [-4.55, 0.02 + i * 0.03, 5.85], 'vinyl', [0.04, 0.22, 0.09], [Math.PI / 2, 0.03 * i, 0], 36);
  // flip-flops left by the ladder
  sandal(k, -4.28, 3.86, 0.42, 1);
  sandal(k, -4.12, 4.0, 0.16, -1);
  // roof access placards at the stair feet,
  // sized to the end face of the terrace wall, just proud of it
  for (const s of [-1, 1]) k.add(signUv(new THREE.PlaneGeometry(0.33, 0.104), 'roofBlue'), k.matrix([s * 5.175, 0.78, 9.546], [0, Math.PI, 0]), 'sign', [1, 1, 1]);
}

/** One flip-flop: a foot-shaped foam sole with a Y strap. */
function sandal(k, x, z, yaw, side) {
  const outline = new THREE.Shape();
  outline.moveTo(-0.125, 0);
  outline.bezierCurveTo(-0.128, -0.036, -0.09, -0.043, -0.04, -0.036);
  outline.bezierCurveTo(0.0, -0.031, 0.04, -0.05, 0.085, -0.048);
  outline.bezierCurveTo(0.128, -0.045, 0.138, -0.012, 0.128, side * 0.012);
  outline.bezierCurveTo(0.112, 0.048, 0.055, 0.052, 0.01, 0.043);
  outline.bezierCurveTo(-0.045, 0.034, -0.12, 0.044, -0.125, 0);
  const sole = new THREE.ExtrudeGeometry(outline, { depth: 0.014, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 18 });
  sole.rotateX(-Math.PI / 2);
  const m = k.matrix([x, 0.006, z], [0, yaw, 0]);
  k.add(sole, m, 'vinyl', [0.015, 0.16, 0.3]);
  const p = (u, h, v) => new THREE.Vector3(u, h, v).applyMatrix4(m).toArray();
  for (const edge of [-1, 1]) {
    k.tube([p(0.068, 0.018, -side * 0.006), p(0.045, 0.043, edge * 0.017), p(-0.005, 0.02, edge * 0.038)], 0.0042, 'dark', [0.02, 0.022, 0.03], 18, 8);
  }
  k.cyl(0.0042, 0.012, p(0.068, 0.024, -side * 0.006), 'dark', [0.02, 0.022, 0.03]);
}

function stairRails(k) {
  const chrome = [0.7, 0.71, 0.72];
  for (const s of [-1, 1]) {
    const z = 9.1;
    const p = (x, y) => [s * x, y, z];
    k.tube([p(5.35, 0.9), p(5.6, 1.1), p(7.55, 2.77), p(9.55, 4.4), p(9.75, 4.45), p(10.75, 4.45)], 0.022, 'steel', chrome, 80, 10);
    for (const x of [5.62, 6.65, 7.65, 8.65, 9.6, 10.75]) {
      const base = Math.min(ROOF_Y, Math.max(0, Math.ceil((x - 5.55) / (4 / 17)) * (ROOF_Y / 17)));
      const top = x >= 9.55 ? 4.45 : 1.1 + (x - 5.6) * ((4.4 - 1.1) / (9.55 - 5.6));
      k.rod(p(x, base), p(x, top), 0.017, 'steel', chrome);
    }
  }
}

function acUnit(b, k, x, z, rot = 0, bulk = 1) {
  const y = ROOF_Y;
  const body = [0.6, 0.605, 0.575];
  const seam = [0.12, 0.125, 0.125];
  const steel = [0.42, 0.43, 0.44];
  const alongX = rot === 0;
  const L = 1.15;
  const D = 0.62;
  const H = 0.72 * bulk;
  // local frame: u along the long side, v across, h up from the casing base
  const p = (u, h, v) => (alongX ? [x + u, y + 0.1 + h, z + v] : [x + v, y + 0.1 + h, z + u]);
  const dim = (u, h, v) => (alongX ? [u, h, v] : [v, h, u]);
  // concrete sleepers and rubber feet
  for (const du of [-0.4, 0.4]) {
    k.rbox(dim(0.15, 0.075, 0.84), p(du, -0.062, 0), 'concrete', C.concrete, 0.012);
    for (const dv of [-0.26, 0.26]) k.box(dim(0.09, 0.028, 0.09), p(du, -0.012, dv), 'dark', [0.025, 0.025, 0.027]);
  }
  k.rbox(dim(L, H, D), p(0, H / 2, 0), 'paint', body, 0.028);
  // panel joints, lid flange and screws
  k.box(dim(L + 0.012, 0.022, D + 0.012), p(0, H - 0.03, 0), 'paint', body.map((c) => c * 0.92));
  for (const du of [-0.2, 0.22]) for (const f of [-1, 1]) k.box(dim(0.006, H - 0.09, 0.004), p(du, H / 2 - 0.02, f * (D / 2 + 0.001)), 'paint', seam);
  for (const du of [-0.55, -0.23, -0.17, 0.19, 0.25, 0.55]) for (const dh of [0.055, H - 0.085]) for (const f of [-1, 1]) k.cyl(0.0075, 0.006, p(du, dh, f * (D / 2 + 0.003)), 'chrome', [0.55, 0.56, 0.57], alongX ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], 8);
  // louvred intake: dark coil behind angled blades, on both long sides
  for (const f of [-1, 1]) {
    k.box(dim(0.66, H - 0.17, 0.006), p(-0.2 + (f > 0 ? 0 : 0.4), H / 2 - 0.03, f * (D / 2 + 0.001)), 'dark', [0.03, 0.032, 0.035]);
    for (let i = 0; i < 11; i++) {
      const blade = new RoundedBoxGeometry(...dim(0.66, 0.026, 0.012), 1, 0.004);
      blade.rotateX(alongX ? f * 0.55 : 0);
      blade.rotateZ(alongX ? 0 : -f * 0.55);
      k.add(blade, k.matrix(p(-0.2 + (f > 0 ? 0 : 0.4), 0.08 + i * 0.05, f * (D / 2 + 0.008))), 'paint', body.map((c) => c * 1.04));
    }
  }
  // fan: recessed throat, five pitched blades, wire guard
  const fu = -0.12;
  const top = H;
  k.cyl(0.255, 0.05, p(fu, top + 0.012, 0), 'paint', body, undefined, 40, 0.272);
  k.cyl(0.228, 0.012, p(fu, top + 0.034, 0), 'dark', [0.012, 0.013, 0.015], undefined, 40);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + x;
    const blade = new THREE.BoxGeometry(0.17, 0.004, 0.085);
    blade.rotateX(0.42);
    blade.translate(0.118, 0, 0);
    blade.rotateY(a);
    k.add(blade, k.matrix(p(fu, top + 0.047, 0)), 'steel', [0.16, 0.17, 0.18]);
  }
  k.cyl(0.05, 0.034, p(fu, top + 0.055, 0), 'paint', [0.08, 0.085, 0.09], undefined, 20);
  for (const r of [0.055, 0.095, 0.135, 0.175, 0.215, 0.25]) k.torus(r, 0.0042, p(fu, top + 0.082 - r * r * 0.32, 0), 'steel', steel, [Math.PI / 2, 0, 0], 40);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.rod(p(fu, top + 0.086, 0), p(fu + Math.cos(a) * 0.252, top + 0.05, Math.sin(a) * 0.252), 0.0042, 'steel', steel, 6);
  }
  // service box, nameplate and insulated refrigerant lines to the deck
  k.rbox(dim(0.22, 0.2, 0.09), p(0.42, 0.38, D / 2 + 0.035), 'paint', [0.36, 0.38, 0.39], 0.014);
  k.box(dim(0.13, 0.05, 0.004), p(0.4, 0.62, D / 2 + 0.003), 'chrome', [0.5, 0.52, 0.55]);
  k.tube([p(0.47, 0.28, D / 2 + 0.05), p(0.5, 0.08, D / 2 + 0.08), p(0.55, -0.06, D / 2 + 0.1), p(0.8, -0.07, D / 2 + 0.12)], 0.024, 'dark', [0.022, 0.022, 0.024], 28, 10);
  k.tube([p(0.38, 0.28, D / 2 + 0.05), p(0.38, 0.05, D / 2 + 0.12), p(0.5, -0.07, D / 2 + 0.17), p(0.8, -0.075, D / 2 + 0.19)], 0.011, 'chrome', [0.72, 0.42, 0.24], 28, 10);
  const half = alongX ? [L / 2, D / 2] : [D / 2, L / 2];
  const min = [x - half[0], y, z - half[1]];
  const max = [x + half[0], y + 0.1 + top + 0.09, z + half[1]];
  b.collider(min, max, 'metal');
  b.occluder([min[0], y + 0.1, min[2]], [max[0], y + 0.1 + top, max[2]], body);
}

/** A wind-driven turbine ventilator: a globe of curved blades on a collar. */
function turbine(b, k, x, z, r) {
  const galv = [0.58, 0.6, 0.61];
  const y = ROOF_Y;
  k.cyl(r * 1.35, 0.035, [x, y + 0.018, z], 'dark', [0.05, 0.05, 0.05]);
  k.cyl(r * 0.72, 0.16, [x, y + 0.1, z], 'steel', galv, undefined, 28);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const vane = [];
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      const bulge = Math.sin(0.35 + t * 2.4) * r;
      const twist = a + t * 0.8;
      vane.push([x + Math.cos(twist) * bulge, y + 0.18 + t * r * 1.45, z + Math.sin(twist) * bulge]);
    }
    k.tube(vane, 0.0085, 'steel', galv, 18, 5);
  }
  k.cyl(r * 0.5, 0.03, [x, y + 0.19 + r * 1.45, z], 'steel', galv, undefined, 24, r * 0.75);
  k.torus(r * 0.78, 0.012, [x, y + 0.185, z], 'steel', galv, [Math.PI / 2, 0, 0], 32);
  b.collider([x - r, y, z - r], [x + r, y + 0.22 + r * 1.5, z + r], 'metal');
}

function roofEquipment(b, k) {
  acUnit(b, k, 6.9, -3.2, 0);
  acUnit(b, k, 8.35, -3.35, 0, 1.28);
  acUnit(b, k, 7.1, 5.0, 1, 0.82);
  acUnit(b, k, -7.2, -4.6, 1, 1.15);
  acUnit(b, k, -8.6, 4.2, 0, 0.78);
  acUnit(b, k, -7.15, 4.35, 0);
  acUnit(b, k, 3.3, -12.4, 0, 0.9);
  const galv = [0.5, 0.52, 0.52];
  const vent = (x, z, r, h) => {
    k.cyl(r, h, [x, ROOF_Y + h / 2, z], 'steel', galv, undefined, 24);
    k.cyl(r * 1.75, 0.07, [x, ROOF_Y + h + 0.045, z], 'steel', galv, undefined, 28, r * 1.9);
    k.cyl(r * 0.4, 0.09, [x, ROOF_Y + h + 0.1, z], 'steel', galv, undefined, 20, r * 1.7);
    k.cyl(r * 1.5, 0.03, [x, ROOF_Y + 0.015, z], 'dark', [0.05, 0.05, 0.05]);
    b.collider([x - r, ROOF_Y, z - r], [x + r, ROOF_Y + h + 0.15, z + r], 'metal');
  };
  for (const [x, z, r, h] of [[6.1, -11.6, 0.14, 0.42], [8.7, 6.4, 0.11, 0.3], [-6.3, -11.2, 0.13, 0.5], [-6.4, 6.3, 0.09, 0.28], [-1.4, -12.8, 0.12, 0.4], [6.2, 1.3, 0.09, 0.26]]) vent(x, z, r, h);
  for (const [x, z, r] of [[-8.85, -0.2, 0.2], [8.9, -0.35, 0.17], [-6.2, 1.9, 0.15]]) turbine(b, k, x, z, r);
  // rectangular duct runs with flanges
  const duct = (min, max) => {
    b.box(min, max, { mat: 'steel', color: galv, bevel: 0.02, lm: false, surface: 'metal' });
    const alongZ = max[2] - min[2] > max[0] - min[0];
    for (let t = 0.1; t < 0.95; t += 0.28) {
      const c = alongZ ? min[2] + (max[2] - min[2]) * t : min[0] + (max[0] - min[0]) * t;
      if (alongZ) k.box([max[0] - min[0] + 0.05, max[1] - min[1] + 0.05, 0.035], [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, c], 'steel', [0.4, 0.42, 0.42]);
      else k.box([0.035, max[1] - min[1] + 0.05, max[2] - min[2] + 0.05], [c, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], 'steel', [0.4, 0.42, 0.42]);
    }
  };
  duct([8.75, ROOF_Y + 0.12, -6.6], [9.25, ROOF_Y + 0.46, -3.7]);
  duct([-9.25, ROOF_Y + 0.12, -4.3], [-8.75, ROOF_Y + 0.46, -1.6]);
  duct([4.0, ROOF_Y + 0.12, -12.6], [6.2, ROOF_Y + 0.42, -12.2]);
  // conduit and condensate pipes
  k.tube([[7.2, ROOF_Y + 0.06, -2.85], [7.3, ROOF_Y + 0.05, 0.1], [9.5, ROOF_Y + 0.05, 0.7], [9.55, ROOF_Y + 0.05, 7.0]], 0.028, 'paint', [0.05, 0.05, 0.055], 80, 8);
  k.tube([[-7.9, ROOF_Y + 0.04, 3.9], [-9.45, ROOF_Y + 0.04, 3.0], [-9.5, ROOF_Y + 0.04, -9.0]], 0.022, 'paint', [0.55, 0.55, 0.52], 60, 8);
  // access hatch on the north band
  b.box([-3.6, ROOF_Y, -12.9], [-2.5, ROOF_Y + 0.28, -11.9], { mat: 'paint', color: [0.4, 0.42, 0.43], bevel: 0.03, surface: 'metal' });
  k.rbox([0.9, 0.04, 0.8], [-3.05, ROOF_Y + 0.3, -12.4], 'steel', galv, 0.015);
  k.tube([[-3.25, ROOF_Y + 0.31, -12.05], [-3.25, ROOF_Y + 0.37, -12.05], [-2.85, ROOF_Y + 0.37, -12.05], [-2.85, ROOF_Y + 0.31, -12.05]], 0.012, 'chrome', [0.7, 0.7, 0.7], 20, 8);
  // downpipes on the walkway side
  for (const s of [-1, 1]) {
    for (const z of [-11.5, -2.0, 4.4]) k.tube([[s * 9.95, ROOF_Y - 0.1, z], [s * 10.08, ROOF_Y - 0.35, z], [s * 10.08, 0.3, z], [s * 10.16, 0.08, z]], 0.045, 'paint', [0.33, 0.34, 0.34], 40, 10);
  }
}

function glazing(b, k) {
  const alu = [0.55, 0.57, 0.58];
  // skylights: aluminium frame with three glazed bays
  for (const sk of SKYLIGHTS) {
    const [x0, x1] = sk.x;
    const [z0, z1] = sk.z;
    const y = ROOF_Y + 0.235;
    for (const z of [z0, z0 + (z1 - z0) / 3, z0 + ((z1 - z0) * 2) / 3, z1]) k.rbox([x1 - x0 + 0.08, 0.045, 0.05], [(x0 + x1) / 2, y + 0.012, z], 'steel', alu, 0.01);
    for (const x of [x0, x1]) k.rbox([0.055, 0.05, z1 - z0 + 0.08], [x, y + 0.012, (z0 + z1) / 2], 'steel', alu, 0.01);
    k.add(new THREE.PlaneGeometry(x1 - x0, z1 - z0), k.matrix([(x0 + x1) / 2, y + 0.008, (z0 + z1) / 2], [-Math.PI / 2, 0, 0]), 'glass', [1, 1, 1], { useUv: false });
    // frosted glazing glowing with daylight when seen from inside the hall
    const frost = new THREE.PlaneGeometry(x1 - x0 - 0.02, z1 - z0 - 0.02);
    frost.rotateX(Math.PI / 2);
    k.lens(frost, k.matrix([(x0 + x1) / 2, ROOF_Y + 0.17, (z0 + z1) / 2]), [0.86, 0.93, 1.0], 1.7);
    // the white reveal of the shaft, flooded with daylight: brightest at the top
    const rise = ROOF_Y + 0.16 - CEIL_Y;
    for (const [band, glow] of [[0, 0.55], [1, 0.82], [2, 1.12]]) {
      const h = rise / 3;
      const y = CEIL_Y + h * (band + 0.5);
      for (const [px, pz, w, yaw] of [[(x0 + x1) / 2, z0 + 0.017, x1 - x0 - 0.03, 0], [(x0 + x1) / 2, z1 - 0.017, x1 - x0 - 0.03, Math.PI],
        [x0 + 0.017, (z0 + z1) / 2, z1 - z0 - 0.03, Math.PI / 2], [x1 - 0.017, (z0 + z1) / 2, z1 - z0 - 0.03, -Math.PI / 2]]) {
        k.lens(new THREE.PlaneGeometry(w, h), k.matrix([px, y, pz], [0, yaw, 0]), [0.94, 0.95, 0.96], glow);
      }
    }
    for (let i = 1; i < 3; i++) k.box([x1 - x0, 0.02, 0.022], [(x0 + x1) / 2, ROOF_Y + 0.158, z0 + ((z1 - z0) * i) / 3], 'paint', [0.66, 0.68, 0.68]);
    // aluminium liner down the shaft, trim at ceiling level and flashing over the curb
    for (const [ex, ez, w, d] of [[(x0 + x1) / 2, z0 + 0.008, x1 - x0, 0.014], [(x0 + x1) / 2, z1 - 0.008, x1 - x0, 0.014], [x0 + 0.008, (z0 + z1) / 2, 0.014, z1 - z0], [x1 - 0.008, (z0 + z1) / 2, 0.014, z1 - z0]]) {
      k.box([w, 0.03, d], [ex, ROOF_Y + 0.02, ez], 'steel', alu);
      k.box([w + (d > w ? 0.008 : 0), 0.012, d + (w > d ? 0.008 : 0)], [ex, CEIL_Y - 0.004, ez], 'paint', [0.8, 0.81, 0.8]);
    }
    for (const [ex, ez, w, d] of [[(x0 + x1) / 2, z0 - 0.125, x1 - x0 + 0.27, 0.012], [(x0 + x1) / 2, z1 + 0.125, x1 - x0 + 0.27, 0.012], [x0 - 0.125, (z0 + z1) / 2, 0.012, z1 - z0 + 0.27], [x1 + 0.125, (z0 + z1) / 2, 0.012, z1 - z0 + 0.27]]) {
      k.box([w, 0.06, d], [ex, ROOF_Y + 0.19, ez], 'steel', [0.42, 0.44, 0.45]);
    }
  }
  const pane = (w, h, pos, yaw) => {
    k.add(new THREE.PlaneGeometry(w, h), k.matrix(pos, [0, yaw, 0]), 'glass', [1, 1, 1], { useUv: false });
    // polished top edge and clamp rail
    k.add(new THREE.BoxGeometry(w, 0.014, 0.014), k.matrix([pos[0], pos[1] + h / 2, pos[2]], [0, yaw, 0]), 'glass', [1, 1, 1], { useUv: false, data: [1, 0] });
    k.add(new THREE.BoxGeometry(w, 0.07, 0.05), k.matrix([pos[0], pos[1] - h / 2 + 0.02, pos[2]], [0, yaw, 0]), 'steel', alu);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const za = -13.88 + (i * 27.76) / 7 + 0.14;
      const zb = -13.88 + ((i + 1) * 27.76) / 7 - 0.14;
      const mid = (za + zb) / 2;
      pane((zb - za) / 2 - 0.02, 3.36, [s * 10.93, 2.86, mid - (zb - za) / 4], Math.PI / 2);
      pane((zb - za) / 2 - 0.02, 3.36, [s * 10.93, 2.86, mid + (zb - za) / 4], Math.PI / 2);
      k.rod([s * 10.93, 1.18, mid], [s * 10.93, 4.56, mid], 0.022, 'steel', alu, 10);
      k.rod([s * 10.93, 4.58, za - 0.05], [s * 10.93, 4.58, zb + 0.05], 0.028, 'steel', alu, 10);
    }
  }
  const spans = [-10.82, -7.3, -3.65, 0, 3.65, 7.3, 10.82];
  for (let i = 0; i < spans.length - 1; i++) {
    const w = spans[i + 1] - spans[i] - 0.24;
    const cx = (spans[i] + spans[i + 1]) / 2;
    pane(w, 1.22, [cx, 1.8, 13.88], 0);
    k.rod([spans[i] + 0.08, 2.425, 13.88], [spans[i + 1] - 0.08, 2.425, 13.88], 0.013, 'steel', [0.5, 0.52, 0.53]);
    pane(w, 1.16, [cx, ROOF_Y + 0.66, -13.89], 0);
    k.rod([spans[i] + 0.1, ROOF_Y + 1.28, -13.89], [spans[i + 1] - 0.1, ROOF_Y + 1.28, -13.89], 0.024, 'steel', alu);
  }
}
