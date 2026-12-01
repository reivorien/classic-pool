// Bubbles from the return jets, the floor drains and the skimmers.
//  - Seen from above, tiny opaque specks with a bright rim, so the water
//    refracts them like everything else below it.
//  - Seen from underwater, larger glass spheres: each bends the picture behind
//    it, rings itself with a hard Fresnel rim and catches the sun in a glint
//    bright enough to bloom.
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, vec4, attribute, instancedBufferAttribute, positionGeometry, normalWorld, cameraPosition, positionWorld, positionView,
  cameraNear, cameraFar, cameraProjectionMatrix, cameraViewMatrix, screenUV, uv, normalize, dot, abs, max, pow, mix, smoothstep, fract, exp, sin, cos, step, length,
  sqrt, varying, perspectiveDepthToViewZ, atan,
} from 'three/tsl';
import { JETS, SKIMMERS, WATER_Y, POOL, WADE } from '../config.js';
import { water, REFRACTED_SUN } from './state.js';
import { raftShade } from './raft.js';
import { waterTime } from './waves.js';
import { mulberry } from '../materials/noise.js';

/** The motion of one bubble, shared by both kinds: where it is and how alive. */
function rise(from, head, s) {
  const t = waterTime;
  const rising = head.y;
  const rate = mix(s.y.mul(0.05).add(0.05), s.y.mul(0.2).add(0.26), rising);
  const life = fract(t.mul(rate).add(s.x));
  // jets: a fast push that dies away, then buoyancy takes over
  const push = mix(life.mul(0.3), float(1).sub(exp(life.mul(-4.5))).mul(s.z.mul(0.34).add(0.24)), rising);
  const climb = pow(life, 1.45).mul(s.w.mul(0.9).add(1.0)).mul(rising);
  const wobble = vec3(
    sin(t.mul(s.z.mul(4).add(5)).add(s.w.mul(40))), sin(t.mul(3.1).add(s.x.mul(30))).mul(0.35), cos(t.mul(s.w.mul(4).add(5)).add(s.z.mul(40)))
  ).mul(life.mul(0.036).add(0.004));
  const spread = vec3(s.z.sub(0.5), s.w.sub(0.5), s.y.sub(0.5)).mul(life.mul(0.2)).mul(rising);
  const centre = from.add(vec3(head.x, 0, head.z).mul(push)).add(vec3(0, climb, 0)).add(wobble).add(spread);
  const alive = smoothstep(0.0, 0.05, life).mul(smoothstep(1.0, 0.9, life)).mul(step(centre.y, WATER_Y - 0.012));
  return { centre, alive };
}

function seeds(random, emitters) {
  const source = [];
  const heading = [];
  const seed = [];
  for (const { at, dir = [0, 0], rising = 1, count, jitter = 0 } of emitters) {
    for (let i = 0; i < count; i++) {
      source.push(at[0] + (random() - 0.5) * jitter, at[1], at[2] + (random() - 0.5) * jitter);
      heading.push(dir[0], rising, dir[1]);
      seed.push(random(), random(), random(), random());
    }
  }
  return [new Float32Array(source), new Float32Array(heading), new Float32Array(seed)];
}

const jets = (n) => JETS.map(([x, y, z, dx, dz]) => ({ at: [x + dx * 0.03, y, z + dz * 0.03], dir: [dx, dz], count: n }));

export function createBubbles() {
  const random = mulberry(99);
  const skim = [];
  for (const [x, z, dx, dz] of SKIMMERS) {
    for (let i = 0; i < 26; i++) {
      const along = (random() - 0.5) * 0.5;
      const out = 0.04 + random() * 0.4;
      skim.push({ at: [x + dx * out + dz * along, WATER_Y - 0.014 - random() * 0.03, z + dz * out - dx * along], dir: [-dx, -dz], rising: 0, count: 1 });
    }
  }
  const [source, heading, seed] = seeds(random, [...jets(60), ...skim]);
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  geometry.setAttribute('source', new THREE.InstancedBufferAttribute(source, 3));
  geometry.setAttribute('heading', new THREE.InstancedBufferAttribute(heading, 3));
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  const s = attribute('seed', 'vec4');
  const head = attribute('heading', 'vec3');
  const { centre, alive } = rise(attribute('source', 'vec3'), head, s);
  const radius = mix(s.w.mul(0.0015).add(0.0009), pow(s.w, 2).mul(0.0045).add(0.0013), head.y).mul(alive);

  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = positionGeometry.mul(radius).add(centre);
  const view = normalize(cameraPosition.sub(positionWorld));
  const rim = pow(float(1).sub(abs(dot(normalize(normalWorld), view))), 1.6);
  const sparkle = pow(abs(dot(normalize(normalWorld), normalize(vec3(-0.5, 0.8, 0.3)))), 14);
  material.colorNode = mix(vec3(0.07, 0.34, 0.4), vec3(0.75, 0.96, 1.0), rim).add(vec3(1.0).mul(sparkle.mul(2.2)));

  const mesh = new THREE.InstancedMesh(geometry, material, seed.length / 4);
  mesh.name = 'bubbles';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  return mesh;
}

/**
 * The underwater view's bubbles, as camera-facing lenses added to `scene`.
 * Output is the change to the picture, so they share the additive speck pass.
 */
