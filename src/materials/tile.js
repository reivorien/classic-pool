// Procedural glazed ceramic: per-tile tone, tilt and glaze ripple, rounded
// micro-bevels, recessed grout, chips and grime, all filtered by pixel footprint
// so distant tiling fades to its average instead of shimmering.
import {
  vec2, vec3, float, attribute, positionWorld, normalLocal, abs, step, select, floor, fract, max, min, length, fwidth, clamp, mix,
  smoothstep, normalize, texture, dot, sign, mod,
} from 'three/tsl';

export const hash22 = (p) => {
  const p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const q = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy));
};
export const hash12 = (p) => {
  const p3 = fract(vec3(p.x, p.y, p.x).mul(0.1031));
  const q = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
};

/** Dominant-axis planar frame for axis-aligned architecture. */
export function planarFrame() {
  const n = normalize(normalLocal);
  const an = abs(n);
  const isY = an.y.greaterThanEqual(an.x).and(an.y.greaterThanEqual(an.z));
  const isX = an.x.greaterThan(an.z);
  const p = positionWorld;
  const uv = select(isY, p.xz, select(isX, p.zy, p.xy));
  const T = select(isY, vec3(1, 0, 0), select(isX, vec3(0, 0, 1), vec3(1, 0, 0)));
  const B = select(isY, vec3(0, 0, 1), vec3(0, 1, 0));
  const axis = select(isY, float(1), select(isX, float(2), float(3)));
  return { n, uv, T, B, axis, up: select(isY, float(1), float(0)) };
}

/** Accent selection from the per-face band attribute (see layout.js). */
function bandMix(bands, y) {
  const stripe = step(bands.y, y).mul(step(y, bands.z));
  const alternate = step(mod(y.sub(bands.z), max(bands.y, 0.01)), bands.w);
  const dado = max(step(y, bands.y), step(bands.z, y).mul(step(y, bands.w)));
  return select(bands.x.lessThan(0.5), float(0), select(bands.x.lessThan(1.5), stripe, select(bands.x.lessThan(2.5), alternate, dado)));
}

/**
 * options: noise (texture), groutWidth, bevelWidth, bevelSlope, tilt, ripple,
 * pillow (cushion curve of the glaze), roughness, roughVary, toneVary,
 * grout (vec3), grime, chips
 */
