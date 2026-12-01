// Drifting specks that only show where light reaches them: dust in the sun
// shafts through doorways and skylights, and fine particles in the pool, lit by
// the caustic pattern. Drawn after anti-aliasing so they stay crisp, and tested
// against the scene depth by hand.
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, vec4, uniform, instancedBufferAttribute, uv, screenUV, cameraPosition, cameraNear, cameraFar, positionView, length, dot, max,
  smoothstep, pow, sin, step, normalize, perspectiveDepthToViewZ, varying,
} from 'three/tsl';
import { WATER_Y, POOL, WADE, OPENINGS } from '../config.js';
import { water, REFRACTED_SUN } from '../water/state.js';
import { raftShade } from '../water/raft.js';
import { waterTime } from '../water/waves.js';
import { addGlassBubbles } from '../water/bubbles.js';
import { mulberry } from '../materials/noise.js';

/** Pick rest positions for the dust where the baked sun volume says it is lit. */
function dustPositions(sun, random) {
  const [nx, ny, nz] = sun.dim;
  const at = (x, y, z) => {
    const i = Math.round((x - sun.origin[0]) / sun.spacing);
    const j = Math.round((y - sun.origin[1]) / sun.spacing);
    const k = Math.round((z - sun.origin[2]) / sun.spacing);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0;
    return sun.data[i + j * nx + k * nx * ny] / 255;
  };
  const out = [];
  const fill = (count, x0, x1, y0, y1, z0, z1, need = 0.4) => {
    let placed = 0;
    for (let tries = 0; tries < count * 60 && placed < count; tries++) {
      const x = x0 + random() * (x1 - x0);
      const y = y0 + random() * (y1 - y0);
      const z = z0 + random() * (z1 - z0);
      // a little outside the beam too, so motes drift in and out of the light
      if (at(x, y, z) < need && at(x + 0.15, y, z + 0.1) < need) continue;
      out.push(x, y, z);
      placed++;
    }
  };
  // the afternoon sun is in the south-west: it pours into the red hall's archways
  for (const [z0, z1] of OPENINGS) {
    fill(460, 5.0, 8.0, 0.05, 2.45, z0 - 1.3, z1 + 0.3);
    fill(70, -7.0, -5.0, 0.05, 2.45, z0 - 0.4, z1 + 0.4);
  }
  // skylight beams and the walkway doors
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[-11.2, -6.6], [-0.4, 3.2]]) fill(260, s > 0 ? 5.6 : -9.6, s > 0 ? 9.6 : -5.6, 0.1, 2.85, z0, z1, 0.5);
    fill(s < 0 ? 220 : 80, s > 0 ? 7.4 : -9.9, s > 0 ? 9.9 : -7.4, 0.05, 2.2, 3.6, 6.6);
  }
  // the beam falling across the cross passage
  for (const s of [-1, 1]) fill(s > 0 ? 760 : 320, s > 0 ? 5.6 : -9.2, s > 0 ? 9.4 : -5.6, 0.2, 2.85, -2.6, 0.35, 0.45);
  // sparse sparkle in the beams over the courtyard
  fill(520, -4.6, 4.4, 0.6, 3.6, -7.0, 7.0, 0.7);
  return new Float32Array(out);
}

function swimmers(random) {
  const out = [];
  for (const [basin, count] of [[POOL, 2600], [WADE, 280]]) {
    for (let i = 0; i < count; i++) {
      out.push(basin.x0 + 0.08 + random() * (basin.x1 - basin.x0 - 0.16), basin.floor + 0.06 + random() * (WATER_Y - basin.floor - 0.12), basin.z0 + 0.08 + random() * (basin.z1 - basin.z0 - 0.16));
    }
  }
  return new Float32Array(out);
}

