// Deck wetness drawn in code: R = damp (darkened, glossy), G = standing water.
// Covers the whole 22 m x 28 m footprint at about 1 cm per texel.
import * as THREE from 'three/webgpu';
import { POOL, WADE, COPING, GRATE } from '../config.js';
import { mulberry } from './noise.js';

const PX = 96; // texels per metre
const W = 22 * PX;
const H = 28 * PX;

export function createWetMap(extraSpots = []) {
  const random = mulberry(777);
  const damp = layer();
  const puddle = layer();
  const X = (x) => (x + 11) * PX;
  const Z = (z) => (z + 14) * PX;

  // Soft edges come from radial gradients: per-draw canvas blur filters are
  // far too slow for the thousand-odd shapes painted here.
  const blob = (g, x, z, rx, rz, strength, soft, rough = 0.35) => {
    const ctx = g.ctx;
    ctx.save();
    ctx.translate(X(x), Z(z));
    ctx.scale(rx * PX, rz * PX);
    const feather = Math.min(0.85, soft / Math.max(rx, rz));
    if (feather > 0.12) {
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1 + feather);
      grad.addColorStop(0, `rgba(255,255,255,${strength})`);
      grad.addColorStop(Math.max(0, (1 - feather) / (1 + feather)), `rgba(255,255,255,${strength})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = `rgba(255,255,255,${strength})`;
    }
    ctx.beginPath();
    const n = 22;
    const phase = random() * 6.28;
    const grow = feather > 0.12 ? 1 + feather * 0.7 : 1;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = grow * (1 + rough * (Math.sin(a * 3 + phase) * 0.5 + Math.sin(a * 5 - phase * 2) * 0.3 + (i === n ? 0 : random() - 0.5) * 0.5));
      if (i === 0) ctx.moveTo(Math.cos(a) * k, Math.sin(a) * k);
      else ctx.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  const droplets = (x0, x1, z0, z1, count, rMin, rMax, strength) => {
    for (let i = 0; i < count; i++) {
      const x = x0 + random() * (x1 - x0);
      const z = z0 + random() * (z1 - z0);
      const r = rMin + random() * random() * (rMax - rMin);
      blob(damp, x, z, r, r * (0.6 + random() * 0.8), strength * (0.5 + random() * 0.5), 0.004, 0.25);
    }
  };

  // splash band around both basins
  for (const [R, reach, count] of [[POOL, 0.5, 110], [WADE, 0.4, 42]]) {
    const o = COPING + GRATE;
    for (let i = 0; i < count; i++) {
      const side = Math.floor(random() * 4);
      const along = random();
      const out = o * 0.4 + Math.pow(random(), 1.6) * reach;
      let x;
      let z;
      if (side < 2) {
        x = side === 0 ? R.x0 - out : R.x1 + out;
        z = R.z0 + along * (R.z1 - R.z0);
      } else {
        z = side === 2 ? R.z0 - out : R.z1 + out;
        x = R.x0 + along * (R.x1 - R.x0);
      }
      const r = 0.1 + random() * 0.34;
      blob(damp, x, z, r, r * (0.6 + random()), 0.34 + random() * 0.4, 0.05);
    }
    const rim = COPING + GRATE + 0.55;
    // stray drops fall within a stride of the edge
    for (let i = 0; i < count * 6; i++) {
      const x = R.x0 - rim + random() * (R.x1 - R.x0 + rim * 2);
      const z = R.z0 - rim + random() * (R.z1 - R.z0 + rim * 2);
      const r = 0.013 + random() * random() * 0.024;
      blob(damp, x, z, r, r * (0.6 + random() * 0.8), 0.45 + random() * 0.4, 0.004, 0.25);
    }
    // the coping itself stays splashed
    damp.ctx.save();
    damp.ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 6; i++) {
      damp.ctx.lineWidth = (0.56 - i * 0.07) * PX;
      damp.ctx.strokeRect(X(R.x0 - 0.18), Z(R.z0 - 0.18), (R.x1 - R.x0 + 0.36) * PX, (R.z1 - R.z0 + 0.36) * PX);
    }
    damp.ctx.restore();
  }

  // standing water only where splashes actually land: against the coping and
  // round the ladder feet
  const spots = [
    // [x, z, rx, rz]
    [-2.5, 2.28, 0.42, 0.36], [-2.62, 1.55, 0.2, 0.16], [3.78, -3.62, 0.34, 0.46], [-2.45, 3.55, 0.3, 0.3],
    [-2.52, -1.6, 0.24, 0.55], [-2.4, -3.9, 0.22, 0.4], [-0.9, -6.05, 0.5, 0.22], [2.0, -6.0, 0.34, 0.2],
    [0.2, 3.98, 0.46, 0.2], [2.35, 4.05, 0.26, 0.18], [3.8, 1.4, 0.24, 0.5],
    [3.92, 10.95, 0.28, 0.34], [1.2, 9.82, 0.4, 0.18],
    ...extraSpots,
  ];
  for (const [x, z, rx, rz] of spots) {
    blob(damp, x, z, rx * 1.3, rz * 1.3, 0.85, 0.05, 0.4);
    blob(puddle, x, z, rx, rz, 0.95, 0.016, 0.45);
    blob(puddle, x + (random() - 0.5) * rx * 1.5, z + (random() - 0.5) * rz * 1.5, rx * 0.42, rz * 0.38, 0.9, 0.012, 0.5);
    droplets(x - rx * 1.6, x + rx * 1.6, z - rz * 1.6, z + rz * 1.6, 22, 0.007, 0.028, 0.9);
  }

  // shower bays: soaked floor around the drain trench
  for (const s of [-1, 1]) {
    blob(damp, s * 8.7, -8.7, 1.15, 2.0, 0.85, 0.12);
    blob(puddle, s * 8.75, -8.5, 0.5, 1.1, 0.75, 0.03);
  }

  // bare footprints from the ladders, drying within a few paces
  const trail = (points, start = 0.95) => {
    const segs = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      const l = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
      segs.push({ a: points[i - 1], b: points[i], from: total, l });
      total += l;
    }
    let foot = 1;
    for (let d = 0.05; d < total; d += 0.52 + random() * 0.1) {
      const s = segs.find((q) => d >= q.from && d <= q.from + q.l) || segs[segs.length - 1];
      const k = (d - s.from) / s.l;
      const dx = (s.b[0] - s.a[0]) / s.l;
      const dz = (s.b[1] - s.a[1]) / s.l;
      const x = s.a[0] + (s.b[0] - s.a[0]) * k - dz * 0.1 * foot;
      const z = s.a[1] + (s.b[1] - s.a[1]) * k + dx * 0.1 * foot;
      footprint(damp.ctx, X(x), Z(z), Math.atan2(dz, dx) + foot * 0.12, foot, start * (1 - (d / total) * 0.85));
      foot = -foot;
    }
  };
  trail([[-2.35, 2.45], [-3.05, 1.7], [-3.5, 0.7]], 0.85);
  trail([[3.55, -3.3], [4.0, -2.2], [4.35, -1.3]], 0.8);
  // swimmers walking in off the deck carry the water over the red threshold
  trail([[4.45, -0.75], [5.6, -0.62], [6.7, -1.15], [7.6, -1.5]], 0.95);

  // the hall floor just inside that threshold stays filmed with water
  blob(damp, 5.85, -0.95, 0.75, 1.05, 0.55, 0.35, 0.45);

  // one softening pass per layer
  for (const [g, radius] of [[damp, 1.6], [puddle, 2.0]]) {
    const copy = document.createElement('canvas');
    copy.width = W;
    copy.height = H;
    copy.getContext('2d').drawImage(g.canvas, 0, 0);
    g.ctx.filter = `blur(${radius}px)`;
    g.ctx.drawImage(copy, 0, 0);
    g.ctx.filter = 'none';
  }

  // merge the two layers into one RG texture
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  const a = damp.ctx.getImageData(0, 0, W, H).data;
  const b = puddle.ctx.getImageData(0, 0, W, H).data;
  const img = ctx.createImageData(W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = a[i];
    img.data[i + 1] = b[i];
    img.data[i + 2] = 0;
    img.data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(new Uint8Array(img.data.buffer), W, H, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  /** Wetness 0..1 at world (x, z), for footstep sounds. */
  texture.wetAt = (x, z) => {
    const i = Math.round((x + 11) * PX);
    const j = Math.round((z + 14) * PX);
    if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const k = (j * W + i) * 4;
    return Math.max(a[k], b[k]) / 255;
  };
  return texture;
}

function layer() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  return { canvas, ctx };
}

function footprint(ctx, x, y, angle, side, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(PX, PX);
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = '#fff';
  const ellipse = (cx, cy, rx, ry, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  };
  ellipse(-0.075, 0, 0.043, 0.034); // heel
  ellipse(-0.015, side * 0.022, 0.05, 0.018, side * 0.1); // outer arch
  ellipse(0.048, 0, 0.042, 0.048); // ball
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    ellipse(0.113 - t * t * 0.028, side * (-0.034 + t * 0.07), 0.018 - t * 0.008, 0.015 - t * 0.006);
  }
  ctx.restore();
}
