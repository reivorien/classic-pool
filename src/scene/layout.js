// The Classic Pool arena: all architecture as boxes. Proportions measured from
// the reference screenshots (see docs/art-direction.md).
import {
  CEIL_Y, ROOF_Y, POOL, WADE, COPING, GRATE, FACADE_IN, FACADE_OUT, OUTER_IN, OUTER_OUT, PERIM,
  FAR_WALL_Z, HALL_SOUTH_Z, OPENINGS, OPENING_H, COLORS as C,
} from '../config.js';

const T_DECK = [0.3, 0.3];
const T_HALL = [0.15, 0.15];
const T_WALL = [0.15, 0.15];
const T_POOL = [0.1, 0.1];

export const SIDES = [1, -1];
export const wing = (s) => ({
  s,
  // x range for |x| in [lo, hi] on this side
  x: (lo, hi) => (s > 0 ? [lo, hi] : [-hi, -lo]),
  // face keys pointing toward the courtyard / away from it
  inFace: s > 0 ? 'nx' : 'px',
  outFace: s > 0 ? 'px' : 'nx',
  accent: s > 0 ? C.red : C.blue,
  floor: s > 0 ? C.hallRed : C.hallBlue,
  pass: s > 0 ? C.passRed : C.passBlue,
});

// [z0, z1, |x0|, |x1|]; the narrow middle one drops a beam across the cross passage
export const SKYLIGHTS = SIDES.flatMap((s) =>
  [[-9.35, -7.85, 7.95, 9.15], [1.3, 2.8, 7.95, 9.15], [-0.78, 0.28, 5.72, 6.78]].map(([z0, z1, x0, x1]) => ({ s, x: wing(s).x(x0, x1), z: [z0, z1] }))
);

export const PARTITIONS = [-6.3, -2.45, 0.45, 3.65];

/** Split rect into cells around holes. Returns cells {x0,x1,z0,z1}. */
function cells(x0, x1, z0, z1, holes) {
  const xs = [x0, x1];
  const zs = [z0, z1];
  for (const h of holes) {
    for (const v of [h.x0, h.x1]) if (v > x0 && v < x1) xs.push(v);
    for (const v of [h.z0, h.z1]) if (v > z0 && v < z1) zs.push(v);
  }
  const ux = [...new Set(xs)].sort((a, b) => a - b);
  const uz = [...new Set(zs)].sort((a, b) => a - b);
  const inHole = (cx, cz) => holes.some((h) => cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1);
  const out = [];
  for (let j = 0; j < uz.length - 1; j++) {
    let run = null;
    for (let i = 0; i < ux.length - 1; i++) {
      const cx = (ux[i] + ux[i + 1]) / 2;
      const cz = (uz[j] + uz[j + 1]) / 2;
      if (inHole(cx, cz)) {
        if (run) out.push(run);
        run = null;
      } else if (run) {
        run.x1 = ux[i + 1];
      } else {
        run = { x0: ux[i], x1: ux[i + 1], z0: uz[j], z1: uz[j + 1] };
      }
    }
    if (run) out.push(run);
  }
  return out;
}

const grow = (r, g) => ({ x0: r.x0 - g, x1: r.x1 + g, z0: r.z0 - g, z1: r.z1 + g });

export function buildLayout(b) {
  floors(b);
  basin(b, POOL, true);
  basin(b, WADE, false);
  for (const s of SIDES) {
    facade(b, wing(s));
    hall(b, wing(s));
    roofDeck(b, wing(s));
    stairs(b, wing(s));
  }
  northEnd(b);
  courtyardWalls(b);
  perimeter(b);
  tower(b);
}