export function tileSurface(options) {
  const {
    noise, frame = planarFrame(), tileSize = attribute('params', 'vec4').xy, groutWidth = 0.0045, bevelWidth = 0.0055, bevelSlope = 0.5,
    tilt = 0.016, ripple = 0.022, roughness = 0.12, roughVary = 0.05, toneVary = 0.09, grout = vec3(0.3, 0.29, 0.27), grime = 0.35,
    chips = true, baseColor = null, pillow = 0,
  } = options;
  const { uv, T, B, n, axis, up } = frame;
  const q = uv.div(tileSize);
  const id = floor(q);
  const local = fract(q).sub(0.5).mul(tileSize);
  const rnd = hash22(id.add(vec2(axis.mul(37.7), axis.mul(11.3))));
  const rnd2 = hash22(id.add(vec2(91.7, 13.9)).add(axis.mul(5.3)));

  // rounded-rectangle distance to the tile face (negative inside the tile)
  const radius = float(0.0045);
  const half = tileSize.mul(0.5).sub(groutWidth * 0.5);
  const d = abs(local).sub(half.sub(radius));
  const sdf = length(max(d, 0)).add(min(max(d.x, d.y), 0)).sub(radius);
  const footprint = max(length(fwidth(uv)), 1e-5);
  const coverage = float(1).sub(float(1).sub(float(groutWidth).div(tileSize.x)).mul(float(1).sub(float(groutWidth).div(tileSize.y))));
  const sharp = clamp(sdf.div(footprint).add(0.5), 0, 1);
  const far = smoothstep(groutWidth * 1.4, min(tileSize.x, tileSize.y).mul(0.6), footprint);
  const groutMask = mix(sharp, coverage, far);

  // bevel: the glaze rolls off toward the grout line
  const outward = select(
    max(d.x, d.y).greaterThan(0),
    normalize(max(d, 0).add(1e-6)),
    select(d.x.greaterThan(d.y), vec2(1, 0), vec2(0, 1))
  ).mul(sign(local));
  const edge = smoothstep(-bevelWidth, 0.0004, sdf).mul(float(1).sub(smoothstep(0.0004, groutWidth * 0.7, sdf)));
  const bevelFade = float(1).sub(smoothstep(bevelWidth * 0.6, bevelWidth * 3.2, footprint));
  const glaze = texture(noise, uv.mul(1.35).add(rnd.mul(0.71)));
  const glaze2 = texture(noise, uv.mul(1.35).add(rnd2.mul(0.53)).add(vec2(0.37, 0.61)));
  const lean = rnd.sub(0.5).mul(tilt).mul(float(1).sub(far.mul(0.8)));
  const waves = vec2(glaze.g.sub(0.5), glaze2.g.sub(0.5)).mul(ripple).mul(float(1).sub(far));
  // each fired tile is slightly domed, and its glaze lies unevenly
  const dome = local.div(tileSize).mul(pillow).mul(rnd2.x.mul(0.8).add(0.6)).mul(float(1).sub(far));
  const warble = vec2(texture(noise, uv.mul(0.47).add(rnd.mul(3.7))).g, texture(noise, uv.mul(0.47).add(rnd2.mul(2.9))).g).sub(0.5).mul(ripple * 0.9).mul(float(1).sub(far));
  const slope = outward.mul(edge.mul(bevelSlope).mul(bevelFade)).add(lean).add(waves.add(dome).add(warble).mul(float(1).sub(groutMask)));
  const normalW = normalize(n.add(T.mul(slope.x)).add(B.mul(slope.y)));

  // colour
  const bands = attribute('bands', 'vec4');
  const centreY = id.y.add(0.5).mul(tileSize.y);
  const accentK = bandMix(bands, centreY).mul(float(1).sub(up));
  const tint = baseColor || mix(attribute('color', 'vec3'), attribute('accent', 'vec3'), accentK);
  const fine = texture(noise, uv.mul(0.73)).a;
  const broad = texture(noise, uv.mul(0.057).add(vec2(axis.mul(0.31), 0.17)));
  const tone = float(1).add(rnd2.x.sub(0.5).mul(toneVary)).add(fine.sub(0.5).mul(0.025));
  const warmCool = mix(vec3(1.022, 1.0, 0.974), vec3(0.978, 0.998, 1.026), rnd2.y);
  const tileColor = tint.mul(tone).mul(warmCool);
  const groutTone = grout.mul(texture(noise, uv.mul(2.9)).g.mul(0.7).add(0.65));
  let albedo = mix(tileColor, groutTone, groutMask);

  // occasional chipped corners showing the biscuit underneath
  let chipMask = float(0);
  if (chips) {
    const corner = sign(hash22(id.add(7.7)).sub(0.5)).mul(half);
    const size = hash12(id.add(3.3)).mul(0.012).add(0.006);
    const jag = glaze.b.sub(0.5).mul(0.016);
    chipMask = step(0.985, hash12(id.add(axis.mul(19.1)))).mul(smoothstep(size, size.sub(0.002), length(local.sub(corner)).add(jag))).mul(float(1).sub(far));
    albedo = mix(albedo, vec3(0.36, 0.3, 0.24), chipMask.mul(0.8));
  }

  // grime: blotches, rising damp at the foot of walls and faint run-off streaks
  const wallness = float(1).sub(up);
  const foot = smoothstep(0.34, 0.0, positionWorld.y.add(broad.g.sub(0.5).mul(0.2))).mul(smoothstep(-0.02, 0.01, positionWorld.y)).mul(wallness);
  const streakN = texture(noise, vec2(uv.x.mul(1.9), uv.y.mul(0.11))).g;
  const streak = smoothstep(0.6, 0.82, streakN).mul(wallness);
  const blotch = smoothstep(0.5, 0.82, broad.r);
  const dirt = clamp(foot.mul(0.75).add(streak.mul(0.22)).add(blotch.mul(0.28)), 0, 1).mul(grime);
  albedo = albedo.mul(mix(vec3(1), vec3(0.72, 0.68, 0.58), dirt.mul(groutMask.mul(0.9).add(0.35))));

  const glazeRough = float(roughness).add(rnd.y.sub(0.5).mul(roughVary)).add(dirt.mul(0.16)).add(far.mul(0.055));
  const rough = mix(mix(glazeRough, float(0.82), groutMask), float(0.7), chipMask);

  return { albedo, roughness: clamp(rough, 0.03, 1), normalW, grout: groutMask, far, up, uv, frame, rnd };
}
