// Director mode: a short film over the five signature compositions under one
// afternoon sun. Everything is a pure function of film time, so live playback
// and the offline renderer match.
import * as THREE from 'three/webgpu';
import { SHOTS } from './shots.js';

const v = (a) => new THREE.Vector3(...a);

// one extra move closes the film: a crane that rises off the water
const FINALE = {
  title: 'Classic Pool',
  fov: 50,
  from: { position: [1.2, 0.78, 5.6], target: [0.1, 0.35, -5.5] },
  via: { position: [1.1, 2.0, 7.9], target: [0.0, 0.6, -6.0] },
  to: { position: [0.7, 5.9, 12.4], target: [-0.1, 1.1, -7.5] },
};

export const TIMELINE = [
  { id: 'hero', shot: SHOTS.hero, seconds: 8.0 },
  { id: 'corridor', shot: SHOTS.corridor, seconds: 8.0 },
  { id: 'waterline', shot: SHOTS.waterline, seconds: 7.5 },
  { id: 'submerged', shot: SHOTS.submerged, seconds: 8.0 },
  { id: 'rooftop', shot: SHOTS.rooftop, seconds: 8.0 },
  { id: 'finale', shot: FINALE, seconds: 7.5 },
];

let start = 0;
for (const segment of TIMELINE) {
  segment.start = start;
  start += segment.seconds;
}
export const DURATION = start;
const FADE = 0.42;

/** Weighted dolly easing: eases in and out but never quite stops moving. */
const ease = (x) => {
  const s = x * x * (3 - 2 * x);
  return x * 0.42 + s * 0.58;
};

function path(from, via, to, k, out) {
  if (!via) return out.lerpVectors(v(from), v(to), k);
  const a = v(from).lerp(v(via), k);
  const b = v(via).lerp(v(to), k);
  return out.lerpVectors(a, b, k);
}

export function segmentAt(seconds) {
  const t = ((seconds % DURATION) + DURATION) % DURATION;
  return TIMELINE.find((s) => t < s.start + s.seconds) || TIMELINE[TIMELINE.length - 1];
}

/** Camera and lighting state at `seconds` into the film. */
export function evaluate(seconds, out = { position: new THREE.Vector3(), target: new THREE.Vector3() }) {
  const t = ((seconds % DURATION) + DURATION) % DURATION;
  const segment = segmentAt(t);
  const local = t - segment.start;
  const x = THREE.MathUtils.clamp(local / segment.seconds, 0, 1);
  const k = ease(x);
  const { shot } = segment;
  path(shot.from.position, shot.via?.position, shot.to.position, k, out.position);
  path(shot.from.target, shot.via?.target, shot.to.target, k, out.target);
  // a breath of operator weight, far below anything that reads as shake
  out.position.x += Math.sin(t * 0.83 + segment.start) * 0.0035;
  out.position.y += Math.sin(t * 1.17 + segment.start * 2.1) * 0.0022;
  out.fov = shot.fov;
  out.exposure = segment.id === 'corridor' ? THREE.MathUtils.lerp(shot.exposure, 1.0, THREE.MathUtils.smoothstep(x, 0.62, 1.0)) : shot.exposure ?? 1;
  // dip through black between shots
  const first = segment === TIMELINE[0];
  const last = segment === TIMELINE[TIMELINE.length - 1];
  // the film opens on the hero frame at full brightness: no fade from black there
  const fadeIn = first ? 1 : THREE.MathUtils.smoothstep(local, 0, FADE);
  const fadeOut = THREE.MathUtils.smoothstep(segment.seconds - local, 0, last ? 1.3 : FADE);
  out.fade = fadeIn * fadeOut;
  out.id = segment.id;
  out.title = shot.title;
  out.vignette = shot.vignette ?? 0.14;
  out.lens = lensFor(shot, out.position);
  return out;
}

/** The lens for a shot seen from `position`: sharp-plane distance, range, blur. */
export function lensFor(shot, position) {
  if (!shot?.lens) return null;
  return { focus: position.distanceTo(v(shot.lens.point)), range: shot.lens.range, radius: shot.lens.radius };
}