function floors(b) {
  const ring = COPING + GRATE;
  const holes = [grow(POOL, ring), grow(WADE, ring)];
  const floor = (x0, x1, z0, z1, color, tile, extra = {}) =>
    b.box([x0, -0.3, z0], [x1, 0, z1], { mat: 'floor', color, tile, skip: ['nx', 'px', 'ny', 'nz', 'pz'], ...extra });
  // courtyard and near terrace
  for (const c of cells(-FACADE_IN, FACADE_IN, FAR_WALL_Z - 0.35, HALL_SOUTH_Z, holes)) floor(c.x0, c.x1, c.z0, c.z1, C.deck, T_DECK);
  for (const c of cells(-11, 11, HALL_SOUTH_Z, 14, holes)) floor(c.x0, c.x1, c.z0, c.z1, C.deck, T_DECK);
  for (const s of SIDES) {
    const w = wing(s);
    const [hx0, hx1] = w.x(FACADE_IN, OUTER_OUT);
    floor(hx0, hx1, FAR_WALL_Z - 0.35, HALL_SOUTH_Z, w.floor, T_HALL);
    // back passage halves are coloured like their wing
    const [px0, px1] = w.x(0, FACADE_IN);
    floor(px0, px1, -14, FAR_WALL_Z - 0.35, w.pass, T_HALL);
    floor(hx0, hx1, -14, FAR_WALL_Z - 0.35, w.floor, T_HALL);
    // outer walkway
    const [ox0, ox1] = w.x(OUTER_OUT, 11);
    floor(ox0, ox1, -14, HALL_SOUTH_Z, C.deck, T_DECK);
  }
}

function basin(b, R, isMain) {
  const t = 0.25;
  const y0 = R.floor - 0.25;
  const wallTop = -0.1;
  const spec = { mat: 'pool', color: C.poolTile, accent: C.poolTrim, tile: T_POOL, density: 1.1 };
  const only = (...f) => ['px', 'nx', 'py', 'ny', 'pz', 'nz'].filter((k) => !f.includes(k));
  b.box([R.x0 - t, y0, R.z0 - t], [R.x0, wallTop, R.z1 + t], { ...spec, skip: only('px') });
  b.box([R.x1, y0, R.z0 - t], [R.x1 + t, wallTop, R.z1 + t], { ...spec, skip: only('nx') });
  b.box([R.x0, y0, R.z0 - t], [R.x1, wallTop, R.z0], { ...spec, skip: only('pz') });
  b.box([R.x0, y0, R.z1], [R.x1, wallTop, R.z1 + t], { ...spec, skip: only('nz') });
  b.box([R.x0, y0, R.z0], [R.x1, R.floor, R.z1], { ...spec, skip: only('py') });

  if (isMain) {
    // underwater bench ledge along the deep (north) wall
    b.box([R.x0, R.floor, R.z0], [R.x1, R.floor + 0.62, R.z0 + 0.45], { ...spec, bevel: 0.025, skip: ['ny', 'nz', 'nx', 'px'], collide: true });
    // entry steps in the south-west corner
    for (let i = 0; i < 4; i++) {
      const top = R.floor + 0.34 * (i + 1);
      const depth = 1.32 - i * 0.3;
      b.box([R.x0, R.floor, R.z1 - depth], [R.x0 + 1.35, top, R.z1], { ...spec, bevel: 0.02, skip: ['ny', 'nx', 'pz'] });
    }
  } else {
    const w = 0.34;
    const top = R.floor + 0.3;
    const bench = { ...spec, bevel: 0.03 };
    b.box([R.x0, R.floor, R.z0], [R.x1, top, R.z0 + w], { ...bench, skip: ['ny', 'nz', 'nx', 'px'] });
    b.box([R.x0, R.floor, R.z1 - w], [R.x1, top, R.z1], { ...bench, skip: ['ny', 'pz', 'nx', 'px'] });
    b.box([R.x0, R.floor, R.z0 + w], [R.x0 + w, top, R.z1 - w], { ...bench, skip: ['ny', 'nx', 'nz', 'pz'] });
    b.box([R.x1 - w, R.floor, R.z0 + w], [R.x1, top, R.z1 - w], { ...bench, skip: ['ny', 'px', 'nz', 'pz'] });
  }

  // cast-stone coping with a rounded nose overhanging the water: continuous
  // beams (their joints are drawn by the material, so no gap can gape black)
  const nose = 0.035;
  const stone = (x0, x1, z0, z1, top) =>
    b.box([x0, -0.11, z0], [x1, top, z1], { mat: 'coping', color: C.coping, bevel: 0.026, density: 1.3, surface: 'stone' });
  stone(R.x0 - COPING, R.x1 + COPING, R.z0 - COPING, R.z0 + nose, 0.016);
  stone(R.x0 - COPING, R.x1 + COPING, R.z1 - nose, R.z1 + COPING, 0.016);
  // the side beams lap under the end beams at the corners
  stone(R.x0 - COPING + 0.0007, R.x0 + nose - 0.0007, R.z0 + nose - 0.04, R.z1 - nose + 0.04, 0.0156);
  stone(R.x1 - nose + 0.0007, R.x1 + COPING - 0.0007, R.z0 + nose - 0.04, R.z1 - nose + 0.04, 0.0156);
  // dark overflow channel below the grate slats
  const o = grow(R, COPING);
  const og = grow(R, COPING + GRATE);
  const channel = (x0, x1, z0, z1) =>
    b.box([x0, -0.3, z0], [x1, -0.085, z1], { mat: 'dark', color: [0.012, 0.013, 0.013], skip: ['ny', 'nx', 'px', 'nz', 'pz'], collide: false, density: 0.5 });
  channel(og.x0, og.x1, og.z0, o.z0);
  channel(og.x0, og.x1, o.z1, og.z1);
  channel(og.x0, o.x0, o.z0, o.z1);
  channel(o.x1, og.x1, o.z0, o.z1);
  // walking surface over the grate
  b.collider([og.x0, -0.3, og.z0], [og.x1, 0, o.z0]);
  b.collider([og.x0, -0.3, o.z1], [og.x1, 0, og.z1]);
  b.collider([og.x0, -0.3, o.z0], [o.x0, 0, o.z1]);
  b.collider([o.x1, -0.3, o.z0], [og.x1, 0, o.z1]);
}

