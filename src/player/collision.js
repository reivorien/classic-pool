// Axis-aligned collision world with a coarse horizontal grid.
const CELL = 1.5;

export class CollisionWorld {
  constructor(boxes) {
    this.boxes = boxes;
    this.grid = new Map();
    boxes.forEach((b, index) => {
      for (let x = Math.floor(b.min[0] / CELL); x <= Math.floor(b.max[0] / CELL); x++) {
        for (let z = Math.floor(b.min[2] / CELL); z <= Math.floor(b.max[2] / CELL); z++) {
          const key = x * 1000 + z;
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key).push(index);
        }
      }
    });
  }

  /** Boxes overlapping the given bounds (strictly). */
  query(minX, minY, minZ, maxX, maxY, maxZ) {
    const out = [];
    const seen = new Set();
    for (let x = Math.floor(minX / CELL); x <= Math.floor(maxX / CELL); x++) {
      for (let z = Math.floor(minZ / CELL); z <= Math.floor(maxZ / CELL); z++) {
        for (const i of this.grid.get(x * 1000 + z) || []) {
          if (seen.has(i)) continue;
          seen.add(i);
          const b = this.boxes[i];
          if (b.max[0] > minX && b.min[0] < maxX && b.max[1] > minY && b.min[1] < maxY && b.max[2] > minZ && b.min[2] < maxZ) out.push(b);
        }
      }
    }
    return out;
  }

  /** Is a body of the given radius and height free at feet position (x, y, z)? */
  free(x, y, z, radius, height) {
    return this.query(x - radius, y + 0.002, z - radius, x + radius, y + height, z + radius).length === 0;
  }

  /** Highest walkable surface under the body footprint, not above `from`. */
  ground(x, z, from, radius, reach = 6) {
    let top = -Infinity;
    let surface = null;
    for (const b of this.query(x - radius, from - reach, z - radius, x + radius, from + 0.001, z + radius)) {
      if (b.max[1] <= from + 0.001 && b.max[1] > top) {
        top = b.max[1];
        surface = b.surface;
      }
    }
    return { height: top, surface };
  }
}
