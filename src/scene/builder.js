// Geometry builder. Every architectural element is an axis-aligned (optionally
// beveled) box. The builder collects, in one pass:
//   - merged render geometry per material (so the whole arena is ~20 draw calls)
//   - a lightmap atlas with one rectangle per visible face
//   - bake occluders (boxes with albedo) for the GPU light bake
//   - collision boxes for the walk controller
import * as THREE from 'three/webgpu';

export const FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
// axis: normal axis, u/v: in-plane axes
export const FACE_INFO = {
  px: { axis: 0, sign: 1, u: 2, v: 1 },
  nx: { axis: 0, sign: -1, u: 2, v: 1 },
  py: { axis: 1, sign: 1, u: 0, v: 2 },
  ny: { axis: 1, sign: -1, u: 0, v: 2 },
  pz: { axis: 2, sign: 1, u: 0, v: 1 },
  nz: { axis: 2, sign: -1, u: 0, v: 1 },
};
const AXIS_FACES = [['nx', 'px'], ['ny', 'py'], ['nz', 'pz']];
const OWNER_PRIORITY = { py: 0, ny: 1, px: 2, nx: 3, pz: 4, nz: 5 };

const NO_BANDS = [0, 0, 0, 0];

export class Builder {
  constructor() {
    this.buckets = new Map(); // material name -> vertex arrays
    this.faces = []; // lightmapped faces
    this.occluders = []; // bake boxes
    this.colliders = []; // walk collision boxes
  }

  _bucket(name) {
    let b = this.buckets.get(name);
    if (!b) {
      b = { position: [], normal: [], color: [], accent: [], bands: [], params: [], lm: [], index: [] };
      this.buckets.set(name, b);
    }
    return b;
  }

  /** Add a collision box only. */
  collider(min, max, surface = 'tile') {
    this.colliders.push({ min: [...min], max: [...max], surface });
  }

  /** Add a bake occluder only (for props made of arbitrary geometry). */
  occluder(min, max, albedo = [0.3, 0.3, 0.3]) {
    this.occluders.push({ min: [...min], max: [...max], albedo, accent: albedo, bands: NO_BANDS, faces: new Array(6).fill(null) });
  }