export function createMotes({ sun, gi, caustics, depth, source }) {
  const random = mulberry(2024);
  const scene = new THREE.Scene();
  const strength = uniform(1);

  const cloud = (positions, { size, drift, light, visible, core = 0.12 }) => {
    const count = positions.length / 3;
    const seeds = new Float32Array(count * 4).map(() => random());
    const base = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3));
    const s = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4));
    const t = waterTime;
    // slow, lazy wandering with a slight fall
    const wander = vec3(
      sin(t.mul(s.x.mul(0.22).add(0.08)).add(s.y.mul(40))),
      sin(t.mul(s.z.mul(0.19).add(0.06)).add(s.w.mul(40))).mul(0.7),
      sin(t.mul(s.w.mul(0.2).add(0.07)).add(s.x.mul(40)))
    ).mul(drift);
    const centre = base.add(wander);
    const away = length(centre.sub(cameraPosition));
    // never smaller than about a pixel: shrink the brightness instead
    const real = pow(s.y, 2.0).mul(size[1] - size[0]).add(size[0]);
    const floor = away.mul(0.0011);
    const drawn = max(real, floor);
    const energy = pow(real.div(drawn), 1.3);
    const shine = light(centre, s);
    const near = smoothstep(0.22, 0.7, away).mul(smoothstep(24, 9, away));

    const material = new THREE.SpriteNodeMaterial();
    material.positionNode = centre;
    material.scaleNode = vec2(drawn.mul(2.0));
    const glow = varying(shine.mul(energy).mul(near), 'moteGlow');
    const disc = smoothstep(0.5, core, length(uv().sub(0.5)));
    const scene_ = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar);
    const front = step(scene_.sub(0.01), positionView.z);
    material.colorNode = vec4(glow.mul(disc).mul(front).mul(visible).mul(strength), 1);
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
  };

  const dust = cloud(dustPositions(sun, random), {
    size: [0.0014, 0.0052],
    drift: 0.16,
    core: 0.0,
    visible: float(1).sub(water.underwater),
    light: (p, s) => {
      const view = normalize(p.sub(cameraPosition));
      const forward = pow(max(dot(view, water.sunDir), 0), 4).mul(2.6).add(0.4);
      const glint = sin(waterTime.mul(s.z.mul(1.7).add(0.6)).add(s.w.mul(30))).mul(0.45).add(0.65);
      return water.sunE.mul(pow(gi.sunAt(p), 2.6)).mul(forward).mul(glint).mul(0.05);
    },
  });
  const plankton = cloud(swimmers(random), {
    size: [0.0008, 0.0028],
    drift: 0.07,
    visible: water.underwater,
    light: (p, s) => {
      const r0 = vec3(REFRACTED_SUN.x, REFRACTED_SUN.y, REFRACTED_SUN.z);
      const travel = max(float(WATER_Y).sub(p.y), 0).div(-REFRACTED_SUN.y);
      const entry = p.xz.sub(r0.xz.mul(travel));
      const pattern = caustics.pool.read(caustics.pool.uvAt(p), 1.5);
      const open = gi.sunAt(vec3(entry.x, 0.1, entry.y)).mul(raftShade(entry, travel.mul(0.06).add(0.05)).y);
      return vec3(0.35, 0.8, 0.85).mul(water.sunE).mul(pow(pattern, 1.7).mul(open).add(0.07)).mul(s.z.mul(0.8).add(0.2)).mul(0.085);
    },
  });
  // a few larger flecks that flare softly as they cross a beam
  const flares = cloud(swimmers(random).filter((_, i) => Math.floor(i / 3) % 11 === 0), {
    size: [0.0034, 0.0072],
    drift: 0.12,
    visible: water.underwater,
    light: (p, s) => {
      const r0 = vec3(REFRACTED_SUN.x, REFRACTED_SUN.y, REFRACTED_SUN.z);
      const travel = max(float(WATER_Y).sub(p.y), 0).div(-REFRACTED_SUN.y);
      const entry = p.xz.sub(r0.xz.mul(travel));
      const pattern = caustics.pool.read(caustics.pool.uvAt(p), 2.4);
      const open = gi.sunAt(vec3(entry.x, 0.1, entry.y)).mul(raftShade(entry, travel.mul(0.06).add(0.05)).y);
      const blink = sin(waterTime.mul(s.z.mul(1.3).add(0.5)).add(s.w.mul(30))).mul(0.5).add(0.5);
      return vec3(0.75, 0.95, 0.9).mul(water.sunE).mul(pow(pattern, 3.0).mul(open).mul(blink.mul(blink))).mul(0.22);
    },
  });
  const bubbles = addGlassBubbles(scene, { gi, depth, source });

  return { scene, strength, source, dust, plankton, flares, bubbles };
}
