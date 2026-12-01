// Every light fixture in the arena. Fixtures are drawn by props.js. By day only
// the recessed hall panels are lit (`lit`), and only those enter the light bake;
// bulkheads, floodlights, marker lamps and pool lamps are switched off.
import { POOL, WADE, OPENINGS } from '../config.js';

export const WARM = [1.0, 0.82, 0.6];
export const NEUTRAL = [1.0, 0.92, 0.8];
export const DAYLIGHT = [0.9, 0.94, 1.0]; // hall fluorescents
export const COOL = [0.82, 0.9, 1.0];
export const RED = [0.55, 0.03, 0.02];
export const AQUA = [0.55, 0.85, 0.9];

export function createLamps() {
  const lamps = [];
  const add = (o) => lamps.push({ radius: 0.08, type: 'hemi', cone: [0.5, 0.8], range: 12, visible: true, lit: false, ...o });

  // recessed ceiling panels down the halls and the back passage
  for (const s of [-1, 1]) {
    for (const z of [-9.4, -7.4, -4.4, -1.65, 2.05, 5.2]) {
      add({ id: 'panel', pos: [s * 6.35, 2.875, z], dir: [0, -1, 0], color: DAYLIGHT, intensity: 3.4, type: 'panel', lit: true, radius: 0.28, size: [0.34, 1.05] });
    }
    for (const z of [-4.35, -1.0, 2.05, 5.85]) {
      add({ id: 'bay', pos: [s * 8.55, 2.875, z], dir: [0, -1, 0], color: DAYLIGHT, intensity: 1.9, type: 'panel', lit: true, radius: 0.18, size: [0.62, 0.24] });
    }
    add({ id: 'passage', pos: [s * 8.2, 2.875, -12.5], dir: [0, -1, 0], color: DAYLIGHT, intensity: 2.6, type: 'panel', lit: true, radius: 0.2, size: [0.9, 0.28] });
    add({ id: 'passage', pos: [s * 3.0, 2.875, -12.5], dir: [0, -1, 0], color: s > 0 ? [1.0, 0.82, 0.72] : [0.82, 0.9, 1.0], intensity: 7.5, type: 'panel', lit: true, radius: 0.2, size: [0.9, 0.28] });
  }

  // diffuser spill: a faint glow back onto the ceiling around every panel
  for (const l of lamps.filter((m) => m.type === 'panel')) {
    add({ id: 'spill', pos: [l.pos[0], 2.55, l.pos[2]], dir: [0, 1, 0], color: l.color, intensity: l.intensity * 0.3, type: 'omni', lit: true, radius: 0.25, range: 5, visible: false });
  }

  // warm bulkheads on the facades, between the archways
  const between = [(OPENINGS[0][1] + OPENINGS[1][0]) / 2, (OPENINGS[1][1] + OPENINGS[2][0]) / 2];
  for (const s of [-1, 1]) {
    for (const z of between) add({ id: 'bulkhead', pos: [s * 4.9, 2.16, z], dir: [-s, -0.25, 0], color: WARM, intensity: 1.7, type: 'hemi', radius: 0.09 });
    add({ id: 'bulkhead', pos: [s * 4.9, 2.16, 7.1], dir: [-s, -0.25, 0], color: s > 0 ? WARM : NEUTRAL, intensity: 1.2, type: 'hemi', radius: 0.09 });
    // lamps flanking the passage mouths
    add({ id: 'bulkhead', pos: [s * 4.8, 2.74, -10.92], dir: [0, -0.35, 1], color: NEUTRAL, intensity: 1.5, type: 'hemi', radius: 0.09 });
    // red passage markers deep behind the sign wall
    add({ id: 'beacon', pos: [s * 4.55, 2.25, -13.58], dir: [0, -0.2, 1], color: s > 0 ? RED : [0.1, 0.3, 1.0], intensity: 0.5, type: 'hemi', radius: 0.07 });
  }

  // the picture light over the rules sign
  add({ id: 'signlamp', pos: [0, 2.82, -10.68], dir: [0, -0.9, -0.55], color: [1.0, 0.8, 0.52], intensity: 1.5, type: 'spot', cone: [0.35, 0.82], radius: 0.16, range: 5 });

  // floodlights on the roof edges: two bright pools on the deck, as in Night Pool
  add({ id: 'flood', pos: [-4.62, 3.9, -2.6], dir: norm([2.0, -3.7, -0.2]), color: COOL, intensity: 62, type: 'spot', cone: [0.85, 0.935], radius: 0.1, range: 11 });
  add({ id: 'flood', pos: [4.62, 3.9, -6.1], dir: norm([-1.7, -3.7, -0.5]), color: COOL, intensity: 44, type: 'spot', cone: [0.85, 0.94], radius: 0.1, range: 11 });
  add({ id: 'flood', pos: [-4.62, 3.9, 5.0], dir: norm([1.5, -3.8, 0.5]), color: COOL, intensity: 30, type: 'spot', cone: [0.86, 0.945], radius: 0.1, range: 10 });

  // low amber step lights on the terrace walls
  for (const [x, z, dz] of [[-3.55, 6.32, -1], [-1.35, 6.32, -1], [3.5, 6.32, -1], [-3.6, 6.98, 1], [3.5, 6.98, 1]]) {
    add({ id: 'step', pos: [x, 0.34, z], dir: [0, -0.45, dz], color: WARM, intensity: 0.32, type: 'hemi', radius: 0.05, range: 4 });
  }
  for (const z of [8.4, 10.2]) add({ id: 'step', pos: [-1.62, 0.34, z], dir: [1, -0.45, 0], color: WARM, intensity: 0.3, type: 'hemi', radius: 0.05, range: 4 });
  for (const s of [-1, 1]) add({ id: 'step', pos: [s * 4.97, 0.34, 11.6], dir: [-s, -0.45, 0], color: s > 0 ? RED : WARM, intensity: 0.34, type: 'hemi', radius: 0.05, range: 4 });
  // amber over the walkway doors and the terrace
  for (const s of [-1, 1]) {
    add({ id: 'bulkhead', pos: [s * 10.05, 2.5, 5.9], dir: [s, -0.35, 0], color: WARM, intensity: 1.2, radius: 0.09, range: 7 });
    add({ id: 'bulkhead', pos: [s * 7.6, 2.45, 8.07], dir: [0, -0.35, 1], color: WARM, intensity: 1.5, radius: 0.09, range: 9 });
    add({ id: 'beacon', pos: [s * 10.8, 1.32, 13.7], dir: [-s * 0.5, 0.2, -1], color: RED, intensity: 0.5, type: 'omni', radius: 0.07, range: 6 });
  }

  // red lamps perched on the perimeter posts
  for (const s of [-1, 1]) {
    for (const z of [-13.88, -5.95, 1.98, 9.91, 13.88]) add({ id: 'post', pos: [s * 10.93, 4.86, z], dir: [0, 1, 0], color: RED, intensity: 0.55, type: 'omni', radius: 0.08, range: 8 });
  }
  for (const x of [-3.65, 3.65]) add({ id: 'post', pos: [x, 4.86, -13.89], dir: [0, 1, 0], color: RED, intensity: 0.55, type: 'omni', radius: 0.08, range: 8 });

  // underwater fixtures, flush in the basin walls
  const under = (pos, dir, intensity = 8) => add({ id: 'pool', pos, dir, color: AQUA, intensity, type: 'hemi', radius: 0.12, range: 11, underwater: true });
  for (const z of [-3.35, 0.15]) under([POOL.x0 + 0.03, -0.82, z], [1, 0, 0]);
  // set clear of the east ladder
  for (const z of [-2.35, 0.35]) under([POOL.x1 - 0.03, -0.82, z], [-1, 0, 0]);
  under([(POOL.x0 + POOL.x1) / 2, -0.66, POOL.z0 + 0.03], [0, 0, 1], 6);
  under([(WADE.x0 + WADE.x1) / 2, -0.34, WADE.z0 + 0.03], [0, 0, 1], 2.4);
  under([(WADE.x0 + WADE.x1) / 2, -0.34, WADE.z1 - 0.03], [0, 0, -1], 1.6);

  return lamps;
}

function norm(v) {
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
}