function facade(b, w) {
  const x = w.x(FACADE_IN, FACADE_OUT);
  const courtyard = { color: C.tileWhite, accent: w.accent, bands: [1, 2.5, 2.8, -1] };
  const inside = { color: C.tileWhite, accent: w.floor, bands: [3, 1.2, 1.65, 1.8] };
  const face = { [w.inFace]: courtyard, [w.outFace]: inside };
  const spec = { color: C.tileWhite, accent: w.accent, bands: [1, 2.5, 2.8, -1], tile: T_WALL, bevel: 0.008, face, skip: ['ny', 'py'] };
  const segs = [];
  let z = FAR_WALL_Z - 0.35;
  for (const [o0, o1] of OPENINGS) {
    segs.push([z, o0]);
    z = o1;
  }
  // the last pier runs just into the south end wall, which closes the corner
  segs.push([z, HALL_SOUTH_Z - 0.338]);
  // the walls run a little way up into the roof slab, leaving no joint to see into
  const head = CEIL_Y + 0.03;
  for (const [a, c] of segs) b.box([x[0], 0, a], [x[1], head, c], spec);
  for (const [o0, o1] of OPENINGS) {
    b.box([x[0], OPENING_H, o0], [x[1], head, o1], { ...spec, skip: ['py', 'nz', 'pz'], face: { ...face, ny: { color: C.plaster, mat: 'plaster' } } });
    // banded jamb columns
    for (const [a, c] of [[o0 - 0.42, o0 + 0.004], [o1 - 0.004, o1 + 0.42]]) {
      const px = w.x(FACADE_IN - 0.035, FACADE_OUT + 0.035);
      b.box([px[0], 0, a], [px[1], OPENING_H, c], {
        color: C.tileWhite, accent: w.accent, bands: [2, 0.9, 0.0, 0.45], tile: T_WALL, bevel: 0.012, skip: ['ny'],
      });
    }
  }
}

