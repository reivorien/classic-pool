// Path-traced light bake for the fixed afternoon sun. Rays are traced against the
// arena's occluder boxes. Output per lightmap texel and per probe face: bounced
// sun and sky plus the hall lamps, with sky openness in alpha. A last pass marks
// which points in the air can see the sun, for the sun shafts and dust.
export const BAKE_WGSL = /* wgsl */ `
const PI = 3.14159265359;

struct Node { mn: vec3f, a: u32, mx: vec3f, count: u32 }
struct Box { mn: vec3f, pad0: u32, mx: vec3f, pad1: u32, albedo: vec3f, pad2: u32, accent: vec3f, pad3: u32, bands: vec4f, faces: array<vec4u, 6> }
struct Lamp { pos: vec3f, radius: f32, dir: vec3f, kind: u32, color: vec3f, pad0: u32, cone0: f32, cone1: f32, range: f32, pad1: u32 }
struct Sample { pos: vec3f, start: u32, nor: vec3f, size: u32 }
struct Params {
  sunDir: vec4f,
  sunE: vec4f,
  zenith: vec4f,
  mid: vec4f,
  horizon: vec4f,
  horizonSun: vec4f,
  ground: vec4f,
  halo: vec4f,
  floorBounce: vec4f,
  spare: vec4f,
  counts: vec4u,     // samples, lamps, rays, seed
  span: vec4u,       // first, count, boxes, probes
  gridOrigin: vec4f, // probe grid xyz, spacing
  gridDim: vec4u,
  sunOrigin: vec4f,  // sun volume xyz, spacing
  sunDim: vec4u,
}

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> boxes: array<Box>;
@group(0) @binding(3) var<storage, read> order: array<u32>;
@group(0) @binding(4) var<storage, read> lamps: array<Lamp>;
@group(0) @binding(5) var<storage, read> samples: array<Sample>;
// two slots per sample: direct sun (w = texel is outside geometry), direct lamps
@group(0) @binding(6) var<storage, read_write> direct: array<vec4f>;
@group(0) @binding(7) var<storage, read> prev: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> next: array<vec4f>;

var<private> rng: u32;
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rand() -> f32 { rng = pcg(rng); return f32(rng) * 2.3283064e-10; }
fn randDir() -> vec3f {
  let z = rand() * 2.0 - 1.0;
  let a = rand() * 2.0 * PI;
  let r = sqrt(max(0.0, 1.0 - z * z));
  return vec3f(r * cos(a), z, r * sin(a));
}

fn safeInv(d: vec3f) -> vec3f {
  let e = vec3f(1e-6);
  return 1.0 / select(d, e, abs(d) < e);
}
fn nodeEntry(i: u32, ro: vec3f, inv: vec3f, tmax: f32) -> f32 {
  let t0 = (nodes[i].mn - ro) * inv;
  let t1 = (nodes[i].mx - ro) * inv;
  let lo = min(t0, t1);
  let hi = max(t0, t1);
  let tn = max(max(lo.x, lo.y), max(lo.z, 0.0));
  let tf = min(min(hi.x, hi.y), min(hi.z, tmax));
  return select(1e30, tn, tf >= tn);
}

struct Hit { t: f32, box: i32, axis: u32, side: u32 }

fn trace(ro: vec3f, rd: vec3f, tmax: f32, anyHit: bool) -> Hit {
  var best = Hit(tmax, -1, 0u, 0u);
  let inv = safeInv(rd);
  var stack: array<u32, 40>;
  var sp = 0u;
  var node = 0u;
  if (nodeEntry(0u, ro, inv, tmax) >= 1e30) { return best; }
  loop {
    let count = nodes[node].count;
    let a = nodes[node].a;
    var descend = false;
    if (count > 0u) {
      for (var i = 0u; i < count; i++) {
        let bi = order[a + i];
        let t0 = (boxes[bi].mn - ro) * inv;
        let t1 = (boxes[bi].mx - ro) * inv;
        let lo = min(t0, t1);
        let hi = max(t0, t1);
        let tn = max(max(lo.x, lo.y), lo.z);
        let tf = min(min(hi.x, hi.y), hi.z);
        if (tf >= max(tn, 0.0) && tn < best.t) {
          if (tn > 0.0002) {
            var axis = 0u;
            if (lo.y >= lo.x && lo.y >= lo.z) { axis = 1u; } else if (lo.z >= lo.x && lo.z >= lo.y) { axis = 2u; }
            var side = 0u;
            if (rd[axis] > 0.0) { side = 1u; }
            best = Hit(tn, i32(bi), axis, side);
          } else if (tf > 0.004) {
            best = Hit(0.0002, i32(bi), 3u, 0u);
          }
          if (anyHit && best.box >= 0) { return best; }
        }
      }
    } else {
      let l = a;
      let r = a + 1u;
      let dl = nodeEntry(l, ro, inv, best.t);
      let dr = nodeEntry(r, ro, inv, best.t);
      if (dl < 1e30 && dr < 1e30) {
        if (dl <= dr) { node = l; stack[sp] = r; } else { node = r; stack[sp] = l; }
        sp++;
        descend = true;
      } else if (dl < 1e30) {
        node = l; descend = true;
      } else if (dr < 1e30) {
        node = r; descend = true;
      }
    }
    if (!descend) {
      if (sp == 0u) { break; }
      sp--;
      node = stack[sp];
    }
  }
  return best;
}

fn occluded(ro: vec3f, rd: vec3f, tmax: f32) -> bool { return trace(ro, rd, tmax, true).box >= 0; }

fn inside(p: vec3f) -> bool {
  var stack: array<u32, 40>;
  var sp = 0u;
  var node = 0u;
  loop {
    let n = nodes[node];
    if (all(p >= n.mn) && all(p <= n.mx)) {
      if (n.count > 0u) {
        for (var i = 0u; i < n.count; i++) {
          let b = order[n.a + i];
          if (all(p > boxes[b].mn + vec3f(0.001)) && all(p < boxes[b].mx - vec3f(0.001))) { return true; }
        }
      } else {
        stack[sp] = n.a + 1u; sp++;
        node = n.a;
        continue;
      }
    }
    if (sp == 0u) { break; }
    sp--;
    node = stack[sp];
  }
  return false;
}

// must match skyGradient() in sky.js, plus the average brightening from cloud
fn skyRadiance(d: vec3f) -> vec3f {
  let h = clamp(d.y, 0.0, 1.0);
  let flatD = normalize(d.xz + vec2f(1e-4, 0.0));
  let sd = P.sunDir.xyz;
  let toward = dot(flatD, normalize(sd.xz)) * 0.5 + 0.5;
  let low = mix(P.horizon.rgb, P.horizonSun.rgb, pow(toward, 3.0));
  let upper = mix(P.mid.rgb, P.zenith.rgb, smoothstep(0.16, 0.92, h));
  var col = mix(low, upper, pow(smoothstep(0.0, 0.44, h), 0.6));
  let c = max(dot(d, sd), 0.0);
  col += P.halo.rgb * (pow(c, 5.0) * 0.2 + pow(c, 40.0) * 0.42) * (1.0 - h * 0.5);
  col = mix(col, vec3f(0.95), 0.1 * smoothstep(0.02, 0.3, h));
  if (d.y < 0.0) {
    col = mix(low, P.ground.rgb, smoothstep(0.0, 0.09, -d.y));
  }
  return col;
}

fn boxAlbedo(bi: u32, q: vec3f, axis: u32) -> vec3f {
  let bands = boxes[bi].bands;
  if (axis == 1u || bands.x < 0.5) { return boxes[bi].albedo; }
  let y = q.y;
  var k = 0.0;
  if (bands.x < 1.5) {
    k = step(bands.y, y) * step(y, bands.z);
  } else if (bands.x < 2.5) {
    let period = max(bands.y, 0.01);
    let m = (y - bands.z) - period * floor((y - bands.z) / period);
    k = step(m, bands.w);
  } else {
    k = max(step(y, bands.y), step(bands.z, y) * step(y, bands.w));
  }
  return mix(boxes[bi].albedo, boxes[bi].accent, k);
}

// outgoing radiance of the surface that a gather ray hit
fn surfaceRadiance(hit: Hit, q: vec3f) -> vec3f {
  if (hit.axis > 2u) { return vec3f(0.0); }
  let bi = u32(hit.box);
  let face = hit.axis * 2u + hit.side;
  let albedo = boxAlbedo(bi, q, hit.axis);
  let fe = boxes[bi].faces[face];
  if (fe.y == 0u) {
    // unmapped surface (props): rough estimate from the open sky
    return albedo * (P.zenith.rgb * 0.45 + P.horizon.rgb * 0.15);
  }
  var uAxis = 0u;
  var vAxis = 1u;
  if (hit.axis == 0u) { uAxis = 2u; } else if (hit.axis == 1u) { vAxis = 2u; }
  let mn = boxes[bi].mn;
  let mx = boxes[bi].mx;
  let fu = clamp((q[uAxis] - mn[uAxis]) / (mx[uAxis] - mn[uAxis]), 0.0, 1.0);
  let fv = clamp((q[vAxis] - mn[vAxis]) / (mx[vAxis] - mn[vAxis]), 0.0, 1.0);
  let i = min(u32(fu * f32(fe.y - 2u) + 1.0), fe.y - 1u);
  let j = min(u32(fv * f32(fe.z - 2u) + 1.0), fe.z - 1u);
  let li = fe.x + j * fe.y + i;
  if (direct[li * 2u].w < 0.5) { return vec3f(0.0); }
  var sun = direct[li * 2u].rgb;
  // sunlit floors throw a warmer, stronger bounce into the halls
  if (hit.axis == 1u && hit.side == 0u) { sun *= P.floorBounce.rgb; }
  return albedo * (sun + direct[li * 2u + 1u].rgb + prev[li].rgb) / PI;
}

// unshadowed lamp irradiance without the surface cosine
fn lampPower(l: Lamp, p: vec3f, L: ptr<function, vec3f>) -> vec3f {
  var v = l.pos - p;
  let d = length(v);
  v = v / max(d, 1e-4);
  *L = v;
  if (d > l.range) { return vec3f(0.0); }
  let c = dot(-v, l.dir);
  var pattern = 1.0;
  if (l.kind == 0u) { pattern = max(c, 0.0); }
  else if (l.kind == 1u) { pattern = smoothstep(-0.2, 0.45, c) * (0.35 + 0.65 * max(c, 0.0)); }
  else if (l.kind == 2u) { pattern = smoothstep(l.cone0, l.cone1, c); }
  if (pattern <= 0.0) { return vec3f(0.0); }
  let x = d / l.range;
  let window = clamp(1.0 - x * x * x * x, 0.0, 1.0);
  return l.color * pattern * window * window / (d * d + l.radius * l.radius * 2.0);
}

fn lampVisibility(l: Lamp, p: vec3f, rays: u32) -> f32 {
  var seen = 0.0;
  for (var s = 0u; s < rays; s++) {
    let target_ = l.pos + randDir() * l.radius * select(1.0, 0.0, rays == 1u);
    let v = target_ - p;
    let d = length(v);
    if (!occluded(p, v / d, d - 0.01)) { seen += 1.0; }
  }
  return seen / f32(rays);
}

@compute @workgroup_size(64)
fn directPass(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.span.y) { return; }
  let idx = P.span.x + gid.x;
  rng = pcg(idx * 31u + 7u);
  let s = samples[idx];
  let valid = !inside(s.pos);
  var sun = vec3f(0.0);
  var lamp = vec3f(0.0);
  if (valid) {
    let sd = P.sunDir.xyz;
    let ndl = dot(s.nor, sd);
    if (ndl > 0.0) {
      var vis = 0.0;
      for (var j = 0u; j < 12u; j++) {
        if (!occluded(s.pos, normalize(sd + randDir() * 0.012), 90.0)) { vis += 1.0; }
      }
      sun = P.sunE.rgb * ndl * vis / 12.0;
    }
    for (var i = 0u; i < P.counts.y; i++) {
      let l = lamps[i];
      var L = vec3f(0.0);
      let power = lampPower(l, s.pos, &L);
      let nl = dot(s.nor, L);
      if (nl <= 0.0) { continue; }
      let e = power * nl;
      if (max(e.r, max(e.g, e.b)) < 0.0004) { continue; }
      lamp += e * lampVisibility(l, s.pos, 10u);
    }
  }
  direct[idx * 2u] = vec4f(sun, select(0.0, 1.0, valid));
  direct[idx * 2u + 1u] = vec4f(lamp, 0.0);
}

@compute @workgroup_size(64)
fn gatherPass(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.span.y) { return; }
  let idx = P.span.x + gid.x;
  rng = pcg(idx * 131u + P.counts.w * 9973u);
  let s = samples[idx];
  var acc = vec3f(0.0);
  var open = 0.0;
  if (direct[idx * 2u].w > 0.5) {
    let n = s.nor;
    var up = vec3f(0.0, 1.0, 0.0);
    if (abs(n.y) > 0.9) { up = vec3f(1.0, 0.0, 0.0); }
    let t = normalize(cross(up, n));
    let b = cross(n, t);
    let rays = P.counts.z;
    let ou = rand();
    let ov = rand();
    for (var r = 0u; r < rays; r++) {
      // stratified, cosine weighted
      let u1 = fract((f32(r) + ou) / f32(rays));
      let u2 = fract(f32(r) * 0.61803398875 + ov);
      let rr = sqrt(u1);
      let phi = 2.0 * PI * u2;
      let d = normalize(t * (rr * cos(phi)) + b * (rr * sin(phi)) + n * sqrt(max(0.0, 1.0 - u1)));
      let hit = trace(s.pos, d, 140.0, false);
      if (hit.box < 0) {
        acc += skyRadiance(d);
        if (d.y > -0.03) { open += 1.0; }
      } else {
        acc += surfaceRadiance(hit, s.pos + d * hit.t);
      }
    }
    open /= f32(rays);
  }
  next[idx] = vec4f(acc * (PI / f32(P.counts.z)), open);
}

// final = what the runtime adds: indirect plus direct lamp light
@compute @workgroup_size(64)
fn composePass(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.span.y) { return; }
  let idx = P.span.x + gid.x;
  next[idx] = vec4f(prev[idx].rgb + direct[idx * 2u + 1u].rgb, prev[idx].a);
}

// denoise inside each face rectangle and fill texels buried under other geometry
@compute @workgroup_size(64)
fn filterPass(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.span.y) { return; }
  let idx = P.span.x + gid.x;
  let s = samples[idx];
  let w = i32(s.size & 0xffffu);
  let h = i32(s.size >> 16u);
  let local = i32(idx - s.start);
  let x = local % w;
  let y = local / w;
  let valid = direct[idx * 2u].w > 0.5;
  var radius = 4;
  if (valid) { radius = 1; }
  var acc = vec4f(0.0);
  var total = 0.0;
  for (var dy = -radius; dy <= radius; dy++) {
    for (var dx = -radius; dx <= radius; dx++) {
      let nx = x + dx;
      let ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) { continue; }
      let ni = s.start + u32(ny * w + nx);
      if (direct[ni * 2u].w < 0.5) { continue; }
      let g = exp(-f32(dx * dx + dy * dy) / 1.5);
      acc += prev[ni] * g;
      total += g;
    }
  }
  if (total > 0.0) { next[idx] = acc / total; } else { next[idx] = prev[idx]; }
}

// ambient-cube probes on a regular grid, for props and anything without a lightmap;
// alpha is the sky openness, or -1 for a probe buried in geometry
@compute @workgroup_size(64)
fn probePass(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.span.y) { return; }
  let idx = P.span.x + gid.x;
  rng = pcg(idx * 977u + 3u);
  let dim = P.gridDim.xyz;
  let cell = vec3u(idx % dim.x, (idx / dim.x) % dim.y, idx / (dim.x * dim.y));
  let p = P.gridOrigin.xyz + vec3f(cell) * P.gridOrigin.w;
  let valid = !inside(p);
  var acc: array<vec3f, 6>;
  var open: array<f32, 6>;
  var weight: array<f32, 6>;
  var axes = array<vec3f, 6>(vec3f(1, 0, 0), vec3f(-1, 0, 0), vec3f(0, 1, 0), vec3f(0, -1, 0), vec3f(0, 0, 1), vec3f(0, 0, -1));
  if (valid) {
    let rays = P.counts.z;
    let ou = rand();
    let ov = rand() * 2.0 * PI;
    for (var r = 0u; r < rays; r++) {
      let z = 1.0 - 2.0 * (f32(r) + ou) / f32(rays);
      let phi = f32(r) * 2.39996323 + ov;
      let q = sqrt(max(0.0, 1.0 - z * z));
      let d = vec3f(q * cos(phi), z, q * sin(phi));
      var rad = vec3f(0.0);
      let hit = trace(p, d, 140.0, false);
      if (hit.box < 0) { rad = skyRadiance(d); } else { rad = surfaceRadiance(hit, p + d * hit.t); }
      for (var f = 0u; f < 6u; f++) {
        let w = dot(d, axes[f]);
        if (w <= 0.0) { continue; }
        acc[f] += rad * w;
        weight[f] += w;
        if (hit.box < 0 && d.y > -0.03) { open[f] += w; }
      }
    }
    // irradiance = integral of radiance * cosine
    for (var f = 0u; f < 6u; f++) {
      acc[f] *= 4.0 * PI / f32(rays);
      open[f] /= max(weight[f], 1e-4);
    }
    for (var i = 0u; i < P.counts.y; i++) {
      let l = lamps[i];
      var L = vec3f(0.0);
      let power = lampPower(l, p, &L);
      if (max(power.r, max(power.g, power.b)) < 0.0006) { continue; }
      let vis = lampVisibility(l, p, 3u);
      for (var f = 0u; f < 6u; f++) { acc[f] += power * max(dot(axes[f], L), 0.0) * vis; }
    }
  }
  for (var f = 0u; f < 6u; f++) {
    next[idx * 6u + f] = vec4f(acc[f], select(-1.0, open[f], valid));
  }
}

// fraction of the sun seen from points in the air, four voxels per invocation
@compute @workgroup_size(64)
fn sunPass(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.span.y) { return; }
  let idx = P.span.x + gid.x;
  rng = pcg(idx * 613u + 11u);
  let dim = P.sunDim.xyz;
  var out = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let v = idx * 4u + k;
    if (v >= dim.x * dim.y * dim.z) { continue; }
    let cell = vec3u(v % dim.x, (v / dim.x) % dim.y, v / (dim.x * dim.y));
    let centre = P.sunOrigin.xyz + vec3f(cell) * P.sunOrigin.w;
    var seen = 0.0;
    for (var r = 0u; r < 6u; r++) {
      let p = centre + (vec3f(rand(), rand(), rand()) - 0.5) * P.sunOrigin.w * 0.7;
      if (inside(p)) { continue; }
      if (!occluded(p, normalize(P.sunDir.xyz + randDir() * 0.01), 90.0)) { seen += 1.0; }
    }
    out[k] = seen / 6.0;
  }
  next[idx] = out;
}
`;
