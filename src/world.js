// Builds the whole arena and owns its simulation and rendering.
import * as THREE from 'three/webgpu';
import { positionWorld, normalWorld, vec2, vec3, float, mix, clamp, smoothstep } from 'three/tsl';
import { Builder } from './scene/builder.js';
import { buildLayout } from './scene/layout.js';
import { buildProps, buildFloat } from './scene/props.js';
import { createLamps } from './scene/lamps.js';
import { createSignTextures } from './scene/signage.js';
import { createNoiseTexture } from './materials/noise.js';
import { createWetMap } from './materials/wetmap.js';
import { createMaterials, materialTime, mirrorEnabled } from './materials/library.js';
import { ReflectionProbes } from './lighting/probes.js';
import { createGI } from './lighting/gi.js';
import { bakeLighting } from './lighting/bake/baker.js';
import { DAY } from './lighting/daylight.js';
import { createSky } from './lighting/sky.js';
import { createSkyline } from './city/skyline.js';
import { RippleField } from './water/ripples.js';
import { Caustics } from './water/caustics.js';
import { PlanarReflection } from './water/reflection.js';
import { createWater } from './water/surface.js';
import { applyUnderwaterSun, waterBounceLight } from './water/lightfx.js';
import { water } from './water/state.js';
import { waterTime, heightAt, WaveMap } from './water/waves.js';
import { setRaftPose } from './water/raft.js';
import { createPipeline, LAYER_BACKDROP } from './render/pipeline.js';
import { createVolumetrics } from './lighting/volumetrics.js';
import { createMotes } from './lighting/motes.js';
import { createBubbles } from './water/bubbles.js';
import { POOL, WADE, WATER_Y, RAFT, JETS, SKIMMERS } from './config.js';

export const STEP = 1 / 60;

