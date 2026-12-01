// Runtime side of the bake: the lightmap for architecture, the ambient-cube
// volume for props, and the sun-visibility volume for anything in the air.
import * as THREE from 'three/webgpu';
import { vec3, float, texture, texture3D, attribute, positionWorld, pmremTexture, mix, smoothstep, clamp, select, step } from 'three/tsl';

export function createGI({ bake, envTexture, probes = null }) {
  const { width, height } = bake.lightmap;
  const [nx, ny, nz] = bake.volume.dim;

  const lightmap = new THREE.DataTexture(bake.lightmap.data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  lightmap.magFilter = lightmap.minFilter = THREE.LinearFilter;
  lightmap.generateMipmaps = false;
  lightmap.needsUpdate = true;

  const depth = nz * 6;
  const volume = new THREE.Data3DTexture(bake.volume.data, nx, ny, depth);
  volume.format = THREE.RGBAFormat;
  volume.type = THREE.HalfFloatType;
  volume.magFilter = volume.minFilter = THREE.LinearFilter;
  volume.needsUpdate = true;

  const [sx, sy, sz] = bake.sun.dim;
  const sunVolume = new THREE.Data3DTexture(bake.sun.data, sx, sy, sz);
  sunVolume.format = THREE.RedFormat;
  sunVolume.type = THREE.UnsignedByteType;
  sunVolume.magFilter = sunVolume.minFilter = THREE.LinearFilter;
  sunVolume.unpackAlignment = 1;
  sunVolume.needsUpdate = true;
  const sunMin = vec3(...bake.sun.origin).sub(bake.sun.spacing * 0.5);
  const sunSize = vec3(sx, sy, sz).mul(bake.sun.spacing);

  const [ox, oy, oz] = bake.volume.origin;
  const spacing = bake.volume.spacing;

  /** Ambient-cube lookup: rgb irradiance, a sky openness. */
  const probe = (position, normal) => {
    const g = position.add(normal.mul(spacing * 0.5)).sub(vec3(ox, oy, oz)).div(spacing).add(0.5);
    const u = g.x.div(nx);
    const v = g.y.div(ny);
    const w = clamp(g.z, 0.5, nz - 0.5);
    const faceSample = (face) => texture3D(volume, vec3(u, v, w.add(face.mul(nz)).div(depth)), 0);
    const n2 = normal.mul(normal);
    return faceSample(select(normal.x.greaterThan(0), float(0), float(1))).mul(n2.x)
      .add(faceSample(select(normal.y.greaterThan(0), float(2), float(3))).mul(n2.y))
      .add(faceSample(select(normal.z.greaterThan(0), float(4), float(5))).mul(n2.z));
  };

  /** 0..1 share of the sun reaching a point in the air; 1 above the volume. */
  const sunAt = (position) => {
    const st = position.sub(sunMin).div(sunSize);
    const v = texture3D(sunVolume, st, 0).r;
    return mix(v, float(1), step(1.0, st.y));
  };

  const cache = new Map();
  /** rgb irradiance + openness for the current fragment, along `normalW`. */
  const baked = (normalW) => {
    let node = cache.get(normalW);
    if (!node) {
      const lmUv = attribute('lmUv', 'vec2');
      node = select(lmUv.x.greaterThanEqual(0), texture(lightmap, lmUv, 0), probe(positionWorld, normalW));
      cache.set(normalW, node);
    }
    return node;
  };

  return {
    lightmap,
    volume,
    sunVolume,
    sunAt,
    probe,
    baked,
    irradiance({ normalW }) {
      return baked(normalW).rgb;
    },
    /** Specular environment: the sky where it is visible, the local bounce light where it is not. */
    radiance({ reflectW, normalW, roughness, useProbes = false, box = true }) {
      const local = baked(normalW);
      const open = smoothstep(0.06, 0.62, local.a);
      const sky = pmremTexture(envTexture, reflectW, roughness);
      const soft = mix(local.rgb.div(Math.PI), sky, open);
      if (!useProbes || !probes) return soft;
      return mix(soft, probes.sample(reflectW, roughness, box), probes.ready);
    },
  };
}