function hall(b, w) {
  const inside = { color: C.tileWhite, accent: w.floor, bands: [3, 1.2, 1.65, 1.8] };
  const walk = { color: C.tileWhite, accent: w.accent, bands: [1, 2.5, 2.8, -1] };
  // outer wall with a doorway to the walkway
  const ox = w.x(OUTER_IN, OUTER_OUT);
  const outer = { ...inside, tile: T_WALL, bevel: 0.008, face: { [w.outFace]: walk }, skip: ['ny', 'py'] };
  b.box([ox[0], 0, -14], [ox[1], CEIL_Y, 5.3], outer);
  b.box([ox[0], 0, 6.5], [ox[1], CEIL_Y, HALL_SOUTH_Z], outer);
  b.box([ox[0], 2.2, 5.3], [ox[1], CEIL_Y, 6.5], { ...outer, skip: ['py', 'nz', 'pz'] });
  // south end wall, turning the corner so the stripe runs unbroken round it
  const sx = w.x(FACADE_IN + 0.0006, OUTER_IN);
  b.box([sx[0], 0, HALL_SOUTH_Z - 0.35], [sx[1], CEIL_Y, HALL_SOUTH_Z], {
    ...inside, tile: T_WALL, face: { pz: walk, [w.inFace]: walk }, skip: ['ny', 'py', w.outFace],
  });
  // bay partitions with banded end columns
  const part = w.x(7.45, OUTER_IN);
  const col = w.x(7.26, 7.64);
  for (const z of PARTITIONS) {
    b.box([part[0], 0, z - 0.1], [part[1], CEIL_Y, z + 0.1], { ...inside, tile: T_WALL, bevel: 0.01, skip: ['ny', 'py', w.outFace] });
    b.box([col[0], 0, z - 0.19], [col[1], CEIL_Y, z + 0.19], {
      color: C.tileWhite, accent: w.floor, bands: [2, 0.9, 0.0, 0.45], tile: T_WALL, bevel: 0.016, skip: ['ny', 'py'],
    });
  }
  // end wall of the aisle near the south door
}

function slab(b, x0, x1, z0, z1, holes, outer) {
  // Roof slab pieces. `outer` styles the exposed vertical edges.
  const pieces = cells(x0, x1, z0, z1, holes);
  const eps = 1e-4;
  for (const c of pieces) {
    const skip = [];
    const face = {
      py: { mat: 'roof', color: C.roof, density: 0.5 },
      ny: { mat: 'backing', color: C.plaster },
    };
    const sides = [
      ['nx', c.x0 - eps, (c.z0 + c.z1) / 2, Math.abs(c.x0 - x0) < eps],
      ['px', c.x1 + eps, (c.z0 + c.z1) / 2, Math.abs(c.x1 - x1) < eps],
      ['nz', (c.x0 + c.x1) / 2, c.z0 - eps, Math.abs(c.z0 - z0) < eps],
      ['pz', (c.x0 + c.x1) / 2, c.z1 + eps, Math.abs(c.z1 - z1) < eps],
    ];
    for (const [key, sx, sz, isOuter] of sides) {
      if (isOuter) {
        if (outer[key]) face[key] = outer[key];
        else skip.push(key);
      } else if (holes.some((h) => sx > h.x0 && sx < h.x1 && sz > h.z0 && sz < h.z1)) {
        face[key] = { mat: 'plaster', color: C.plaster };
      } else {
        skip.push(key);
      }
    }
    b.box([c.x0, CEIL_Y, c.z0], [c.x1, ROOF_Y, c.z1], { color: C.tileWhite, tile: T_WALL, face, skip, surface: 'concrete' });
  }
}

