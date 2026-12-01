// A small single-stroke sign-writer's alphabet as SVG path data, so no font
// files are involved anywhere. Glyph box: cap height 60 units.
const G = {
  A: [40, 'M2,60 L20,0 L38,60 M9.2,39 L30.8,39'],
  B: [38, 'M4,0 L4,60 M4,0 L21,0 C39,0 39,29 21,29 L4,29 M21,29 C42,29 42,60 21,60 L4,60'],
  C: [40, 'M37,11 C32.5,3.5 27.5,0 21,0 C9,0 3,12 3,30 C3,48 9,60 21,60 C27.5,60 32.5,56.5 37,49'],
  D: [40, 'M4,0 L4,60 L17,60 C31,60 37,47 37,30 C37,13 31,0 17,0 L4,0'],
  E: [36, 'M33,0 L4,0 L4,60 L33,60 M4,29 L28,29'],
  F: [35, 'M33,0 L4,0 L4,60 M4,29 L28,29'],
  G: [41, 'M37,11 C32.5,3.5 27.5,0 21,0 C9,0 3,12 3,30 C3,48 9,60 21,60 C31,60 37.5,54 37.5,44 L37.5,33 L23,33'],
  H: [40, 'M4,0 L4,60 M36,0 L36,60 M4,29 L36,29'],
  I: [10, 'M5,0 L5,60'],
  J: [32, 'M28,0 L28,43 C28,54 23,60 15,60 C8,60 4,55 3,47'],
  K: [38, 'M4,0 L4,60 M35,0 L4,36 M15,25 L36,60'],
  L: [34, 'M4,0 L4,60 L32,60'],
  M: [46, 'M4,60 L4,0 L23,40 L42,0 L42,60'],
  N: [40, 'M4,60 L4,0 L36,60 L36,0'],
  O: [42, 'M21,0 C9,0 3,12 3,30 C3,48 9,60 21,60 C33,60 39,48 39,30 C39,12 33,0 21,0 Z'],
  P: [38, 'M4,60 L4,0 L22,0 C41,0 41,33 22,33 L4,33'],
  Q: [43, 'M21,0 C9,0 3,12 3,30 C3,48 9,60 21,60 C33,60 39,48 39,30 C39,12 33,0 21,0 Z M25,43 L41,62'],
  R: [39, 'M4,60 L4,0 L22,0 C39,0 39,31 22,31 L4,31 M21,31 L36,60'],
  S: [38, 'M33.5,9 C30.5,3 25.5,0 19,0 C10,0 5,6 5,14.5 C5,33 35,26 35,45 C35,54 29,60 20,60 C12,60 6.5,56.5 3,50'],
  T: [38, 'M2,0 L36,0 M19,0 L19,60'],
  U: [40, 'M4,0 L4,41 C4,53 10,60 20,60 C30,60 36,53 36,41 L36,0'],
  V: [40, 'M2,0 L20,60 L38,0'],
  W: [54, 'M2,0 L14,60 L27,14 L40,60 L52,0'],
  X: [40, 'M4,0 L36,60 M36,0 L4,60'],
  Y: [40, 'M2,0 L20,30 L38,0 M20,30 L20,60'],
  Z: [39, 'M4,0 L35,0 L4,60 L36,60'],
  0: [40, 'M20,0 C9,0 4,12 4,30 C4,48 9,60 20,60 C31,60 36,48 36,30 C36,12 31,0 20,0 Z'],
  1: [28, 'M6,12 L20,0 L20,60'],
  2: [39, 'M5,15 C5,6 11,0 20,0 C29,0 35,6 35,15 C35,29 10,42 4,60 L36,60'],
  3: [39, 'M5,8 C9,2.5 14,0 19,0 C28,0 33,5.5 33,14 C33,23 26,29 15,29 C28,29 36,35 36,45 C36,54 29,60 19,60 C12,60 7,57 3.5,51'],
  4: [41, 'M28,60 L28,0 L3,43 L38,43'],
  5: [39, 'M33,0 L8,0 L6,28 C10,24.5 15,23 20,23 C30,23 36,30.5 36,41 C36,53 29,60 19,60 C12,60 7,57 4,52'],
  6: [39, 'M32,5 C29,1.5 25.5,0 21,0 C9,0 4,15 4,35 C4,52 11,60 21,60 C30,60 36,52 36,42 C36,32 30,25 21,25 C13,25 6,30 4,39'],
  7: [37, 'M3,0 L35,0 L13,60'],
  8: [40, 'M20,0 C11,0 6,6 6,14 C6,22 12,28 20,28 C28,28 34,22 34,14 C34,6 29,0 20,0 Z M20,28 C10,28 4,35 4,44 C4,53 10,60 20,60 C30,60 36,53 36,44 C36,35 30,28 20,28 Z'],
  9: [39, 'M7,55 C10,58.5 13.5,60 18,60 C30,60 35,45 35,25 C35,8 28,0 18,0 C9,0 3,8 3,18 C3,28 9,35 18,35 C26,35 33,30 35,21'],
  '.': [12, 'M5.5,58 L5.5,58.4'],
  '·': [14, 'M7,30 L7,30.4'],
  '-': [28, 'M4,30 L24,30'],
  '→': [50, 'M3,30 L46,30 M31,15 L46,30 L31,45'],
  '←': [50, 'M47,30 L4,30 M19,15 L4,30 L19,45'],
  ' ': [20, ''],
};

export function textWidth(text, cap, tracking = 9) {
  let w = 0;
  for (const ch of text) w += (G[ch]?.[0] ?? 20) + tracking;
  return ((w - tracking) * cap) / 60;
}

/** Draw text with its cap top at (x, y). `weight` is stroke width relative to cap height. */
export function drawText(ctx, text, x, y, cap, { color = '#111', weight = 0.14, align = 'left', tracking = 9, maxWidth = Infinity } = {}) {
  const width = textWidth(text, cap, tracking);
  const squeeze = Math.min(1, maxWidth / width);
  let cursor = align === 'center' ? x - (width * squeeze) / 2 : align === 'right' ? x - width * squeeze : x;
  const s = cap / 60;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 2.4;
  for (const ch of text) {
    const glyph = G[ch] ?? G[' '];
    if (glyph[1]) {
      ctx.save();
      ctx.translate(cursor, y);
      ctx.scale(s * squeeze, s);
      ctx.lineWidth = weight * 60;
      if (ch === '.' || ch === '·') {
        ctx.lineCap = 'round';
        ctx.lineWidth = weight * 78;
      }
      ctx.stroke(new Path2D(glyph[1]));
      ctx.restore();
    }
    cursor += (glyph[0] + tracking) * s * squeeze;
  }
  ctx.restore();
  return width * squeeze;
}
