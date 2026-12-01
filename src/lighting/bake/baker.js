// Runs the compute-shader light bake once at start-up and returns half-float data
// for the lightmap atlas and the irradiance probe volume, plus the volume that
// records where the sun reaches into the air.
import { DataUtils } from 'three/webgpu';
import { BAKE_WGSL } from './bake.wgsl.js';
import { buildBVH } from './bvh.js';
import { DAY } from '../daylight.js';

export const PROBES = { origin: [-11.0, -1.9, -14.0], spacing: 0.5, dim: [45, 16, 57] };
/** Sun visibility on a 10 cm grid over the arena, from the deck to above the roofs. */
export const SUN_VOLUME = { origin: [-10.95, 0.05, -13.95], spacing: 0.1, dim: [220, 56, 280] };

const LAMP_KIND = { panel: 0, hemi: 1, spot: 2, omni: 3 };

export async function bakeLighting({ device, world, lamps, onProgress = () => {}, quality = 1 }) {
  const started = performance.now();
  const { samples, faces, atlas, occluders } = world;
  const bvh = buildBVH(occluders);

  // ---- pack scene data ----
  const boxData = new ArrayBuffer(occluders.length * 176);
  {
    const f = new Float32Array(boxData);
    const u = new Uint32Array(boxData);
    occluders.forEach((box, i) => {
      const o = i * 44;
      f.set(box.min, o);
      f.set(box.max, o + 4);
      f.set(box.albedo, o + 8);
      f.set(box.accent, o + 12);
      f.set(box.bands, o + 16);
      box.faces.forEach((rec, k) => {
        if (rec) u.set([rec.start, rec.rect.w, rec.rect.h, 1], o + 20 + k * 4);
      });
    });
  }
  const lampData = new ArrayBuffer(Math.max(1, lamps.length) * 64);
  {
    const f = new Float32Array(lampData);
    const u = new Uint32Array(lampData);
    lamps.forEach((l, i) => {
      const o = i * 16;
      f.set(l.pos, o);
      f[o + 3] = l.radius;
      f.set(l.dir, o + 4);
      u[o + 7] = LAMP_KIND[l.type];
      f.set(l.color.map((c) => c * l.intensity * DAY.lampLevel), o + 8);
      f[o + 12] = l.cone[0];
      f[o + 13] = l.cone[1];
      f[o + 14] = l.range;
    });
  }
  const sampleData = new ArrayBuffer(samples.count * 32);
  {
    const f = new Float32Array(sampleData);
    const u = new Uint32Array(sampleData);
    for (let i = 0; i < samples.count; i++) {
      const face = faces[samples.position[i * 4 + 3]];
      const o = i * 8;
      f[o] = samples.position[i * 4];
      f[o + 1] = samples.position[i * 4 + 1];
      f[o + 2] = samples.position[i * 4 + 2];
      u[o + 3] = face.start;
      f[o + 4] = samples.normal[i * 4];
      f[o + 5] = samples.normal[i * 4 + 1];
      f[o + 6] = samples.normal[i * 4 + 2];
      u[o + 7] = face.rect.w | (face.rect.h << 16);
    }
  }

  const PARAM_BYTES = 256;
  const params = new ArrayBuffer(PARAM_BYTES);
  const pf = new Float32Array(params);
  const pu = new Uint32Array(params);
  [
    DAY.sunDir.toArray(), DAY.sunColor.map((c) => c * DAY.sunIntensity), DAY.zenith, DAY.mid, DAY.horizon, DAY.horizonSun, DAY.ground, DAY.halo, DAY.floorBounce,
  ].forEach((v, i) => pf.set([v[0], v[1], v[2], 0], i * 4));
  const probeCount = PROBES.dim[0] * PROBES.dim[1] * PROBES.dim[2];
  const voxels = SUN_VOLUME.dim[0] * SUN_VOLUME.dim[1] * SUN_VOLUME.dim[2];
  pf.set([...PROBES.origin, PROBES.spacing], 48);
  pu.set([...PROBES.dim, 0], 52);
  pf.set([...SUN_VOLUME.origin, SUN_VOLUME.spacing], 56);
  pu.set([...SUN_VOLUME.dim, 0], 60);

  // ---- GPU resources ----
  const buffers = [];
  const makeBuffer = (size, usage, data) => {
    const buffer = device.createBuffer({ size: Math.max(256, Math.ceil(size / 4) * 4), usage });
    if (data) device.queue.writeBuffer(buffer, 0, data);
    buffers.push(buffer);
    return buffer;
  };
  const STORE = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
  const READABLE = STORE | GPUBufferUsage.COPY_SRC;
  const nodes = makeBuffer(bvh.nodes.byteLength, STORE, bvh.nodes);
  const boxes = makeBuffer(boxData.byteLength, STORE, boxData);
  const order = makeBuffer(bvh.order.byteLength, STORE, bvh.order);
  const lampBuffer = makeBuffer(lampData.byteLength, STORE, lampData);
  const sampleBuffer = makeBuffer(sampleData.byteLength, STORE, sampleData);
  const lightBytes = samples.count * 16;
  const direct = makeBuffer(lightBytes * 2, READABLE);
  const a = makeBuffer(lightBytes, READABLE);
  const c = makeBuffer(lightBytes, READABLE);
  const probeBytes = probeCount * 6 * 16;
  const probes = makeBuffer(probeBytes, READABLE);
  const sunBytes = Math.ceil(voxels / 4) * 16;
  const sunBuffer = makeBuffer(sunBytes, READABLE);
  const dummyA = makeBuffer(256, STORE);
  const dummyB = makeBuffer(256, STORE);
  const uniforms = makeBuffer(PARAM_BYTES, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);

  device.pushErrorScope('validation');
  const module = device.createShaderModule({ code: BAKE_WGSL, label: 'light bake' });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((m) => m.type === 'error');
  if (errors.length) throw new Error(`Light bake shader: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join('\n')}`);
  const entry = (binding, type) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } });
  const layout = device.createBindGroupLayout({
    entries: [
      entry(0, 'uniform'), entry(1, 'read-only-storage'), entry(2, 'read-only-storage'), entry(3, 'read-only-storage'),
      entry(4, 'read-only-storage'), entry(5, 'read-only-storage'), entry(6, 'storage'), entry(7, 'read-only-storage'), entry(8, 'storage'),
    ],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const names = ['directPass', 'gatherPass', 'composePass', 'filterPass', 'probePass', 'sunPass'];
  const pipelines = Object.fromEntries(
    await Promise.all(names.map(async (name) => [name, await device.createComputePipelineAsync({ layout: pipelineLayout, compute: { module, entryPoint: name } })]))
  );
  const bind = (prev, next) =>
    device.createBindGroup({
      layout,
      entries: [uniforms, nodes, boxes, order, lampBuffer, sampleBuffer, direct, prev, next].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });

  const gathers = [64, 96, 320].map((n) => Math.round(n * quality));
  const sunItems = Math.ceil(voxels / 4);
  const work = samples.count * (60 + gathers.reduce((s, r) => s + r, 0)) + probeCount * 300 + sunItems * 24;
  let done = 0;
  const run = async (name, group, total, chunk, rays, seed, cost) => {
    chunk = Math.max(64, Math.floor(chunk / 64) * 64);
    for (let first = 0; first < total; first += chunk) {
      const count = Math.min(chunk, total - first);
      pu.set([samples.count, lamps.length, rays, seed], 40);
      pu.set([first, count, occluders.length, probeCount], 44);
      device.queue.writeBuffer(uniforms, 0, params);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipelines[name]);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(count / 64));
      pass.end();
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      done += count * cost;
      onProgress(Math.min(0.97, done / work));
    }
  };

  // direct light, then bounces of gathering
  await run('directPass', bind(dummyA, dummyB), samples.count, 16384, 0, 0, 60);
  let from = a;
  let to = c;
  for (let i = 0; i < gathers.length; i++) {
    await run('gatherPass', bind(from, to), samples.count, 1_200_000 / gathers[i], gathers[i], i + 1, gathers[i]);
    [from, to] = [to, from];
  }
  const lastGather = from;
  await run('probePass', bind(lastGather, probes), probeCount, 4096, Math.round(192 * quality), 9, 300);
  await run('sunPass', bind(dummyA, sunBuffer), sunItems, 32768, 0, 0, 24);
  const spare = to;
  await run('composePass', bind(lastGather, spare), samples.count, 65536, 0, 0, 0);
  await run('filterPass', bind(spare, lastGather), samples.count, 32768, 0, 0, 0);

  // ---- read back ----
  const read = async (source, size) => {
    const staging = makeBuffer(size, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(source, 0, staging, 0, size);
    device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const data = new Float32Array(staging.getMappedRange().slice(0));
    staging.unmap();
    return data;
  };
  const light = await read(lastGather, lightBytes);
  const probeData = await read(probes, probeBytes);
  const sunData = await read(sunBuffer, sunBytes);
  const validation = await device.popErrorScope();
  if (validation) throw new Error(`Light bake: ${validation.message}`);
  for (const buffer of buffers) buffer.destroy();

  // ---- lightmap atlas ----
  const half = (v) => DataUtils.toHalfFloat(Math.min(Math.max(v, 0), 60000));
  const lightmap = new Uint16Array(atlas.width * atlas.height * 4);
  for (let i = 0; i < samples.count; i++) {
    const t = samples.atlasIndex[i] * 4;
    for (let k = 0; k < 4; k++) lightmap[t + k] = half(light[i * 4 + k]);
  }

  // ---- probe volume: fill probes buried in geometry from their neighbours ----
  const [nx, ny, nz] = PROBES.dim;
  const valid = new Uint8Array(probeCount);
  for (let i = 0; i < probeCount; i++) valid[i] = probeData[i * 24 + 3] >= 0 ? 1 : 0;
  const neighbours = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let pass = 0; pass < 4; pass++) {
    const filled = [];
    for (let i = 0; i < probeCount; i++) {
      if (valid[i]) continue;
      const x = i % nx;
      const y = Math.floor(i / nx) % ny;
      const z = Math.floor(i / (nx * ny));
      const sum = new Float64Array(24);
      let n = 0;
      for (const [dx, dy, dz] of neighbours) {
        const X = x + dx;
        const Y = y + dy;
        const Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const j = X + Y * nx + Z * nx * ny;
        if (!valid[j]) continue;
        for (let k = 0; k < 24; k++) sum[k] += probeData[j * 24 + k];
        n++;
      }
      if (n) {
        for (let k = 0; k < 24; k++) probeData[i * 24 + k] = sum[k] / n;
        filled.push(i);
      }
    }
    for (const i of filled) valid[i] = 1;
  }
  // six cube faces stacked along z
  const volume = new Uint16Array(nx * ny * nz * 6 * 4);
  for (let i = 0; i < probeCount; i++) {
    const x = i % nx;
    const y = Math.floor(i / nx) % ny;
    const z = Math.floor(i / (nx * ny));
    for (let face = 0; face < 6; face++) {
      const t = (x + y * nx + (z + face * nz) * nx * ny) * 4;
      for (let k = 0; k < 4; k++) volume[t + k] = half(probeData[i * 24 + face * 4 + k]);
    }
  }
  const sun = new Uint8Array(voxels);
  for (let i = 0; i < voxels; i++) sun[i] = Math.round(Math.min(1, Math.max(0, sunData[i])) * 255);
  onProgress(1);
  return {
    seconds: (performance.now() - started) / 1000,
    lightmap: { width: atlas.width, height: atlas.height, data: lightmap },
    volume: { ...PROBES, data: volume },
    sun: { ...SUN_VOLUME, data: sun },
    boxes: occluders.length,
  };
}
