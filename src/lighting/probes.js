// Local reflection probes with box projection: one for the open courtyard and
// one for each locker hall, so chrome, steel and glazed tile reflect their own
// surroundings. The scene they see is static, so they are captured once.
import * as THREE from 'three/webgpu';
import { uniform, vec3, abs, step, min, max, mix, pmremTexture, positionWorld, select } from 'three/tsl';

const PROBES = [
  { name: 'courtyard', position: [0.65, 1.45, -0.2], min: [-5.0, 0, -11.0], max: [5.0, 14, 14] },
  { name: 'east hall', position: [7.1, 1.55, -1.0], min: [5.35, 0, -13.65], max: [9.65, 2.9, 7.65] },
  { name: 'west hall', position: [-7.1, 1.55, -1.0], min: [-9.65, 0, -13.65], max: [-5.35, 2.9, 7.65] },
];

export class ReflectionProbes {
  constructor(renderer) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.ready = uniform(0);
    this.probes = PROBES.map((p) => {
      const cube = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType });
      const camera = new THREE.CubeCamera(0.06, 2600, cube);
      camera.position.set(...p.position);
      camera.children.forEach((c) => c.layers.enable(1));
      const target = this.pmrem.fromCubemap(cube.texture);
      return { ...p, cube, camera, target };
    });
  }

  /** Box-projected radiance from the courtyard probe alone. */
  courtyard(reflectW, roughness) {
    return pmremTexture(this.probes[0].target.texture, this.project(this.probes[0], reflectW), roughness);
  }

  project(probe, R) {
    const P = positionWorld;
    const lo = vec3(...probe.min).sub(P).div(R.add(vec3(1e-5)));
    const hi = vec3(...probe.max).sub(P).div(R.add(vec3(1e-5)));
    const far = max(lo, hi);
    const t = max(min(far.x, min(far.y, far.z)), 0.05);
    return P.add(R.mul(t)).sub(vec3(...probe.position));
  }

  /** Radiance from the probe that owns this fragment. */
  sample(reflectW, roughness, box = true) {
    const P = positionWorld;
    const R = reflectW;
    // thin curved metal reads better from a distant environment than a boxed one
    const projected = (probe) => (box ? this.project(probe, R) : R);
    const [court, east, west] = this.probes;
    const inHall = step(5.2, abs(P.x)).mul(step(abs(P.x), 9.9)).mul(step(P.y, 2.93)).mul(step(P.z, 7.7))
      .add(step(abs(P.x), 5.2).mul(step(P.z, -11.2)).mul(step(P.y, 2.93))).clamp(0, 1);
    const outdoor = pmremTexture(court.target.texture, projected(court), roughness);
    const eastRadiance = pmremTexture(east.target.texture, projected(east), roughness);
    const westRadiance = pmremTexture(west.target.texture, projected(west), roughness);
    const hall = select(P.x.greaterThan(0), eastRadiance, westRadiance);
    return mix(outdoor, hall, inHall);
  }

  /** Capture and prefilter every probe. */
  update(scene, hidden, mirrorEnabled) {
    const renderer = this.renderer;
    const visible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mrt = renderer.getMRT();
    renderer.setMRT(null);
    mirrorEnabled.value = 0;
    for (const probe of this.probes) {
      const rig = probe.camera;
      if (rig.coordinateSystem !== renderer.coordinateSystem) {
        rig.coordinateSystem = renderer.coordinateSystem;
        rig.updateCoordinateSystem();
      }
      rig.updateMatrixWorld();
      for (let side = 0; side < 6; side++) {
        // mip levels are only needed once the whole cube is complete
        probe.cube.texture.generateMipmaps = side === 5;
        renderer.setRenderTarget(probe.cube, side);
        renderer.render(scene, rig.children[side]);
      }
      renderer.setRenderTarget(target, face);
      this.pmrem.fromCubemap(probe.cube.texture, probe.target);
    }
    mirrorEnabled.value = 1;
    renderer.setRenderTarget(target, face);
    renderer.setMRT(mrt);
    hidden.forEach((o, i) => (o.visible = visible[i]));
    this.ready.value = 1;
  }
}
