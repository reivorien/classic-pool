// Real-time caustics: a fine grid standing for the water surface is refracted
// toward the basin floor in the vertex stage; each triangle's light is spread
// over its new footprint, so area ratios accumulate into bright filaments. The
// target is mipmapped: sharp levels light the tiles, soft levels shape the sun
// shafts in the water.
import * as THREE from 'three/webgpu';
import { vec2, vec3, vec4, float, uv, texture, varying, refract, normalize, dFdx, dFdy, abs, max, step } from 'three/tsl';
import { WATER_Y } from '../config.js';
import { capillaries } from './waves.js';
import { water, REFRACTED_SUN } from './state.js';

export class Caustics {
  constructor(basin, waves, { width, height, margin = 2.2, segments = [180, 320] }) {
    this.basin = basin;
    const rect = { x0: basin.x0 - margin, x1: basin.x1 + margin, z0: basin.z0 - margin, z1: basin.z1 + margin };
    this.rect = rect;
    this.size = [rect.x1 - rect.x0, rect.z1 - rect.z0];
    this.target = new THREE.RenderTarget(width, height, {
      type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.target.texture.name = 'caustics';

    const material = new THREE.NodeMaterial();
    const st = uv();
    const surface = vec2(
      float(basin.x0).add(st.x.mul(basin.x1 - basin.x0)),
      float(basin.z0).add(st.y.mul(basin.z1 - basin.z0))
    );
    const wave = waves.at(surface, 0);
    const fine = capillaries(surface, 2).mul(0.42);
    const normal = normalize(vec3(wave.y.add(fine.x).negate(), 1, wave.z.add(fine.y).negate()));
    const toward = water.sunDir.negate();
    const r = refract(toward, normal, float(1 / 1.333));
    const r0 = vec3(REFRACTED_SUN.x, REFRACTED_SUN.y, REFRACTED_SUN.z);
    const s = vec3(surface.x, float(WATER_Y).add(wave.x), surface.y);
    const hit = s.add(r.mul(float(basin.floor).sub(s.y).div(r.y)));
    const flat = surface.add(r0.xz.mul(float(basin.floor - WATER_Y).div(r0.y)));
    const vHit = varying(hit.xz, 'causticHit');
    const vFlat = varying(flat, 'causticFlat');
    material.vertexNode = vec4(
      hit.x.sub(rect.x0).div(this.size[0]).mul(2).sub(1),
      float(1).sub(hit.z.sub(rect.z0).div(this.size[1]).mul(2)),
      0.5, 1
    );
    const area = (v) => {
      const a = dFdx(v);
      const b = dFdy(v);
      return abs(a.x.mul(b.y).sub(a.y.mul(b.x)));
    };
    const a0 = area(vFlat);
    const a1 = area(vHit);
    material.fragmentNode = vec4(a0.div(max(a1, a0.mul(0.06))), 0, 0, 1);
    // pure additive accumulation into a single-channel target
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneFactor;
    material.blendSrcAlpha = THREE.OneFactor;
    material.blendDstAlpha = THREE.OneFactor;
    material.transparent = true;
    material.depthTest = false;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, segments[0], segments[1]), material);
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(mesh);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  render(renderer) {
    const target = renderer.getRenderTarget();
    const mrt = renderer.getMRT();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setMRT(null);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(target);
    renderer.setMRT(mrt);
    renderer.setClearColor(color, alpha);
  }

  /** Map coordinates of the sunlight reaching world point p through this surface. */
  uvAt(p) {
    const t = float(this.basin.floor).sub(p.y).div(REFRACTED_SUN.y);
    const q = p.xz.add(vec2(REFRACTED_SUN.x, REFRACTED_SUN.z).mul(t));
    return q.sub(vec2(this.rect.x0, this.rect.z0)).div(vec2(this.size[0], this.size[1]));
  }

  /** Relative light intensity at map coordinates st (1 outside the map). */
  read(st, level = null) {
    const inside = step(0, st.x).mul(step(st.x, 1)).mul(step(0, st.y)).mul(step(st.y, 1));
    const node = texture(this.target.texture, st);
    const v = (level === null ? node : node.level(level)).r;
    return float(1).sub(inside).add(v.mul(inside));
  }

  /** Map coordinates for a world xz on the floor plane (used for walls). */
  planar(xz) {
    return xz.sub(vec2(this.rect.x0, this.rect.z0)).div(vec2(this.size[0], this.size[1]));
  }
}
