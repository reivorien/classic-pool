// Where the yellow raft is, shared by the ripples it sheds and the soft shadow
// it casts into the water.
import * as THREE from 'three/webgpu';
import { uniform, vec2, vec3, float, abs, max, min, length, sign, smoothstep, mix, Fn, select } from 'three/tsl';
import { RAFT } from '../config.js';

export const raftPose = uniform(new THREE.Vector4(0.75, -0.9, 1, 0)); // x, z, cos yaw, sin yaw

const local = (p) => {
  const rel = p.sub(raftPose.xy);
  // inverse of a rotation about +Y
  return vec2(rel.x.mul(raftPose.z).sub(rel.y.mul(raftPose.w)), rel.x.mul(raftPose.w).add(rel.y.mul(raftPose.z)));
};
const toWorld = (v) => vec2(v.x.mul(raftPose.z).add(v.y.mul(raftPose.w)), v.y.mul(raftPose.z).sub(v.x.mul(raftPose.w)));

/** vec3(signed distance to the footprint, outward direction x, z) at world xz. */
export const raftDistance = Fn(([p]) => {
  const q = local(p);
  const d = abs(q).sub(vec2(RAFT.halfW - RAFT.round, RAFT.halfL - RAFT.round));
  const outside = max(d, 0);
  const sdf = length(outside).add(min(max(d.x, d.y), 0)).sub(RAFT.round);
  const dir = select(max(d.x, d.y).greaterThan(0), outside.div(max(length(outside), 1e-4)), select(d.x.greaterThan(d.y), vec2(1, 0), vec2(0, 1))).mul(sign(q));
  return vec3(sdf, toWorld(dir));
});

/**
 * Light reaching below the surface at entry point `p` (world xz): soft-edged
 * shade under the raft, tinted by what filters through the yellow vinyl.
 * `softness` grows with the depth of the lit point.
 */
export const raftShade = Fn(([p, softness]) => {
  const d = raftDistance(p).x;
  const open = smoothstep(softness.negate().sub(0.02), softness, d);
  return mix(vec3(0.2, 0.17, 0.045), vec3(1), open);
});

export function setRaftPose(x, z, yaw) {
  raftPose.value.set(x, z, Math.cos(yaw), Math.sin(yaw));
}
