// Interactive ripples: a damped wave equation on a coarse grid per basin,
// stepped at a fixed 60 Hz (so offline renders are repeatable) and uploaded as
// a texture of height and slope. Swimmers, the raft, drips and the tub jets
// disturb it.
import * as THREE from 'three/webgpu';
import { mulberry } from '../materials/noise.js';

export class RippleField {
  constructor(rect, cell = 0.07, { damping = 0.994, speed = 0.9, seed = 5, drips = 0, jets = [] } = {}) {
    this.rect = rect;
    this.nx = Math.max(8, Math.round((rect.x1 - rect.x0) / cell));
    this.nz = Math.max(8, Math.round((rect.z1 - rect.z0) / cell));
    this.dx = (rect.x1 - rect.x0) / this.nx;
    this.damping = damping;
    this.k = ((speed / 60) / this.dx) ** 2;
    this.height = new Float32Array(this.nx * this.nz);
    this.velocity = new Float32Array(this.nx * this.nz);
    this.seed = seed;
    this.random = mulberry(seed);
    this.drips = drips;
    this.jets = jets;
    this.clock = 0;
    this.data = new Uint16Array(this.nx * this.nz * 4);
    this.texture = new THREE.DataTexture(this.data, this.nx, this.nz, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** Push the surface down by `strength` metres within `radius` of (x, z). */
  disturb(x, z, radius, strength) {
    const gx = (x - this.rect.x0) / this.dx - 0.5;
    const gz = (z - this.rect.z0) / this.dx - 0.5;
    const r = radius / this.dx;
    for (let j = Math.floor(gz - r); j <= Math.ceil(gz + r); j++) {
      for (let i = Math.floor(gx - r); i <= Math.ceil(gx + r); i++) {
        if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
        const d = Math.hypot(i - gx, j - gz) / r;
        if (d < 1) this.height[j * this.nx + i] -= strength * 0.5 * (1 + Math.cos(Math.PI * d));
      }
    }
  }

  step() {
    const { nx, nz, height: h, velocity: v } = this;
    this.clock++;
    if (this.drips && this.random() < this.drips) {
      this.disturb(this.rect.x0 + this.random() * (this.rect.x1 - this.rect.x0), this.rect.z0 + this.random() * (this.rect.z1 - this.rect.z0), 0.09, 0.0018 + this.random() * 0.002);
    }
    for (const [x, z, power] of this.jets) {
      this.disturb(x + (this.random() - 0.5) * 0.2, z + (this.random() - 0.5) * 0.2, 0.12, (this.random() - 0.5) * power);
    }
    for (let j = 0; j < nz; j++) {
      const row = j * nx;
      for (let i = 0; i < nx; i++) {
        const c = row + i;
        const left = i > 0 ? h[c - 1] : h[c];
        const right = i < nx - 1 ? h[c + 1] : h[c];
        const up = j > 0 ? h[c - nx] : h[c];
        const down = j < nz - 1 ? h[c + nx] : h[c];
        v[c] = (v[c] + (left + right + up + down - 4 * h[c]) * this.k) * this.damping;
      }
    }
    for (let c = 0; c < h.length; c++) h[c] = (h[c] + v[c]) * 0.9995;
  }

  upload() {
    const { nx, nz, height: h, data, dx } = this;
    const half = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const c = j * nx + i;
        const gx = (h[i < nx - 1 ? c + 1 : c] - h[i > 0 ? c - 1 : c]) / (2 * dx);
        const gz = (h[j < nz - 1 ? c + nx : c] - h[j > 0 ? c - nx : c]) / (2 * dx);
        data[c * 4] = half(h[c]);
        data[c * 4 + 1] = half(gx);
        data[c * 4 + 2] = half(gz);
      }
    }
    this.texture.needsUpdate = true;
  }

  sample(x, z) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.rect.x0) / this.dx)));
    const j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.rect.z0) / this.dx)));
    return this.height[j * this.nx + i];
  }

  reset() {
    this.height.fill(0);
    this.velocity.fill(0);
    this.clock = 0;
    this.random = mulberry(this.seed);
  }
}