function roofDeck(b, w) {
  // plain white fascia: the coloured stripe sits just under it on the facade
  const fascia = { color: C.tileWhite, accent: w.accent, bands: [0, 0, 0, 0] };
  // the fascia sits a hair behind the facade tiles below it
  const [x0, x1] = w.x(5.002, OUTER_OUT);
  const holes = SKYLIGHTS.filter((k) => k.s === w.s).map((k) => ({ x0: k.x[0], x1: k.x[1], z0: k.z[0], z1: k.z[1] }));
  slab(b, x0, x1, -14, HALL_SOUTH_Z, holes, { [w.inFace]: fascia, [w.outFace]: fascia, pz: fascia, nz: fascia });
  // skylight curbs
  for (const h of holes) {
    const t = 0.12;
    const curb = { mat: 'concrete', color: C.concrete, bevel: 0.015, surface: 'concrete' };
    b.box([h.x0 - t, ROOF_Y, h.z0 - t], [h.x1 + t, ROOF_Y + 0.22, h.z0], curb);
    b.box([h.x0 - t, ROOF_Y, h.z1], [h.x1 + t, ROOF_Y + 0.22, h.z1 + t], curb);
    b.box([h.x0 - t, ROOF_Y, h.z0], [h.x0, ROOF_Y + 0.22, h.z1], curb);
    b.box([h.x1, ROOF_Y, h.z0], [h.x1 + t, ROOF_Y + 0.22, h.z1], curb);
    b.collider([h.x0, ROOF_Y + 0.18, h.z0], [h.x1, ROOF_Y + 0.22, h.z1], 'metal');
  }
  // low parapets with stone caps
  const parapet = (px0, px1, pz0, pz1) => {
    b.box([px0, ROOF_Y, pz0], [px1, ROOF_Y + 0.4, pz1], { color: C.tileWhite, tile: T_WALL, skip: ['ny', 'py'], surface: 'concrete' });
    b.box([px0 - 0.025, ROOF_Y + 0.4, pz0 - 0.025], [px1 + 0.025, ROOF_Y + 0.47, pz1 + 0.025], { mat: 'coping', color: C.coping, bevel: 0.016, surface: 'stone' });
  };
  // flush with the fascia below: an overhang would show its open underside
  const inner = w.x(5.002, 5.17);
  parapet(inner[0], inner[1], -10.84, HALL_SOUTH_Z - 0.03);
  const outerP = w.x(9.78, OUTER_OUT - 0.03);
  parapet(outerP[0], outerP[1], -13.6, HALL_SOUTH_Z - 1.25);
  const south = w.x(5.07, 9.12);
  parapet(south[0], south[1], HALL_SOUTH_Z - 0.23, HALL_SOUTH_Z - 0.03);
}

function stairs(b, w) {
  const n = 17;
  const from = 5.55;
  const to = 9.55;
  const run = (to - from) / n;
  const rise = ROOF_Y / n;
  for (let i = 0; i < n - 1; i++) {
    const x = w.x(from + i * run, from + (i + 1) * run);
    b.box([x[0], 0, HALL_SOUTH_Z], [x[1], (i + 1) * rise, HALL_SOUTH_Z + 1.15], {
      // square-edged, so neighbouring steps close up into a solid flank
      mat: 'concrete', color: C.concrete, bevel: 0, skip: ['ny', 'nz'], surface: 'concrete', density: 0.7,
    });
  }
  // dark grit strips on the tread noses
  for (let i = 0; i < n - 1; i++) {
    const nx = w.x(from + i * run + 0.008, from + i * run + 0.052);
    b.box([nx[0], (i + 1) * rise - 0.004, HALL_SOUTH_Z + 0.04], [nx[1], (i + 1) * rise + 0.0025, HALL_SOUTH_Z + 1.11], {
      mat: 'dark', color: [0.07, 0.062, 0.05], collide: false, occlude: false, lm: false, skip: ['ny'],
    });
  }
  const l = w.x(from + (n - 1) * run, PERIM);
  b.box([l[0], 0, HALL_SOUTH_Z], [l[1], ROOF_Y, HALL_SOUTH_Z + 1.15], { mat: 'concrete', color: C.concrete, bevel: 0.012, skip: ['ny'], surface: 'concrete' });
}