export function addGlassBubbles(scene, { gi, depth, source }) {
  const random = mulberry(1234);
  // jets, streams escaping the floor drains, and loose strings along the walls
  const columns = [
    ...jets(26),
    { at: [0.65, POOL.floor + 0.05, 0.9], count: 40, jitter: 0.2 },
    { at: [0.65, POOL.floor + 0.05, -2.95], count: 30, jitter: 0.2 },
    { at: [1.55, POOL.floor + 0.04, 0.42], count: 30, jitter: 0.12 },
    { at: [1.15, POOL.floor + 0.04, -0.55], count: 22, jitter: 0.14 },
    // strings close to the lens, so some bubbles pass large in the frame
    { at: [2.12, POOL.floor + 0.03, -0.08], count: 16, jitter: 0.1 },
    { at: [1.98, POOL.floor + 0.06, 0.98], count: 12, jitter: 0.1 },
    { at: [2.3, POOL.floor + 0.05, 1.5], count: 10, jitter: 0.12 },
    { at: [WADE.x0 + 0.6, WADE.floor + 0.05, 11.9], count: 20, jitter: 0.5 },
  ];
  const [from, heading, seed] = seeds(random, columns);
  const count = seed.length / 4;
  const instanced = (data, n) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, n));
  const s = instanced(seed, 4);
  const head = instanced(heading, 3);
  const { centre, alive } = rise(instanced(from, 3), head, s);
  // mostly small, a few as fat as a marble
  const radius = pow(s.w, 2.6).mul(0.032).add(0.0038).mul(alive);

  const material = new THREE.SpriteNodeMaterial();
  material.positionNode = centre;
  // big ones flatten as they rise and wobble; each keeps its own shape
  const squash = fract(s.z.mul(7.31)).mul(0.5).mul(smoothstep(0.15, 0.9, s.w)).add(sin(waterTime.mul(9).add(s.z.mul(30))).mul(0.08));
  material.scaleNode = vec2(radius.mul(squash.mul(0.6).add(2.0)), radius.mul(float(2.0).sub(squash.mul(0.8))));
  const entry = centre.xz.sub(vec2(REFRACTED_SUN.x, REFRACTED_SUN.z).mul(max(float(WATER_Y).sub(centre.y), 0).div(-REFRACTED_SUN.y)));
  const lit = varying(gi.sunAt(vec3(entry.x, 0.1, entry.y)).mul(raftShade(entry, float(0.08)).y).mul(0.85).add(0.15), 'bubbleSun');

  const q = uv().sub(0.5).mul(2);
  const kind = varying(vec3(fract(s.z.mul(13.7)), fract(s.w.mul(29.3)), fract(s.x.mul(17.9))), 'bubbleKind');
  const angle = atan(q.y, q.x);
  const lumpy = sin(angle.mul(3).add(kind.x.mul(30)).add(waterTime.mul(7))).mul(0.045).add(sin(angle.mul(5).sub(waterTime.mul(9)).add(kind.y.mul(20))).mul(0.025));
  const r = length(q).mul(lumpy.add(1.06));
  // some stand sharp against the water, others are soft
  const soft = kind.z.mul(0.16).add(0.05);
  const inside = smoothstep(1.0, float(1.0).sub(soft), r);
  const bulge = sqrt(max(float(1).sub(r.mul(r)), 0));
  // a ball of air in water inverts and shrinks what is behind it toward the rim
  const ahead = cameraViewMatrix.mul(vec4(centre, 1)).z.negate();
  // the bubble's radius as a fraction of the picture height
  const size = varying(radius.mul(cameraProjectionMatrix.element(1).element(1)).div(max(ahead, 0.1)).mul(0.5), 'bubbleSize');
  const bend = vec2(q.x.negate(), q.y).mul(size).mul(r.mul(r).mul(1.7).add(0.3)).mul(vec2(0.5625, 1));
  const behind = source.sample(screenUV).rgb;
  const through = source.sample(screenUV.add(bend)).rgb.mul(bulge.mul(0.16).add(0.98));
  const upper = q.y.div(max(length(q), 0.001));
  // the mirror-bright cap that reflects the surface overhead
  const cap = smoothstep(0.5, 0.84, r).mul(smoothstep(1.0, 0.86, r)).mul(smoothstep(-0.05, 0.95, upper));
  // a thin bright edge all round, brighter toward the top
  const rim = smoothstep(0.76, 0.93, r).mul(smoothstep(1.0, 0.94, r));
  // underneath it mirrors the dark deep, so the lower edge reads dark
  const keel = smoothstep(0.42, 0.9, r).mul(smoothstep(0.15, -0.9, upper)).mul(0.5);
  const rimLight = vec3(0.5, 0.9, 0.96).mul(lit.mul(0.95).add(0.12)).mul(rim.mul(upper.mul(0.3).add(0.5)).add(cap.mul(kind.x.mul(1.3).add(0.7))));
  // total reflection darkens a band just inside the rim
  const shadowBand = smoothstep(0.42, 0.72, r).mul(smoothstep(0.9, 0.72, r)).mul(0.24).add(keel);
  const spot = vec2(kind.y.sub(0.5).mul(0.5).sub(0.2), kind.x.mul(0.25).add(0.36));
  const glint = smoothstep(kind.z.mul(0.14).add(0.1), 0.0, length(q.sub(spot).mul(vec2(1.0, 1.7)))).mul(step(0.3, kind.y)).mul(lit).mul(kind.z.mul(7).add(2.5));
  const glass = through.mul(float(1).sub(shadowBand.mul(inside))).add(rimLight).add(vec3(1.0, 0.97, 0.9).mul(glint));
  const sceneZ = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar);
  const front = step(sceneZ.sub(0.01), positionView.z);
  const near = smoothstep(0.4, 0.85, positionView.z.negate());
  material.colorNode = vec4(glass.sub(behind).mul(inside.mul(front).mul(near).mul(water.underwater)), 1);
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  material.blending = THREE.AdditiveBlending;
  material.fog = false;

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;
  scene.add(sprite);
  return sprite;
}
