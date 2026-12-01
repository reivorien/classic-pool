// The water surface, layered: slow basin swells, capillary-gravity wave trains,
// ring ripples radiating from the ladder poles and the bobbing raft, and a
// tiled field of the finest capillaries. Shared by the surface shader, the
// caustic pass, reflected-light patterns and the CPU (the floating raft).
import * as THREE from 'three/webgpu';
import { uniform, vec2, float, sin, cos, Fn, vec3, vec4, exp, length, smoothstep, max, texture, screenUV } from 'three/tsl';
import { POLES, POLE_RADIUS, RAFT } from '../config.js';
import { mulberry } from '../materials/noise.js';
import { raftDistance } from './raft.js';

export const waterTime = uniform(0);

// [wavelength m, amplitude m, heading deg, phase, speed]
const SPEC = [
  // slow swells: the whole basin breathing
  [4.3, 0.0046, 8, 1.1, 0.42], [3.1, 0.0034, 98, 4.0, 0.45],
  // wind and splash trains
  [1.93, 0.0028, 17, 0.0, 0.6], [1.31, 0.0024, 133, 1.7, 0.6], [0.94, 0.0021, 252, 4.1, 0.6], [0.69, 0.0019, 71, 2.2, 0.62], [0.53, 0.0017, 313, 5.3, 0.62],
  [0.43, 0.00135, 184, 0.9, 0.62], [0.335, 0.001, 38, 3.8, 0.62], [0.268, 0.00074, 219, 1.2, 0.62], [0.214, 0.0005, 98, 2.9, 0.62], [0.163, 0.00033, 287, 4.6, 0.62],
];

export const WAVES = SPEC.map(([length, amplitude, heading, phase, speed]) => {
  const k = (2 * Math.PI) / length;
  const a = (heading * Math.PI) / 180;
  // dispersion with surface tension, slowed: a calm pool, not open sea
  const omega = Math.sqrt(9.81 * k + 0.000074 * k * k * k) * speed;
  return { k, a: amplitude, dx: Math.cos(a), dz: Math.sin(a), omega, phase };
});

/** CPU twin of the swell and wave trains (used to float the raft). */
export function heightAt(x, z, t) {
  const qx = x + Math.sin(z * 1.31 + t * 0.31) * 0.11 + Math.sin(z * 2.73 - t * 0.47) * 0.035;
  const qz = z + Math.sin(x * 1.09 - t * 0.27) * 0.11 + Math.sin(x * 3.11 + t * 0.39) * 0.035;
  let h = 0;
  for (const w of WAVES) h += w.a * Math.sin((qx * w.dx + qz * w.dz) * w.k + w.omega * t + w.phase);
  return h;
}

const warp = (p, t) =>
  vec2(
    p.x.add(sin(p.y.mul(1.31).add(t.mul(0.31))).mul(0.11)).add(sin(p.y.mul(2.73).sub(t.mul(0.47))).mul(0.035)),
    p.y.add(sin(p.x.mul(1.09).sub(t.mul(0.27))).mul(0.11)).add(sin(p.x.mul(3.11).add(t.mul(0.39))).mul(0.035))
  );

// outward-travelling ring ripples: vec3(h, dh/dx, dh/dz)
const ring = (d, away, amplitude, wavelength, decay, speed, t, fade) => {
  const k = (2 * Math.PI) / wavelength;
  const phase = d.mul(k).sub(t.mul(speed));
  const envelope = exp(max(d, 0).mul(-decay)).mul(amplitude).mul(fade);
  const h = sin(phase).mul(envelope);
  const slope = cos(phase).mul(k).sub(sin(phase).mul(decay)).mul(envelope);
  return vec3(h, away.x.mul(slope), away.y.mul(slope));
};

export const ringField = Fn(([p]) => {
  const t = waterTime;
  let sum = vec3(0);
  // around each pole where it breaks the surface
  POLES.forEach(([x, z], i) => {
    const rel = p.sub(vec2(x, z));
    const r = max(length(rel), 1e-4);
    const d = r.sub(POLE_RADIUS);
    const fade = smoothstep(0.0, 0.02, d).mul(smoothstep(0.75, 0.35, d));
    sum = sum.add(ring(d, rel.div(r), 0.00034, 0.062 + (i % 3) * 0.006, 4.2, 11.5 + (i % 2) * 1.3, t.add(i * 1.9), fade));
  });
  // and a broader set pushed out by the rocking raft
  const raft = raftDistance(p);
  const away = raft.yz;
  const fade = smoothstep(0.0, 0.09, raft.x).mul(smoothstep(1.9, 0.7, raft.x));
  sum = sum.add(ring(raft.x, away, 0.00085, 0.19, 1.5, 6.4, t, fade));
  sum = sum.add(ring(raft.x, away, 0.0003, 0.087, 2.6, 10.2, t.add(2.1), fade));
  return sum;
});

/**
 * The wave field of one basin, with its interactive ripples added, drawn into a
 * texture once per frame: the water surface and the caustic pass then need a
 * single lookup per point.
 */
