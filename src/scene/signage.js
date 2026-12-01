// Weathered porcelain-enamel signs painted on a canvas atlas. A second canvas
// carries the damage: red = enamel chipped to bare steel, green = rust.
import * as THREE from 'three/webgpu';
import { drawText } from './strokefont.js';
import { mulberry } from '../materials/noise.js';

const SIZE = 2048;

export const SIGN_RECTS = {
  rules: [0, 0, 1240, 1140],
  lockersBlue: [1260, 0, 640, 200],
  lockersRed: [1260, 220, 640, 200],
  showersBlue: [1260, 440, 640, 200],
  showersRed: [1260, 660, 640, 200],
  roofBlue: [1260, 880, 640, 200],
  deep: [0, 1160, 300, 150],
  shallow: [320, 1160, 300, 150],
  noDiving: [640, 1160, 560, 150],
  clock: [0, 1340, 520, 520],
};
/** Locker number plates, num1 .. num64. */
export const LOCKER_NUMBERS = 64;
for (let i = 0; i < LOCKER_NUMBERS; i++) SIGN_RECTS[`num${i + 1}`] = [560 + (i % 8) * 168, 1340 + Math.floor(i / 8) * 86, 160, 80];

export function createSignTextures() {
  const color = canvas('#000');
  const data = canvas('#000');
  const random = mulberry(1987);
  const c = color.ctx;

  const enamel = (rect, base) => {
    const [x, y, w, h] = rect;
    c.fillStyle = base;
    c.fillRect(x, y, w, h);
    // uneven fired glaze and decades of sun
    for (let i = 0; i < 70; i++) {
      const gx = x + random() * w;
      const gy = y + random() * h;
      const r = 40 + random() * 220;
      const g = c.createRadialGradient(gx, gy, 0, gx, gy, r);
      const warm = random() > 0.5;
      g.addColorStop(0, warm ? 'rgba(168,132,70,0.05)' : 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      c.fillStyle = g;
      c.fillRect(gx - r, gy - r, r * 2, r * 2);
      c.restore();
    }
  };

  const chipBlob = (rect, x, y, r, rustRing = true) => {
    const shape = (ctx, scale, style) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(...rect);
      ctx.clip();
      ctx.beginPath();
      const n = 16;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = scale * (0.55 + random() * 0.8);
        const px = x + Math.cos(a) * r * k;
        const py = y + Math.sin(a) * r * k;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = style;
      ctx.fill();
      ctx.restore();
    };
    if (rustRing) {
      data.ctx.globalCompositeOperation = 'lighter';
      data.ctx.filter = 'blur(3px)';
      shape(data.ctx, 1.9, 'rgba(0,210,0,0.75)');
      data.ctx.filter = 'none';
    }
    data.ctx.globalCompositeOperation = 'lighter';
    shape(data.ctx, 1.0, '#ff0000');
    data.ctx.globalCompositeOperation = 'source-over';
  };

  const rustRun = (rect, x, y, length, width) => {
    const ctx = data.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(...rect);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(2px)';
    for (let i = 0; i < 5; i++) {
      const w = width * (0.25 + random() * 0.8);
      const ox = x + (random() - 0.5) * width;
      const l = length * (0.35 + random() * 0.75);
      const g = ctx.createLinearGradient(0, y, 0, y + l);
      g.addColorStop(0, 'rgba(0,150,0,0.7)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(ox - w / 2, y, w, l);
    }
    ctx.restore();
  };

  const weather = (rect, { holes = [], edge = 30, scratches = 40 } = {}) => {
    const [x, y, w, h] = rect;
    for (let i = 0; i < edge; i++) {
      const side = Math.floor(random() * 4);
      const t = random();
      const px = side < 2 ? x + t * w : side === 2 ? x + 3 : x + w - 3;
      const py = side >= 2 ? y + t * h : side === 0 ? y + 3 : y + h - 3;
      chipBlob(rect, px, py, 3 + random() * random() * 20, random() > 0.4);
    }
    for (const [hx, hy] of holes) {
      chipBlob(rect, hx, hy, 21, true);
      rustRun(rect, hx, hy + 14, 90 + random() * 210, 26);
      c.fillStyle = '#6d6a63';
      c.beginPath();
      c.arc(hx, hy, 19, 0, Math.PI * 2);
      c.fill();
    }
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    for (let i = 0; i < scratches; i++) {
      const sx = x + random() * w;
      const sy = y + random() * h;
      const a = random() * Math.PI;
      const l = 6 + random() * random() * 120;
      c.strokeStyle = random() > 0.5 ? 'rgba(60,55,45,0.28)' : 'rgba(255,255,255,0.4)';
      c.lineWidth = 0.6 + random() * 1.2;
      c.beginPath();
      c.moveTo(sx, sy);
      c.quadraticCurveTo(sx + Math.cos(a) * l * 0.5 + 6, sy + Math.sin(a) * l * 0.5, sx + Math.cos(a) * l, sy + Math.sin(a) * l);
      c.stroke();
    }
    // splash dirt along the bottom
    const g = c.createLinearGradient(0, y + h * 0.66, 0, y + h);
    g.addColorStop(0, 'rgba(90,76,50,0)');
    g.addColorStop(1, 'rgba(90,76,50,0.2)');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
    for (let i = 0; i < 700; i++) {
      c.fillStyle = `rgba(70,60,45,${random() * 0.16})`;
      c.fillRect(x + random() * w, y + h - random() * random() * h, 1 + random() * 2.5, 1 + random() * 2.5);
    }
    c.restore();
  };

  // ---------------- POOL RULES ----------------
  {
    const R = SIGN_RECTS.rules;
    const [x, y, w, h] = R;
    enamel(R, '#e9e5d8');
    c.strokeStyle = '#17263f';
    c.lineWidth = 22;
    roundRect(c, x + 24, y + 24, w - 48, h - 48, 34);
    c.stroke();
    c.strokeStyle = '#a3190f';
    c.lineWidth = 7;
    roundRect(c, x + 52, y + 52, w - 104, h - 104, 18);
    c.stroke();
    drawText(c, 'POOL RULES', x + w / 2, y + 108, 156, { color: '#a8180f', weight: 0.17, align: 'center', tracking: 11, maxWidth: w - 200 });
    c.fillStyle = '#17263f';
    c.fillRect(x + 130, y + 308, w - 260, 10);
    ['NO SHOOTING', 'NO CRAFTING', 'NO CAMPING', 'NO MINING', 'NO DIVING'].forEach((rule, i) => {
      const ly = y + 378 + i * 137;
      drawText(c, `${i + 1}.`, x + 190, ly, 92, { color: '#a8180f', weight: 0.15, align: 'center' });
      drawText(c, rule, x + 295, ly, 92, { color: '#15171c', weight: 0.15, tracking: 11, maxWidth: w - 390 });
    });
    weather(R, {
      holes: [[x + 92, y + 92], [x + w - 92, y + 92], [x + 92, y + h - 92], [x + w - 92, y + h - 92], [x + w / 2, y + 56], [x + w / 2, y + h - 56]],
      edge: 46,
      scratches: 90,
    });
  }

  const placard = (key, bg, text, size = 92) => {
    const R = SIGN_RECTS[key];
    const [x, y, w, h] = R;
    enamel(R, bg);
    c.strokeStyle = '#e9e5d8';
    c.lineWidth = 7;
    roundRect(c, x + 12, y + 12, w - 24, h - 24, 16);
    c.stroke();
    drawText(c, text, x + w / 2, y + (h - size) / 2, size, { color: '#efeade', weight: 0.15, align: 'center', maxWidth: w - 70, tracking: 11 });
    weather(R, { holes: [[x + 36, y + h / 2], [x + w - 36, y + h / 2]], edge: 12, scratches: 14 });
  };
  placard('lockersBlue', '#15387f', 'LOCKERS', 84);
  placard('lockersRed', '#8f1c16', 'LOCKERS', 84);
  placard('showersBlue', '#15387f', 'SHOWERS', 84);
  placard('showersRed', '#8f1c16', 'SHOWERS', 84);
  placard('roofBlue', '#2c3236', 'ROOF ACCESS', 70);
  placard('deep', '#15387f', '1.6 M', 74);
  placard('shallow', '#15387f', '0.6 M', 74);
  placard('noDiving', '#8f1c16', 'NO DIVING', 72);

  // ---------------- pool clock face ----------------
  {
    const [x, y, w] = SIGN_RECTS.clock;
    const cx = x + w / 2;
    const cy = y + w / 2;
    enamel(SIGN_RECTS.clock, '#ece9df');
    c.strokeStyle = '#17191d';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      c.lineWidth = big ? 14 : 5;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (big ? 190 : 214), cy + Math.sin(a) * (big ? 190 : 214));
      c.lineTo(cx + Math.cos(a) * 232, cy + Math.sin(a) * 232);
      c.stroke();
    }
    ['12', '3', '6', '9'].forEach((label, i) => {
      const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
      drawText(c, label, cx + Math.cos(a) * 142, cy + Math.sin(a) * 142 - 27, 54, { color: '#17191d', align: 'center', weight: 0.16 });
    });
    const hand = (angle, length, width, col) => {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx - Math.cos(angle) * 28, cy - Math.sin(angle) * 28);
      c.lineTo(cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
      c.stroke();
      c.lineCap = 'butt';
    };
    hand(-Math.PI / 2 + ((4 + 20 / 60) / 12) * Math.PI * 2, 118, 18, '#17191d');
    hand(-Math.PI / 2 + (20 / 60) * Math.PI * 2, 180, 11, '#17191d');
    hand(-Math.PI / 2 + (42 / 60) * Math.PI * 2, 196, 5, '#a8180f');
    c.fillStyle = '#17191d';
    c.beginPath();
    c.arc(cx, cy, 15, 0, Math.PI * 2);
    c.fill();
  }

  for (let i = 0; i < LOCKER_NUMBERS; i++) {
    const [x, y, w, h] = SIGN_RECTS[`num${i + 1}`];
    c.fillStyle = '#e9e5d8';
    c.fillRect(x, y, w, h);
    c.strokeStyle = '#26282c';
    c.lineWidth = 4;
    roundRect(c, x + 6, y + 6, w - 12, h - 12, 8);
    c.stroke();
    drawText(c, String(i + 1), x + w / 2, y + 17, 48, { color: '#14161a', weight: 0.17, align: 'center', tracking: 12 });
  }

  const colorTexture = new THREE.CanvasTexture(color.el);
  colorTexture.colorSpace = THREE.SRGBColorSpace;
  colorTexture.anisotropy = 16;
  const dataTexture = new THREE.CanvasTexture(data.el);
  dataTexture.anisotropy = 8;
  return { color: colorTexture, data: dataTexture };
}

/** Rewrite a plane's 0..1 uv into a sign's rectangle of the atlas. */
export function signUv(geometry, key) {
  const [x, y, w, h] = SIGN_RECTS[key];
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x + uv.getX(i) * w) / SIZE, 1 - (y + (1 - uv.getY(i)) * h) / SIZE);
  }
  return geometry;
}

function canvas(fill) {
  const el = document.createElement('canvas');
  el.width = SIZE;
  el.height = SIZE;
  const ctx = el.getContext('2d');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return { el, ctx };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