export async function createWorld(renderer, { onProgress = () => {} } = {}) {
  const log = [];
  let mark = performance.now();
  const lap = (label) => {
    const now = performance.now();
    log.push(`${label} ${(now - mark).toFixed(0)} ms`);
    mark = now;
  };
  const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.06, 2600);
  camera.layers.enable(LAYER_BACKDROP);

  onProgress('Painting the sky, tiles and signs', 0.04);
  await breathe();
  const sky = createSky(renderer);
  lap('sky');
  const noise = createNoiseTexture();
  const wetMap = createWetMap();
  const signTexture = createSignTextures();
  lap('textures');

  onProgress('Building the arena', 0.14);
  await breathe();
  const lamps = createLamps();
  const builder = new Builder();
  buildLayout(builder);
  buildProps(builder, lamps);
  const built = builder.finalize({ density: 10 });
  lap('geometry');

  onProgress('Baking light', 0.2);
  const bake = await bakeLighting({ device: renderer.backend.device, world: built, lamps: lamps.filter((l) => l.lit), onProgress: (p) => onProgress('Baking light', 0.2 + p * 0.65) });
  lap(`light bake (${built.samples.count} texels, ${bake.boxes} boxes)`);
  const probes = new ReflectionProbes(renderer);
  const gi = createGI({ bake, envTexture: sky.environment, probes });

  const deckReflection = new PlanarReflection(0, { scale: 0.75, name: 'deck mirror' });
  const waterReflection = new PlanarReflection(WATER_Y, { scale: 0.75, name: 'water mirror' });

  const materials = createMaterials({ noise, wetMap, signTexture, gi, envTexture: sky.environment, deckReflection });

  // ---- water ----
  // where jets and skimmers stir the surface
  const stirs = (basin, power) => [...JETS.map(([x, , z, dx, dz]) => [x + dx * 0.45, z + dz * 0.45, power]), ...SKIMMERS.map(([x, z, dx, dz]) => [x + dx * 0.1, z + dz * 0.1, power * 0.7])]
    .filter(([x, z]) => x > basin.x0 && x < basin.x1 && z > basin.z0 && z < basin.z1);
  const ripples = {
    pool: new RippleField(POOL, 0.04, { drips: 0.02, damping: 0.9955, seed: 11, jets: stirs(POOL, 0.00045) }),
    wade: new RippleField(WADE, 0.035, { damping: 0.987, speed: 0.75, seed: 23, jets: stirs(WADE, 0.0015) }),
  };
  const waves = { pool: new WaveMap(POOL, ripples.pool), wade: new WaveMap(WADE, ripples.wade, 0.018) };
  const caustics = {
    pool: new Caustics(POOL, waves.pool, { width: 640, height: 1120, segments: [220, 400] }),
    wade: new Caustics(WADE, waves.wade, { width: 384, height: 384, margin: 1.2, segments: [140, 140] }),
  };
  // even basin walls in shade shimmer with light scattered off the sunlit water
  {
    const P = positionWorld;
    const shimmer = caustics.pool.read(caustics.pool.planar(vec2(P.x.add(P.y.mul(0.8)).add(1.3), P.z.sub(P.y.mul(0.7)).add(0.9))), 1.2);
    const below = smoothstep(WATER_Y, WATER_Y - 0.2, P.y);
    materials.pool.irradianceNode = materials.pool.irradianceNode.mul(mix(float(1), clamp(shimmer, 0, 2.4).mul(0.55).add(0.55), below));
  }
  // dry surfaces near the pools catch light thrown up by the water
  for (const name of materials.catchesWaterLight) {
    const m = materials[name];
    const bounce = waterBounceLight(m.colorNode, normalWorld.normalize(), caustics.pool);
    m.emissiveNode = m.emissiveNode ? m.emissiveNode.add(bounce) : bounce;
  }
  // light bouncing inside the bright basin fills the shaded tiles with turquoise
  {
    const below = smoothstep(WATER_Y, WATER_Y - 0.25, positionWorld.y);
    const fill = materials.pool.colorNode.mul(vec3(0.04, 0.42, 0.46)).mul(water.sunE).mul(0.011).mul(below);
    materials.pool.emissiveNode = fill;
  }
  // everything that can sit under the water takes its sunlight through the surface
  for (const name of ['pool', 'chrome', 'steel', 'dark', 'vinyl', 'inflatable']) applyUnderwaterSun(materials[name], caustics.pool, caustics.wade);
  const city = createSkyline(sky.cube);

  const meshFrom = (name, geometry) => {
    const material = materials[name];
    if (!material) throw new Error(`No material "${name}"`);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = !['tower', 'glass', 'lamp', 'mirror'].includes(name);
    mesh.receiveShadow = name !== 'glass';
    mesh.name = name;
    return mesh;
  };
  // walls cast with their sunward faces: with the usual back faces, sunlight
  // leaks along the floor at the foot of every wall on its shaded side
  materials.wall.shadowSide = THREE.FrontSide;
  const meshes = {};
  for (const [name, geometry] of built.geometries) {
    meshes[name] = meshFrom(name, geometry);
    scene.add(meshes[name]);
  }
  const floatBuilder = new Builder();
  buildFloat(floatBuilder);
  const raft = new THREE.Group();
  for (const [name, geometry] of floatBuilder.finalize().geometries) {
    const mesh = meshFrom(name, geometry);
    // the raft moves, the shadow map does not: its shade is computed in the water
    mesh.castShadow = false;
    raft.add(mesh);
  }
  raft.position.set(0.75, WATER_Y + 0.045, -0.9);
  raft.rotation.order = 'YXZ';
  raft.rotation.y = 0.32;
  scene.add(raft);

  const waterMeshes = [
    createWater({ basin: POOL, waves: waves.pool, reflection: waterReflection, caustics: caustics.pool, gi, probes }),
    createWater({ basin: WADE, waves: waves.wade, reflection: waterReflection, caustics: caustics.wade, gi, probes, tub: true }),
  ];
  scene.add(...waterMeshes);
  waterReflection.hidden.push(...waterMeshes);
  deckReflection.hidden.push(...waterMeshes, meshes.floor);

  for (const object of [sky.dome, city]) object.traverse((o) => o.layers.set(LAYER_BACKDROP));
  scene.add(sky.dome, city);

  const sun = new THREE.DirectionalLight(new THREE.Color(...DAY.sunColor), DAY.sunIntensity);
  sun.position.copy(DAY.sunDir).multiplyScalar(40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -17.5; sc.right = 17.5; sc.top = 17.5; sc.bottom = -17.5; sc.near = 1; sc.far = 80;
  sun.shadow.bias = -0.00012;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 1.0;
  // neither the sun nor the arena moves: the shadow map is drawn once
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  scene.add(sun, sun.target);

  const bubbles = createBubbles();
  scene.add(bubbles);

  const pipeline = createPipeline(renderer, scene, camera, {
    air: (depth) => createVolumetrics({ camera, gi, noise, caustics, depth }),
    specks: (depth, source) => createMotes({ sun: bake.sun, gi, caustics, depth, source }),
  });
  lap('scene');

  // The raft drifts, and rides the surface: a plane fitted to the water under it,
  // plus its own slow bob. Its rocking pushes small waves off its edges.
  const buoy = { heave: 0, last: 0 };
  const floatRaft = (t) => {
    const x = 0.75 + Math.sin(t * 0.061) * 0.28;
    const z = -0.9 + Math.sin(t * 0.043 + 1.3) * 0.55;
    const yaw = 0.32 + Math.sin(t * 0.05) * 0.18;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const at = (u, v) => {
      const px = x + u * c + v * s;
      const pz = z - u * s + v * c;
      return heightAt(px, pz, t) + ripples.pool.sample(px, pz);
    };
    let sum = 0;
    let across = 0;
    let along = 0;
    for (const u of [-1, 0, 1]) {
      for (const v of [-1, 0, 1]) {
        const h = at(u * RAFT.halfW * 0.8, v * RAFT.halfL * 0.8);
        sum += h;
        across += h * u;
        along += h * v;
      }
    }
    const bob = Math.sin(t * 2.1) * 0.0045 + Math.sin(t * 3.37 + 1.2) * 0.0022;
    const heave = sum / 9 + bob;
    raft.position.set(x, WATER_Y + 0.045 + heave, z);
    raft.rotation.set((-along / (6 * RAFT.halfL * 0.8)) * 1.15 + Math.sin(t * 1.63) * 0.0055, yaw, (across / (6 * RAFT.halfW * 0.8)) * 1.15 + Math.sin(t * 1.27 + 2) * 0.007);
    setRaftPose(x, z, yaw);
    const speed = heave - buoy.last;
    buoy.last = heave;
    if (world.step60 % 3 === 0) {
      const side = (world.step60 / 3) % 4;
      const u = side < 2 ? (side === 0 ? -1 : 1) * (RAFT.halfW + 0.05) : Math.sin(t * 7.1) * RAFT.halfW;
      const v = side >= 2 ? (side === 2 ? -1 : 1) * (RAFT.halfL + 0.05) : Math.sin(t * 5.3) * RAFT.halfL;
      ripples.pool.disturb(x + u * c + v * s, z - u * s + v * c, 0.11, THREE.MathUtils.clamp(speed * 0.9, -0.0011, 0.0011));
    }
  };

  let captured = false;
  const world = {
    renderer, scene, camera, pipeline, lamps, ripples, raft, waterMeshes, meshes, gi, sky, probes, log,
    colliders: built.colliders,
    seconds: 0,
    step60: 0,
    wetAt: wetMap.wetAt,
    exposureScale: 1,
    stats: {
      texels: built.samples.count,
      triangles: Math.round([...built.geometries.values()].reduce((a, g) => a + g.index.count / 3, 0)),
      lamps: lamps.length,
      bakeSeconds: bake.seconds,
    },

    /** Advance the simulation by one fixed 60 Hz step. */
    step() {
      world.step60++;
      world.seconds += STEP;
      const t = world.seconds;
      materialTime.value = t;
      waterTime.value = t;
      floatRaft(t);
      ripples.pool.step();
      ripples.wade.step();
    },

    /** Is the camera inside a basin and below the surface? */
    submerged() {
      const p = camera.position;
      for (const [basin, field] of [[POOL, ripples.pool], [WADE, ripples.wade]]) {
        if (p.x > basin.x0 && p.x < basin.x1 && p.z > basin.z0 && p.z < basin.z1) return p.y < WATER_Y + heightAt(p.x, p.z, world.seconds) + field.sample(p.x, p.z);
      }
      return false;
    },

    /** Rewind the water and the raft (used by the offline film renderer). */
    reset() {
      world.seconds = 0;
      world.step60 = 0;
      ripples.pool.reset();
      ripples.wade.reset();
      for (let i = 0; i < 240; i++) world.step();
    },

    /** Everything that must be drawn before the main view. */
    prepare() {
      water.underwater.value = world.submerged() ? 1 : 0;
      // underwater the specks are replaced by the glass bubbles of the speck pass
      bubbles.visible = water.underwater.value === 0;
      pipeline.exposure.value = DAY.exposure * world.exposureScale;
      ripples.pool.upload();
      ripples.wade.upload();
      camera.updateMatrixWorld();
      waves.pool.render(renderer);
      waves.wade.render(renderer);
      caustics.pool.render(renderer);
      caustics.wade.render(renderer);
      // the reflection probes see a static scene: captured once
      if (!captured) {
        probes.update(scene, [...waterMeshes, bubbles, raft], mirrorEnabled);
        captured = true;
      }
    },

    mirrors() {
      deckReflection.render(renderer, scene, camera);
      waterReflection.render(renderer, scene, camera);
    },

    render() {
      world.prepare();
      world.mirrors();
      pipeline.render();
    },
  };
  onProgress('Compiling shaders', 0.9);
  await breathe();
  world.step();
  // compile pipelines asynchronously (several at a time) before drawing
  camera.position.set(1.05, 1.42, 8.6);
  camera.lookAt(-0.15, 0.72, -5);
  camera.updateMatrixWorld();
  await pipeline.compile();
  lap('compile main passes');
  await deckReflection.compile(renderer, scene, camera);
  await waterReflection.compile(renderer, scene, camera);
  lap('compile mirrors');
  // draw once with the film lens so entering Director Mode does not stall
  pipeline.setLens({ focus: 3, range: 4, radius: 3 });
  world.render();
  pipeline.setLens(null);
  world.render();
  await renderer.backend.device.queue.onSubmittedWorkDone();
  lap('first frame');
  onProgress('Ready', 1);
  return world;
}