  /**
   * Axis-aligned box.
   * spec: { mat, color, accent, bands, tile, bevel, skip:[faceKeys], collide, occlude,
   *         lm, density, surface, face: { px: {mat,color,accent,bands,tile,density} } }
   */
  box(min, max, spec = {}) {
    const {
      mat = 'wall', color = [0.7, 0.7, 0.68], accent = color, bands = NO_BANDS, tile = [0.15, 0.15],
      bevel = 0, skip = [], collide = true, occlude = true, lm = true, density = 1, surface = 'tile',
      face = {},
    } = spec;
    for (let a = 0; a < 3; a++) if (max[a] - min[a] <= 0) throw new Error(`Degenerate box ${min} ${max}`);
    // a bevelled wall standing on the deck is sunk a little, or its bottom chamfer
    // would open a bright slit underneath
    if (bevel > 0 && min[1] === 0 && skip.includes('ny')) min = [min[0], -bevel * 2.5, min[2]];
    const b = Math.min(bevel, (max[0] - min[0]) * 0.3, (max[1] - min[1]) * 0.3, (max[2] - min[2]) * 0.3);
    const included = new Set(FACES.filter((f) => !skip.includes(f)));
    const style = {};
    const faceRecs = {};
    for (const key of FACES) {
      const o = face[key] || {};
      style[key] = {
        mat: o.mat ?? mat,
        color: o.color ?? color,
        accent: o.accent ?? o.color ?? accent,
        bands: o.bands ?? bands,
        tile: o.tile ?? tile,
        density: o.density ?? density,
      };
      if (lm && included.has(key)) {
        const info = FACE_INFO[key];
        const rec = {
          key,
          axis: info.axis,
          sign: info.sign,
          uAxis: info.u,
          vAxis: info.v,
          plane: info.sign > 0 ? max[info.axis] : min[info.axis],
          u0: min[info.u],
          u1: max[info.u],
          v0: min[info.v],
          v1: max[info.v],
          density: style[key].density,
          rect: null,
          start: 0,
        };
        faceRecs[key] = rec;
        this.faces.push(rec);
      }
    }
    if (occlude) {
      const top = style.py;
      // The bake needs one albedo per box; take it from the largest visible face.
      let best = null;
      let bestArea = -1;
      for (const key of included) {
        const info = FACE_INFO[key];
        const area = (max[info.u] - min[info.u]) * (max[info.v] - min[info.v]);
        if (area > bestArea) { bestArea = area; best = key; }
      }
      const s = style[best] || top;
      this.occluders.push({
        min: [...min], max: [...max], albedo: s.color, accent: s.accent, bands: s.bands,
        faces: FACES.map((k) => faceRecs[k] || null),
      });
    }
    if (collide) this.collider(min, max, surface);

    // ---- render geometry ----
    // Inner point of a face corner: on the face plane, inset by the bevel in-plane.
    const point = (faceKey, cornerSigns) => {
      const info = FACE_INFO[faceKey];
      const p = [0, 0, 0];
      for (let a = 0; a < 3; a++) {
        const s = a === info.axis ? info.sign : cornerSigns[a];
        const edge = s > 0 ? max[a] : min[a];
        p[a] = a === info.axis ? edge : edge - s * b;
      }
      return p;
    };
    const normalOf = (faceKey) => {
      const n = [0, 0, 0];
      n[FACE_INFO[faceKey].axis] = FACE_INFO[faceKey].sign;
      return n;
    };
    const emit = (owner, verts) => {
      // verts: [{p, n}] convex polygon (3 or 4), wound to face along the summed normal
      const s = style[owner];
      const bucket = this._bucket(s.mat);
      const rec = faceRecs[owner] || null;
      const base = bucket.position.length / 3;
      const e1 = sub(verts[1].p, verts[0].p);
      const e2 = sub(verts[2].p, verts[0].p);
      const c = cross(e1, e2);
      const avg = verts.reduce((acc, v) => [acc[0] + v.n[0], acc[1] + v.n[1], acc[2] + v.n[2]], [0, 0, 0]);
      const flip = c[0] * avg[0] + c[1] * avg[1] + c[2] * avg[2] < 0;
      const ordered = flip ? [...verts].reverse() : verts;
      for (const v of ordered) {
        bucket.position.push(...v.p);
        bucket.normal.push(...v.n);
        bucket.color.push(...s.color);
        bucket.accent.push(...s.accent);
        bucket.bands.push(...s.bands);
        bucket.params.push(s.tile[0], s.tile[1], 0, 0);
        if (rec) {
          const info = FACE_INFO[owner];
          const fu = clamp01((v.p[info.u] - rec.u0) / (rec.u1 - rec.u0));
          const fv = clamp01((v.p[info.v] - rec.v0) / (rec.v1 - rec.v0));
          bucket.lm.push(rec, fu, fv);
        } else {
          bucket.lm.push(null, 0, 0);
        }
      }
      for (let i = 1; i < ordered.length - 1; i++) bucket.index.push(base, base + i, base + i + 1);
    };

    // main faces
    for (const key of included) {
      const info = FACE_INFO[key];
      const verts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => {
        const c = [0, 0, 0];
        c[info.u] = su;
        c[info.v] = sv;
        return { p: point(key, c), n: normalOf(key) };
      });
      emit(key, verts);
    }
    if (b > 0) {
      // edge strips
      for (let a = 0; a < 3; a++) {
        const o1 = (a + 1) % 3;
        const o2 = (a + 2) % 3;
        for (const s1 of [-1, 1]) {
          for (const s2 of [-1, 1]) {
            const f1 = AXIS_FACES[o1][s1 > 0 ? 1 : 0];
            const f2 = AXIS_FACES[o2][s2 > 0 ? 1 : 0];
            const in1 = included.has(f1);
            const in2 = included.has(f2);
            if (!in1 && !in2) continue;
            let owner = in1 ? f1 : f2;
            if (in1 && in2) owner = OWNER_PRIORITY[f1] < OWNER_PRIORITY[f2] ? f1 : f2;
            const cs = (t) => {
              const c = [0, 0, 0];
              c[a] = t;
              c[o1] = s1;
              c[o2] = s2;
              return c;
            };
            emit(owner, [
              { p: point(f1, cs(-1)), n: normalOf(f1) },
              { p: point(f2, cs(-1)), n: normalOf(f2) },
              { p: point(f2, cs(1)), n: normalOf(f2) },
              { p: point(f1, cs(1)), n: normalOf(f1) },
            ]);
          }
        }
      }
      // corner triangles
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const fs = [AXIS_FACES[0][sx > 0 ? 1 : 0], AXIS_FACES[1][sy > 0 ? 1 : 0], AXIS_FACES[2][sz > 0 ? 1 : 0]];
            const inc = fs.filter((f) => included.has(f));
            if (inc.length < 2) continue;
            const owner = inc.sort((p, q) => OWNER_PRIORITY[p] - OWNER_PRIORITY[q])[0];
            emit(owner, fs.map((f) => ({ p: point(f, [sx, sy, sz]), n: normalOf(f) })));
          }
        }
      }
    }
    return this;
  }

  /**
   * Arbitrary BufferGeometry (lit from the irradiance volume instead of the lightmap).
   * `matrix` is baked into the vertices.
   */
  mesh(geometry, matrix, spec = {}) {
    const { mat = 'paint', color = [0.5, 0.5, 0.5], accent = color, bands = NO_BANDS, tile = [0.15, 0.15], data = [0, 0], useUv = true } = spec;
    const bucket = this._bucket(mat);
    const g = geometry;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = useUv ? g.attributes.uv : null;
    const base = bucket.position.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix || new THREE.Matrix4());
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (matrix) v.applyMatrix4(matrix);
      bucket.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      bucket.normal.push(v.x, v.y, v.z);
      bucket.color.push(...color);
      bucket.accent.push(...accent);
      bucket.bands.push(...bands);
      // params: tile size, then free data (geometry uv when present)
      bucket.params.push(tile[0], tile[1], uv ? uv.getX(i) + data[0] : data[0], uv ? uv.getY(i) + data[1] : data[1]);
      bucket.lm.push(null, 0, 0);
    }
    const flip = matrix && matrix.determinant() < 0;
    const idx = g.index;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      const a = idx ? idx.getX(i) : i;
      const b = idx ? idx.getX(i + 1) : i + 1;
      const c = idx ? idx.getX(i + 2) : i + 2;
      if (flip) bucket.index.push(base + a, base + c, base + b);
      else bucket.index.push(base + a, base + b, base + c);
    }
    return this;
  }

  /** Pack face rectangles into an atlas and build geometries plus bake samples. */
  finalize({ density = 11, atlasWidth = 1024, maxHeight = 2048 } = {}) {
    const faces = this.faces;
    let d = density;
    let height = 0;
    for (let attempt = 0; attempt < 30; attempt++) {
      for (const f of faces) {
        const w = Math.max(2, Math.ceil((f.u1 - f.u0) * d * f.density)) + 2;
        const h = Math.max(2, Math.ceil((f.v1 - f.v0) * d * f.density)) + 2;
        // long thin faces are rotated implicitly by clamping to the atlas width
        f.rect = { x: 0, y: 0, w: Math.min(w, atlasWidth), h };
      }
      const sorted = [...faces].sort((a, b) => b.rect.h - a.rect.h || b.rect.w - a.rect.w);
      let x = 0;
      let y = 0;
      let shelf = 0;
      for (const f of sorted) {
        if (x + f.rect.w > atlasWidth) {
          y += shelf;
          x = 0;
          shelf = 0;
        }
        f.rect.x = x;
        f.rect.y = y;
        x += f.rect.w;
        shelf = Math.max(shelf, f.rect.h);
      }
      height = y + shelf;
      if (height <= maxHeight) break;
      d *= 0.93;
    }
    const atlas = { width: atlasWidth, height: Math.ceil(height / 4) * 4, density: d };

    // bake samples: contiguous per face, row major over the rectangle
    let total = 0;
    for (const f of faces) {
      f.start = total;
      total += f.rect.w * f.rect.h;
    }
    const samplePos = new Float32Array(total * 4);
    const sampleNor = new Float32Array(total * 4);
    const sampleAtlas = new Uint32Array(total);
    for (let fi = 0; fi < faces.length; fi++) {
      const f = faces[fi];
      const { w, h, x, y } = f.rect;
      const inset = 0.006;
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const s = f.start + j * w + i;
          const fu = clamp01((i - 0.5) / (w - 2));
          const fv = clamp01((j - 0.5) / (h - 2));
          const p = [0, 0, 0];
          p[f.axis] = f.plane + f.sign * 0.008;
          p[f.uAxis] = clamp(f.u0 + fu * (f.u1 - f.u0), f.u0 + inset, f.u1 - inset);
          p[f.vAxis] = clamp(f.v0 + fv * (f.v1 - f.v0), f.v0 + inset, f.v1 - inset);
          samplePos.set([p[0], p[1], p[2], fi], s * 4);
          const n = [0, 0, 0];
          n[f.axis] = f.sign;
          sampleNor.set([n[0], n[1], n[2], 0], s * 4);
          sampleAtlas[s] = (y + j) * atlas.width + (x + i);
        }
      }
    }

    const geometries = new Map();
    for (const [name, b] of this.buckets) {
      const g = new THREE.BufferGeometry();
      const n = b.position.length / 3;
      const lmUv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const rec = b.lm[i * 3];
        if (rec) {
          const fu = b.lm[i * 3 + 1];
          const fv = b.lm[i * 3 + 2];
          lmUv[i * 2] = (rec.rect.x + 1 + fu * (rec.rect.w - 2)) / atlas.width;
          lmUv[i * 2 + 1] = (rec.rect.y + 1 + fv * (rec.rect.h - 2)) / atlas.height;
        } else {
          lmUv[i * 2] = -1;
          lmUv[i * 2 + 1] = -1;
        }
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normal, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.color, 3));
      g.setAttribute('accent', new THREE.Float32BufferAttribute(b.accent, 3));
      g.setAttribute('bands', new THREE.Float32BufferAttribute(b.bands, 4));
      g.setAttribute('params', new THREE.Float32BufferAttribute(b.params, 4));
      g.setAttribute('lmUv', new THREE.BufferAttribute(lmUv, 2));
      g.setIndex(b.index);
      g.computeBoundingSphere();
      g.computeBoundingBox();
      geometries.set(name, g);
    }
    this.buckets.clear();
    return { geometries, atlas, samples: { count: total, position: samplePos, normal: sampleNor, atlasIndex: sampleAtlas }, occluders: this.occluders, colliders: this.colliders, faces };
  }
}

function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }
function clamp01(v) { return clamp(v, 0, 1); }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