export class WaveMap {
  constructor(basin, ripple, cell = 0.015) {
    const w = basin.x1 - basin.x0;
    const l = basin.z1 - basin.z0;
    this.basin = basin;
    this.target = new THREE.RenderTarget(Math.round(w / cell), Math.round(l / cell), { type: THREE.HalfFloatType, depthBuffer: false });
    this.target.texture.generateMipmaps = false;
    this.target.texture.name = 'waves';
    const material = new THREE.NodeMaterial();
    const st = screenUV;
    const p = vec2(st.x.mul(w).add(basin.x0), st.y.mul(l).add(basin.z0));
    material.fragmentNode = vec4(waveField(p).add(texture(ripple.texture, st).xyz), 1);
    this.quad = new THREE.QuadMesh(material);
  }

  render(renderer) {
    const target = renderer.getRenderTarget();
    const mrt = renderer.getMRT();
    renderer.setMRT(null);
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.setRenderTarget(target);
    renderer.setMRT(mrt);
  }

  /** vec3(height, dh/dx, dh/dz) at world xz; `level` for vertex shaders. */
  at(p, level = null) {
    const st = p.sub(vec2(this.basin.x0, this.basin.z0)).div(vec2(this.basin.x1 - this.basin.x0, this.basin.z1 - this.basin.z0));
    const node = texture(this.target.texture, st);
    return (level === null ? node : node.level(level)).xyz;
  }
}

/** vec3(height, dh/dx, dh/dz) at world xz: swells, wave trains and rings. */
export const waveField = Fn(([p]) => {
  const t = waterTime;
  const q = warp(p, t);
  let h = float(0);
  let gx = float(0);
  let gz = float(0);
  for (const w of WAVES) {
    const phase = q.x.mul(w.dx).add(q.y.mul(w.dz)).mul(w.k).add(t.mul(w.omega)).add(w.phase);
    h = h.add(sin(phase).mul(w.a));
    const c = cos(phase).mul(w.a * w.k);
    gx = gx.add(c.mul(w.dx));
    gz = gz.add(c.mul(w.dz));
  }
  return vec3(h, gx, gz).add(ringField(p));
});

// second derivatives (hxx, hzz, hxz, unused) of a band of the wave trains
const curvatureOf = (band, gain) => Fn(([p]) => {
  const t = waterTime;
  const q = warp(p, t);
  let xx = float(0);
  let zz = float(0);
  let xz = float(0);
  for (const w of band) {
    const phase = q.x.mul(w.dx).add(q.y.mul(w.dz)).mul(w.k).add(t.mul(w.omega)).add(w.phase);
    const s = sin(phase).mul(-w.a * w.k * w.k * gain);
    xx = xx.add(s.mul(w.dx * w.dx));
    zz = zz.add(s.mul(w.dz * w.dz));
    xz = xz.add(s.mul(w.dx * w.dz));
  }
  return vec4(xx, zz, xz, 0);
});

/** Curvature of the water, which drives the patterns of reflected sunlight. */
export const waveCurvature = curvatureOf(WAVES.slice(2), 1);

/**
 * A seamless tile of capillary slopes (rg = dh/dx, dh/dz, unit RMS), summed from
 * many short waves with whole numbers of cycles across the tile. Mipmapped, so
 * the finest ripples fade to calm in the distance instead of shimmering.
 */
export function createCapillaryTexture(size = 256) {
  const random = mulberry(314);
  const gx = new Float32Array(size * size);
  const gz = new Float32Array(size * size);
  for (let i = 0; i < 90; i++) {
    const n = 4 + Math.pow(random(), 1.3) * 34;
    // a loose preference for one wind direction
    const a = random() < 0.55 ? 0.5 + (random() - 0.5) * 1.5 : random() * Math.PI * 2;
    const kx = Math.round(Math.cos(a) * n);
    const kz = Math.round(Math.sin(a) * n);
    if (!kx && !kz) continue;
    const k = Math.hypot(kx, kz);
    const amp = Math.pow(k, -0.45);
    const phase = random() * Math.PI * 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const c = Math.cos(((kx * x + kz * y) / size) * Math.PI * 2 + phase) * amp;
        gx[y * size + x] += (c * kx) / k;
        gz[y * size + x] += (c * kz) / k;
      }
    }
  }
  let rms = 0;
  for (let i = 0; i < gx.length; i++) rms += gx[i] * gx[i] + gz[i] * gz[i];
  rms = Math.sqrt(rms / gx.length);
  const data = new Uint16Array(size * size * 4);
  for (let i = 0; i < gx.length; i++) {
    data[i * 4] = THREE.DataUtils.toHalfFloat(gx[i] / rms);
    data[i * 4 + 1] = THREE.DataUtils.toHalfFloat(gz[i] / rms);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const capillaryMap = createCapillaryTexture();

/**
 * Slopes of the finest ripples at world xz; calm and rippled patches drift
 * across. `level` picks a mip when called outside a fragment shader.
 */
export function capillaries(p, level = null) {
  const t = waterTime;
  const sample = (uv) => {
    const node = texture(capillaryMap, uv);
    return (level === null ? node : node.level(level)).rg;
  };
  const a = sample(p.div(0.92).add(vec2(t.mul(0.021), t.mul(0.013))));
  const q = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6)));
  const b = sample(q.div(0.47).sub(vec2(t.mul(0.034), t.mul(-0.022))));
  const patch = sin(p.x.mul(1.7).add(p.y.mul(0.9)).add(t.mul(0.19))).mul(sin(p.y.mul(2.3).sub(p.x.mul(0.6)).sub(t.mul(0.15)))).mul(0.45).add(0.8);
  return a.mul(0.0115).add(b.mul(0.0072)).mul(patch);
}
