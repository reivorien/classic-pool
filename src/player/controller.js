// First-person walking, jumping, vaulting, crouching, wading and swimming.
// Runs at the fixed 60 Hz simulation step.
import * as THREE from 'three/webgpu';
import { POOL, WADE, WATER_Y, EYE_HEIGHT } from '../config.js';
import { heightAt } from '../water/waves.js';
import { CollisionWorld } from './collision.js';

const RADIUS = 0.28;
const STAND = 1.82;
const CROUCH = 1.18;
const STEP_UP = 0.36;
const GRAVITY = 12.5;
const JUMP = 4.45;
const WALK = 2.7;
const SPRINT = 5.1;
const SPAWN = { position: [0.95, 0, 8.75], yaw: 0.04, pitch: -0.07 };

export const inBasin = (x, z, basin) => x > basin.x0 && x < basin.x1 && z > basin.z0 && z < basin.z1;
export const basinAt = (x, z) => (inBasin(x, z, POOL) ? POOL : inBasin(x, z, WADE) ? WADE : null);

export class Player {
  constructor(world) {
    this.world = world;
    this.collision = new CollisionWorld(world.colliders);
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.events = []; // footsteps and splashes for the audio engine
    this.reset();
  }

  reset(position = SPAWN.position, yaw = SPAWN.yaw, pitch = SPAWN.pitch) {
    this.position.set(...position);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.height = STAND;
    this.grounded = true;
    this.surface = 'tile';
    this.mantle = null;
    this.stride = 0;
    this.bob = 0;
    this.eyeOffset = 0;
    this.submersion = 0;
    this.swimming = false;
    this.wasWet = 0;
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0022, -1.5, 1.5);
  }

  waterLevel() {
    const b = basinAt(this.position.x, this.position.z);
    if (!b) return null;
    const field = b === POOL ? this.world.ripples.pool : this.world.ripples.wade;
    return { basin: b, field, y: WATER_Y + heightAt(this.position.x, this.position.z, this.world.seconds) + field.sample(this.position.x, this.position.z) };
  }

  /** input: { forward, strafe, jump, jumpPressed, crouch, sprint } */
  update(dt, input) {
    if (this.mantle) return this.updateMantle(dt);
    const p = this.position;
    const water = this.waterLevel();
    const depth = water ? water.y - p.y : 0;
    const wasSubmerged = this.submersion;
    this.submersion = Math.max(0, depth);
    const swimming = !!water && depth > 1.12;
    if (this.submersion > 0.05 && wasSubmerged <= 0.05) {
      // entering the water throws a ring outward; a jump throws a splash too
      const force = Math.min(1, Math.max(0, -this.velocity.y) / 5);
      water.field.disturb(p.x, p.z, 0.34 + force * 0.3, 0.012 + 0.075 * force);
      if (this.velocity.y < -1.2) this.events.push({ type: 'splash', strength: force });
    }

    // crouch (only stand up again when there is headroom)
    const wantHeight = input.crouch && !swimming ? CROUCH : STAND;
    if (wantHeight < this.height || this.collision.free(p.x, p.y, p.z, RADIUS, wantHeight)) this.height = wantHeight;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wx = -sin * input.forward + cos * input.strafe;
    let wz = -cos * input.forward - sin * input.strafe;
    const length = Math.hypot(wx, wz);
    if (length > 1) {
      wx /= length;
      wz /= length;
    }

    if (swimming) {
      const speed = input.sprint ? 2.4 : 1.55;
      const pitchLift = Math.sin(this.pitch) * input.forward;
      const drag = 1 - Math.exp(-dt * 4);
      this.velocity.x += (wx * speed * Math.cos(this.pitch * 0.9) - this.velocity.x) * drag;
      this.velocity.z += (wz * speed * Math.cos(this.pitch * 0.9) - this.velocity.z) * drag;
      // float with the eyes just above the surface unless diving
      const floating = water.y - 1.46;
      let lift = 0;
      if (input.jump) lift = 1.5;
      else if (input.crouch) lift = -1.4;
      else if (pitchLift < -0.35) lift = pitchLift * speed;
      else lift = THREE.MathUtils.clamp((floating - p.y) * 2.2, -0.7, 0.9);
      if (p.y >= floating && lift > 0) lift = THREE.MathUtils.clamp((floating - p.y) * 3, -0.4, 0);
      this.velocity.y += (lift - this.velocity.y) * (1 - Math.exp(-dt * 3.2));
      if (input.jumpPressed || (input.jump && p.y >= floating - 0.12)) this.tryMantle(wx, wz, 1.85);
    } else {
      const wading = this.submersion > 0.08;
      let speed = this.height < STAND ? 1.35 : input.sprint ? SPRINT : WALK;
      if (wading) speed *= THREE.MathUtils.lerp(0.82, 0.5, Math.min(1, this.submersion));
      const accel = 1 - Math.exp(-dt * (this.grounded ? 12 : 2.4));
      this.velocity.x += (wx * speed - this.velocity.x) * accel;
      this.velocity.z += (wz * speed - this.velocity.z) * accel;
      this.velocity.y -= GRAVITY * (wading ? 0.7 : 1) * dt;
      if (input.jumpPressed) {
        if (!this.tryMantle(wx, wz, 1.5) && this.grounded) {
          this.velocity.y = JUMP * (wading ? 0.8 : 1);
          this.grounded = false;
        }
      } else if (input.jump && !this.grounded && this.velocity.y < 2.2) {
        this.tryMantle(wx, wz, 1.28);
      }
      if (this.mantle) return;
    }
    this.swimming = swimming;

    const before = p.clone();
    this.moveAxis(0, this.velocity.x * dt);
    this.moveAxis(2, this.velocity.z * dt);
    this.moveVertical(this.velocity.y * dt);
    if (p.y < -6) this.reset();

    // footsteps, strokes and the ripples they make
    const moved = Math.hypot(p.x - before.x, p.z - before.z);
    if (water && this.submersion > 0.04) {
      if (moved > 0.002 || Math.abs(this.velocity.y) > 0.3) {
        // alternate legs push the water as they stride, leaving expanding rings
        if (this.world.step60 % 7 === 0) {
          const leg = this.world.step60 % 14 === 0 ? 0.16 : -0.16;
          water.field.disturb(p.x - sin * 0.14 + cos * leg, p.z - cos * 0.14 - sin * leg, 0.24, Math.min(0.022, 0.008 + moved * 0.45));
        }
      } else if (this.world.step60 % 47 === 0) water.field.disturb(p.x, p.z, 0.3, 0.0022);
    }
    if (this.grounded || swimming) this.stride += moved;
    const strideLength = swimming ? 1.25 : this.height < STAND ? 0.55 : input.sprint ? 0.95 : 0.72;
    if (this.stride > strideLength) {
      this.stride = 0;
      const surface = swimming ? 'swim' : this.stepSurface();
      // feet stay damp for a few paces after crossing wet tile
      const damp = this.position.y < 0.1 ? Math.max(this.world.wetAt(this.position.x, this.position.z), this.wasWet / 7) : this.wasWet / 7;
      this.events.push({ type: 'step', surface, strength: input.sprint ? 1 : this.height < STAND ? 0.4 : 0.7, wet: Math.min(1, damp) });
    }
    const bobbing = this.grounded && !swimming ? Math.min(1, moved / dt / WALK) : 0;
    this.bob += (Math.abs(Math.sin((this.stride / strideLength) * Math.PI)) * bobbing - this.bob) * 0.35;
    const targetEye = this.height - (STAND - EYE_HEIGHT) - (this.height < STAND ? 0.06 : 0);
    this.eyeOffset += (targetEye - this.eyeOffset) * (this.eyeOffset === 0 ? 1 : 1 - Math.exp(-dt * 14));
  }

  stepSurface() {
    const p = this.position;
    if (this.submersion > 0.04) return 'water';
    const hall = Math.abs(p.x) > 5.2 && Math.abs(p.x) < 10 && p.z < 7.8 && p.y < 2;
    const passage = p.z < -11.1 && p.y < 2;
    const wet = this.world.wetAt(p.x, p.z) * (p.y < 0.1 ? 1 : 0);
    if (wet > 0.45) {
      this.wasWet = 6;
      return hall || passage ? 'wet-hall' : 'wet';
    }
    if (this.wasWet > 0) {
      this.wasWet--;
      return hall || passage ? 'wet-hall' : 'wet';
    }
    if (this.surface === 'tile') return hall || passage ? 'hall' : 'tile';
    return this.surface;
  }

  moveAxis(axis, delta) {
    if (!delta) return;
    const p = this.position;
    const next = p.clone();
    next.setComponent(axis, p.getComponent(axis) + delta);
    const hits = this.collision.query(next.x - RADIUS, p.y + 0.002, next.z - RADIUS, next.x + RADIUS, p.y + this.height, next.z + RADIUS);
    if (!hits.length) {
      p.copy(next);
      return;
    }
    // step up small ledges (stairs, coping, thresholds)
    const top = Math.max(...hits.map((b) => b.max[1]));
    if ((this.grounded || this.swimming) && top - p.y <= STEP_UP && this.collision.free(next.x, top + 0.001, next.z, RADIUS, this.height)) {
      p.set(next.x, top + 0.001, next.z);
      this.eyeOffset -= 0; // eased by the vertical smoothing below
      this.stepLift = (this.stepLift || 0) + (top - p.y);
      return;
    }
    for (const b of hits) {
      if (delta > 0) next.setComponent(axis, Math.min(next.getComponent(axis), b.min[axis] - RADIUS - 0.001));
      else next.setComponent(axis, Math.max(next.getComponent(axis), b.max[axis] + RADIUS + 0.001));
    }
    if ((next.getComponent(axis) - p.getComponent(axis)) * delta > 0) p.setComponent(axis, next.getComponent(axis));
    this.velocity.setComponent(axis, 0);
  }

  moveVertical(delta) {
    const p = this.position;
    let y = p.y + delta;
    if (delta <= 0) {
      const ground = this.collision.ground(p.x, p.z, p.y + 0.003, RADIUS - 0.02);
      if (y <= ground.height + 0.001) {
        if (!this.grounded && this.velocity.y < -3.5) this.events.push({ type: 'step', surface: this.stepSurface(), strength: 1.2 });
        y = ground.height + 0.001;
        this.velocity.y = 0;
        this.grounded = true;
        this.surface = ground.surface || 'tile';
      } else if (this.grounded && ground.height > p.y - STEP_UP && this.velocity.y <= 0) {
        // walk down steps without bouncing
        y = ground.height + 0.001;
        this.velocity.y = 0;
        this.surface = ground.surface || 'tile';
      } else {
        this.grounded = false;
      }
    } else {
      const hits = this.collision.query(p.x - RADIUS, p.y + 0.002, p.z - RADIUS, p.x + RADIUS, y + this.height, p.z + RADIUS).filter((b) => b.min[1] >= p.y + this.height - 0.02);
      if (hits.length) {
        y = Math.min(...hits.map((b) => b.min[1])) - this.height - 0.001;
        this.velocity.y = 0;
      }
      this.grounded = false;
    }
    p.y = y;
  }

  /** Climb onto a ledge in front of the player if one is within reach. */
  tryMantle(wx, wz, reach) {
    const p = this.position;
    let dx = wx;
    let dz = wz;
    if (Math.hypot(dx, dz) < 0.2) {
      dx = -Math.sin(this.yaw);
      dz = -Math.cos(this.yaw);
    }
    const len = Math.hypot(dx, dz);
    dx /= len;
    dz /= len;
    for (const ahead of [0.42, 0.62, 0.82]) {
      const x = p.x + dx * ahead;
      const z = p.z + dz * ahead;
      const ground = this.collision.ground(x, z, p.y + reach, 0.1, reach + 0.1);
      const rise = ground.height - p.y;
      if (!(rise > STEP_UP && rise <= reach)) continue;
      const height = this.collision.free(x, ground.height + 0.002, z, RADIUS, STAND) ? STAND : this.collision.free(x, ground.height + 0.002, z, RADIUS, CROUCH) ? CROUCH : 0;
      if (!height) continue;
      // there must be room to rise in place
      if (!this.collision.free(p.x, ground.height + 0.002, p.z, RADIUS * 0.6, CROUCH * 0.8)) continue;
      this.mantle = { from: p.clone(), to: new THREE.Vector3(x, ground.height + 0.002, z), t: 0, duration: 0.34 + rise * 0.22, surface: ground.surface };
      this.velocity.set(0, 0, 0);
      this.height = height;
      this.events.push({ type: this.submersion > 0.3 ? 'splash' : 'step', surface: ground.surface, strength: this.submersion > 0.3 ? 0.35 : 0.8 });
      return true;
    }
    return false;
  }

  updateMantle(dt) {
    const m = this.mantle;
    m.t = Math.min(1, m.t + dt / m.duration);
    const up = THREE.MathUtils.smootherstep(Math.min(1, m.t / 0.68), 0, 1);
    const over = THREE.MathUtils.smootherstep(Math.max(0, (m.t - 0.32) / 0.68), 0, 1);
    this.position.set(
      THREE.MathUtils.lerp(m.from.x, m.to.x, over),
      THREE.MathUtils.lerp(m.from.y, m.to.y, up) + Math.sin(m.t * Math.PI) * 0.06,
      THREE.MathUtils.lerp(m.from.z, m.to.z, over)
    );
    this.eyeOffset += (this.height - (STAND - EYE_HEIGHT) - this.eyeOffset) * 0.2;
    if (m.t >= 1) {
      this.mantle = null;
      this.grounded = true;
      this.surface = m.surface || 'tile';
      this.swimming = false;
      this.submersion = 0;
    }
  }

  apply(camera, dt = 1 / 60) {
    // ease out sudden step-ups so stairs feel smooth
    this.stepLift = (this.stepLift || 0) * Math.exp(-dt * 12);
    const eye = this.position.y + (this.eyeOffset || EYE_HEIGHT) - this.stepLift + this.bob * 0.028 - 0.014;
    camera.position.set(this.position.x, eye, this.position.z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
