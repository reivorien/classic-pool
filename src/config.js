// Arena dimensions in metres. +X east (red wing), -X west (blue wing),
// -Z north (POOL RULES wall), +Z south (near terrace). Deck surface is y = 0.

export const DECK_Y = 0;
export const CEIL_Y = 2.9; // underside of the wing roofs
export const ROOF_Y = 3.35; // roof walking surface
export const WATER_Y = -0.15;

export const FOOT = { x0: -11, x1: 11, z0: -14, z1: 14 };

// Main pool: offset toward the red side, wider deck on the blue side.
export const POOL = { x0: -1.75, x1: 3.05, z0: -5.4, z1: 3.4, floor: -1.75 };
// Wading pool / hot tub in the south-east of the near terrace.
export const WADE = { x0: 0.6, x1: 3.4, z0: 10.35, z1: 13.15, floor: -0.75 };

export const COPING = 0.32; // width of the coping ring around each basin
export const GRATE = 0.16; // slotted overflow drain outside the coping

// Ladder and rail poles where they pass through the water surface [x, z].
export const POLE_RADIUS = 0.026;
export const POLES = [
  [POOL.x0 + 0.149, 1.88], [POOL.x0 + 0.149, 2.42],
  [POOL.x1 - 0.149, -4.02], [POOL.x1 - 0.149, -3.48],
  [WADE.x1 - 0.183, 10.93], [WADE.x1 - 0.183, 11.37],
];

// Filtration: return jets [x, y, z, dirx, dirz] and skimmer mouths [x, z, dirx, dirz].
export const JETS = [
  [POOL.x0, -0.78, 0.55, 1, 0], [POOL.x0, -0.78, -2.55, 1, 0], [POOL.x1, -0.74, -1.35, -1, 0],
  [POOL.x1, -0.74, 1.75, -1, 0], [WADE.x0, -0.5, 11.75, 1, 0], [WADE.x1, -0.5, 12.3, -1, 0],
];
export const SKIMMERS = [[POOL.x1, 0.55, -1, 0], [POOL.x0, -4.55, 1, 0], [1.75, POOL.z1, 0, -1], [WADE.x0, 11.0, 1, 0]];

// The yellow raft: half width, half length and corner radius of its footprint.
export const RAFT = { halfW: 0.66, halfL: 0.93, round: 0.13 };

// Wings (mirrored in X). Values are |x|.
export const FACADE_IN = 5.0; // courtyard-facing face
export const FACADE_OUT = 5.35; // hall-facing face
export const OUTER_IN = 9.65;
export const OUTER_OUT = 10.0;
export const PERIM = 10.86; // inner face of the rooftop parapet

export const FAR_WALL_Z = -11.0; // courtyard face of the north wall
export const HALL_SOUTH_Z = 8.0; // outer face of the wing south end walls

// Facade archways, z ranges (same on both wings).
export const OPENINGS = [
  [-9.6, -7.4],
  [-2.2, 0.2],
  [3.9, 5.9],
];
export const OPENING_H = 2.45;

export const EYE_HEIGHT = 1.7;

// Linear-space albedos used by materials and by the light bake.
export const COLORS = {
  tileWhite: [0.74, 0.745, 0.72],
  deck: [0.62, 0.6, 0.555],
  blue: [0.016, 0.07, 0.3],
  red: [0.33, 0.028, 0.022],
  hallBlue: [0.15, 0.25, 0.4],
  hallRed: [0.38, 0.15, 0.115],
  passBlue: [0.025, 0.1, 0.36],
  passRed: [0.36, 0.055, 0.04],
  plaster: [0.72, 0.71, 0.67],
  concrete: [0.33, 0.32, 0.3],
  roof: [0.36, 0.355, 0.34],
  coping: [0.5, 0.465, 0.4],
  poolTile: [0.47, 0.74, 0.78],
  poolTrim: [0.012, 0.045, 0.16],
  locker: [0.68, 0.7, 0.71],
  timber: [0.33, 0.17, 0.075],
  steel: [0.56, 0.57, 0.58],
  darkMetal: [0.06, 0.065, 0.07],
};