function northEnd(b) {
  const z0 = FAR_WALL_Z - 0.35;
  const z1 = FAR_WALL_Z;
  const stripe = [1, 2.62, 2.78, -1];
  // centre pier carrying the rules sign
  b.box([-1.32, 0, z0], [1.32, CEIL_Y, z1], {
    color: C.tileWhite, accent: C.darkMetal, bands: [0, 0, 0, 0], tile: T_WALL, bevel: 0.016, skip: ['ny', 'py'],
    face: {
      nx: { color: C.passBlue, accent: C.tileWhite, bands: [1, 1.8, 1.95, -1] },
      px: { color: C.passRed, accent: C.tileWhite, bands: [1, 1.8, 1.95, -1] },
      nz: { color: C.tileWhite },
    },
  });
  for (const s of SIDES) {
    const w = wing(s);
    const end = w.x(4.6, FACADE_IN);
    b.box([end[0], 0, z0], [end[1], OPENING_H + 0.1, z1], { color: C.tileWhite, accent: w.accent, bands: stripe, tile: T_WALL, bevel: 0.012, skip: ['ny', 'py'] });
    const lintel = w.x(1.32, FACADE_IN);
    b.box([lintel[0], OPENING_H + 0.1, z0], [lintel[1], CEIL_Y, z1], {
      color: C.tileWhite, accent: w.accent, bands: stripe, tile: T_WALL, bevel: 0.008, skip: ['py'],
      face: { ny: { mat: 'plaster', color: C.plaster } },
    });
    // back passage outer wall
    const nw = w.x(0, OUTER_IN);
    b.box([nw[0], 0, -14], [nw[1], CEIL_Y, -13.65], { color: w.pass, accent: C.tileWhite, bands: [1, 1.8, 1.95, -1], tile: T_WALL, skip: ['ny', 'py', 'nz', 'nx', 'px'] });
    const wk = w.x(OUTER_OUT, PERIM);
    b.box([wk[0], 0, -14], [wk[1], CEIL_Y, -13.65], { color: C.tileWhite, accent: w.accent, bands: stripe, tile: T_WALL, skip: ['ny', 'nz'] });
  }
  // outer face of the north wall seen from the rim
  b.box([-10, 0, -14.02], [10, CEIL_Y, -14], { color: C.concrete, mat: 'concrete', skip: ['ny', 'py', 'pz'], collide: false, lm: false, occlude: false });
  // north roof band joining the wings
  slab(b, -4.94, 4.94, -14, -10.93, [], {
    pz: { color: C.tileWhite, accent: C.darkMetal, bands: [1, 3.0, 3.24, -1] },
    nz: { color: C.tileWhite },
  });
  b.box([-4.96, ROOF_Y, -11.15], [4.96, ROOF_Y + 0.4, -10.95], { color: C.tileWhite, tile: T_WALL, skip: ['ny', 'py'], surface: 'concrete' });
  b.box([-4.98, ROOF_Y + 0.4, -11.175], [4.98, ROOF_Y + 0.47, -10.925], { mat: 'coping', color: C.coping, bevel: 0.016, surface: 'stone' });
}

function courtyardWalls(b) {
  const wall = (x0, x1, z0, z1, h, s) => {
    const w = s ? wing(s) : null;
    b.box([x0, 0, z0], [x1, h, z1], {
      color: C.tileWhite, accent: w ? w.accent : C.darkMetal, bands: [0, 0, 0, 0], tile: T_WALL, bevel: 0.012, skip: ['ny', 'py'],
    });
    b.box([x0 - 0.03, h, z0 - 0.03], [x1 + 0.03, h + 0.07, z1 + 0.03], { mat: 'coping', color: C.coping, bevel: 0.022, surface: 'stone', density: 1.2 });
  };
  // T-shaped wall from the blue side and the stub from the red side
  wall(-FACADE_IN, -0.15, 6.35, 6.95, 1.2, -1);
  wall(-2.25, -1.65, 7.0, 10.7, 1.2, 0);
  wall(2.05, FACADE_IN, 6.35, 6.95, 1.2, 1);
  // vaulting step against the T wall
  wall(-4.92, -4.2, 7.0, 7.65, 0.6, -1);
  // low walls bounding the terrace, gap toward each roof stair
  wall(-FACADE_OUT, -FACADE_IN, 9.55, 13.5, 1.05, -1);
  wall(FACADE_IN, FACADE_OUT, 9.55, 13.5, 1.05, 1);
}

