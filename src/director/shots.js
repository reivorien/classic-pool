// The five signature compositions, all under the one afternoon sun. `from`/`to`
// are the director moves; `still` is the representative frame used by ?cam= and
// the visual check. `lens` gives a close shot shallow depth of field: the point
// held sharp, how far from it things go fully soft, and the size of the blur.

export const SHOTS = {
  hero: {
    title: 'Hero Wide',
    fov: 55,
    vignette: 0.24,
    // just past the end walls, so the pool leads straight to the sign
    still: { position: [0.98, 1.58, 5.85], target: [-0.22, 0.56, -5.0] },
    from: { position: [1.1, 1.58, 6.2], target: [-0.18, 0.58, -5.0] },
    to: { position: [0.72, 1.66, 4.65], target: [-0.14, 0.6, -7.0] },
  },
  corridor: {
    title: 'Corridor Spill',
    fov: 61,
    // exposed for the courtyard: the hall stays deep and cool around the opening
    exposure: 1.1,
    vignette: 0.3,
    lens: { point: [5.2, 1.2, -1.0], range: 26, radius: 0.8 },
    still: { position: [8.84, 1.5, -1.02], target: [1.0, 0.84, -0.92] },
    from: { position: [9.3, 1.58, -1.1], target: [1.0, 0.93, -0.95] },
    to: { position: [7.35, 1.46, -0.96], target: [0.0, 0.7, -0.9] },
  },
  waterline: {
    title: 'Waterline Macro',
    fov: 48,
    exposure: 0.86,
    vignette: 0.28,
    // the sunlit east ladder, whole, with the red wing glowing behind it
    lens: { point: [2.55, -0.04, -3.55], range: 3.8, radius: 2.6 },
    still: { position: [1.14, 0.24, -2.26], target: [3.1, -0.11, -4.02] },
    from: { position: [0.78, 0.35, -1.76], target: [3.05, -0.15, -3.95] },
    to: { position: [1.34, 0.2, -2.46], target: [3.14, -0.1, -4.08] },
  },
  submerged: {
    title: 'Submerged',
    fov: 78,
    vignette: 0.34,
    still: { position: [2.84, -1.46, 0.72], target: [0.55, -0.34, -0.1] },
    from: { position: [2.88, -1.55, -0.4], target: [0.5, -0.74, -0.5] },
    to: { position: [2.7, -1.3, 1.3], target: [0.45, -0.24, 0.05] },
  },
  rooftop: {
    title: 'Rooftop Overlook',
    fov: 55,
    // high and back enough to take in the wading pool in the south-east
    still: { position: [3.6, 9.6, 19.2], target: [0.0, 0.3, 1.2] },
    from: { position: [-6.2, 8.9, 18.6], target: [0.5, 0.3, 1.0] },
    to: { position: [6.6, 10.2, 18.4], target: [-0.4, 0.3, 0.4] },
  },
};

export const SHOT_ORDER = ['hero', 'corridor', 'waterline', 'submerged', 'rooftop'];
