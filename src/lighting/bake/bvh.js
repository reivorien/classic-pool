// Bounding-volume hierarchy over the occluder boxes (median split, 4 per leaf),
// packed for the compute shader: node = min.xyz, a | max.xyz, count.
export function buildBVH(boxes) {
  const order = boxes.map((_, i) => i);
  const nodes = [];
  const bounds = (from, to) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      const b = boxes[order[i]];
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], b.min[a]);
        max[a] = Math.max(max[a], b.max[a]);
      }
    }
    return { min, max };
  };
  const build = (index, from, to) => {
    const { min, max } = bounds(from, to);
    if (to - from <= 3) {
      nodes[index] = { min, max, a: from, count: to - from };
      return;
    }
    // surface-area heuristic over a few candidate splits on every axis
    const area = (b) => {
      const d = [0, 1, 2].map((a) => Math.max(0, b.max[a] - b.min[a]));
      return d[0] * d[1] + d[1] * d[2] + d[2] * d[0];
    };
    let best = null;
    for (let axis = 0; axis < 3; axis++) {
      const slice = order.slice(from, to).sort((p, q) => boxes[p].min[axis] + boxes[p].max[axis] - boxes[q].min[axis] - boxes[q].max[axis]);
      for (let i = from, k = 0; k < slice.length; i++, k++) order[i] = slice[k];
      for (let s = 1; s < 12; s++) {
        const mid = from + Math.round(((to - from) * s) / 12);
        if (mid <= from || mid >= to) continue;
        const cost = area(bounds(from, mid)) * (mid - from) + area(bounds(mid, to)) * (to - mid);
        if (!best || cost < best.cost) best = { cost, axis, mid, slice };
      }
    }
    for (let i = from, k = 0; k < best.slice.length; i++, k++) order[i] = best.slice[k];
    const left = nodes.length;
    nodes.push(null, null);
    nodes[index] = { min, max, a: left, count: 0 };
    build(left, from, best.mid);
    build(left + 1, best.mid, to);
  };
  nodes.push(null);
  build(0, 0, boxes.length);

  const data = new ArrayBuffer(nodes.length * 32);
  const f = new Float32Array(data);
  const u = new Uint32Array(data);
  nodes.forEach((n, i) => {
    f.set(n.min, i * 8);
    u[i * 8 + 3] = n.a;
    f.set(n.max, i * 8 + 4);
    u[i * 8 + 7] = n.count;
  });
  return { nodes: data, order: new Uint32Array(order), count: nodes.length };
}