function perimeter(b) {
  const cap = (x0, x1, y, z0, z1) =>
    b.box([x0, y, z0], [x1, y + 0.07, z1], { mat: 'coping', color: C.coping, bevel: 0.018, surface: 'stone', density: 0.6 });
  for (const s of SIDES) {
    const w = wing(s);
    const x = w.x(PERIM, 11);
    b.box([x[0], 0, -14], [x[1], 1.08, 14], { color: C.tileWhite, accent: w.accent, bands: [1, 0.78, 0.93, -1], tile: T_WALL, skip: ['ny', 'py', w.outFace] });
    const c = w.x(PERIM - 0.03, 11.02);
    cap(c[0], c[1], 1.08, -14, 14);
    // concrete posts carrying the glass balustrade
    for (let i = 0; i <= 7; i++) {
      const z = -13.88 + (i * 27.76) / 7;
      const p = w.x(10.83, 11.04);
      b.box([p[0], 0, z - 0.11], [p[1], 4.72, z + 0.11], { mat: 'concrete', color: [0.6, 0.6, 0.58], bevel: 0.02, density: 0.5 });
    }
  }
  b.box([-PERIM, 0, 13.75], [PERIM, 1.08, 14], { color: C.tileWhite, accent: C.darkMetal, bands: [0, 0, 0, 0], tile: T_WALL, skip: ['ny', 'py', 'pz'] });
  cap(-PERIM, PERIM, 1.08, 13.72, 14.02);
  for (const x of [-7.3, -3.65, 0, 3.65, 7.3]) {
    b.box([x - 0.09, 1.15, 13.79], [x + 0.09, 2.6, 13.97], { mat: 'concrete', color: [0.6, 0.6, 0.58], bevel: 0.02, density: 0.5 });
    b.box([x - 0.11, ROOF_Y, -14.0], [x + 0.11, 4.72, -13.78], { mat: 'concrete', color: [0.6, 0.6, 0.58], bevel: 0.02, density: 0.5 });
  }
  // invisible fences: the roof edge is not a way out
  b.collider([-11.6, 0, -14.6], [-10.93, 12, 14.6]);
  b.collider([10.93, 0, -14.6], [11.6, 12, 14.6]);
  b.collider([-11.6, 0, 13.9], [11.6, 12, 14.6]);
  b.collider([-11.6, 0, -14.6], [11.6, 12, -13.9]);
}

function tower(b) {
  // The host skyscraper under the rooftop, seen over the parapet.
  const spec = { mat: 'tower', color: [0.2, 0.22, 0.24], lm: false, occlude: false, collide: false, skip: ['py', 'ny'] };
  b.box([-11.05, -140, -14.05], [11.05, -0.3, -13.9], { ...spec, skip: ['py', 'ny', 'pz'] });
  b.box([-11.05, -140, 13.9], [11.05, -0.3, 14.05], { ...spec, skip: ['py', 'ny', 'nz'] });
  b.box([-11.05, -140, -13.9], [-10.9, -0.3, 13.9], { ...spec, skip: ['py', 'ny', 'px', 'nz', 'pz'] });
  b.box([10.9, -140, -13.9], [11.05, -0.3, 13.9], { ...spec, skip: ['py', 'ny', 'nx', 'nz', 'pz'] });
}
