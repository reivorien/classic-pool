// Entry point: boot, modes (walk, director, still composition, photo), input,
// audio and the capture hooks used by the tools.
//
//   ?mode=walk|director  ?cam=hero|corridor|waterline|submerged|rooftop
//   ?hud=0
import * as THREE from 'three/webgpu';
import { createWorld, STEP } from './world.js';
import { SHOTS, SHOT_ORDER } from './director/shots.js';
import { evaluate, lensFor, TIMELINE, DURATION } from './director/director.js';
import { CUES, filmScene, playCue } from './director/soundtrack.js';
import { Player } from './player/controller.js';
import { createSoundscape, listenerScene, loudness } from './audio/soundscape.js';
import { createHud } from './ui/hud.js';
import { installFilm } from './capture/film.js';
import { installWorldTaste } from './world-taste-hook.js';

const query = new URLSearchParams(location.search);
const hud = createHud({ enabled: query.get('hud') !== '0' });
const capture = query.has('capture');
const PHOTO_SAMPLES = 64;

/** Window size, never so small that a half-resolution target rounds to nothing. */
const viewWidth = () => Math.max(64, innerWidth);
const viewHeight = () => Math.max(64, innerHeight);

/** Pixel ratio capped at 2, never below 1, and held near 1080p-class cost. */
function pixelRatio() {
  const budget = Math.sqrt((1920 * 1200) / (viewWidth() * viewHeight()));
  return Math.max(1, Math.min(devicePixelRatio || 1, 2, budget));
}

async function boot() {
  if (!navigator.gpu || !(await navigator.gpu.requestAdapter())) {
    hud.fail('Classic Pool needs WebGPU. Use a current Chrome, Edge or Safari with WebGPU enabled.');
    throw new Error('WebGPU is not available');
  }
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(viewWidth(), viewHeight());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.prepend(renderer.domElement);
  await renderer.init();

  const camParam = SHOTS[query.get('cam')] ? query.get('cam') : null;
  const world = await createWorld(renderer, {
    onProgress: (label, p) => {
      window.__progress = [label, p];
      hud.progress(label, p);
    },
  });
  const { camera, pipeline } = world;
  camera.aspect = viewWidth() / viewHeight();
  camera.updateProjectionMatrix();
  for (const line of world.log) console.info(`[boot] ${line}`);
  window.__stats = world.stats;
  window.__world = world;

  // ---------------- state ----------------
  const player = new Player(world);
  let mode = query.get('mode') === 'director' ? 'director' : camParam ? 'still' : 'walk';
  let still = camParam || 'hero';
  let filmTime = TIMELINE.find((s) => s.id === (camParam || 'hero'))?.start ?? 0;
  let photo = false;
  let timeScale = 1;
  let audio = null;
  let muted = false;
  let cueCursor = filmTime;
  const keys = new Set();
  let jumpPressed = false;
  const film = { position: new THREE.Vector3(), target: new THREE.Vector3() };
  const locked = () => document.pointerLockElement === renderer.domElement;

  const setFov = (fov) => {
    if (Math.abs(camera.fov - fov) < 1e-3) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };
  const walkFov = () => THREE.MathUtils.clamp(68 - (camera.aspect - 1.6) * 6, 58, 76);

  const showStill = (name) => {
    mode = 'still';
    still = name;
    const shot = SHOTS[name];
    camera.position.set(...shot.still.position);
    camera.lookAt(...shot.still.target);
    setFov(shot.fov);
    world.exposureScale = shot.exposure ?? 1;
    pipeline.fade.value = 1;
    pipeline.vignette.value = shot.vignette ?? 0.14;
    pipeline.setLens(lensFor(shot, camera.position));
    pipeline.restart();
  };

  const toWalk = () => {
    mode = 'walk';
    world.exposureScale = 1;
    pipeline.fade.value = 1;
    pipeline.vignette.value = 0.1;
    pipeline.setLens(null);
    setFov(walkFov());
  };

  /** Hand the current viewpoint to the walking player. */
  const startWalking = () => {
    if (mode === 'walk') return;
    if (mode === 'still') {
      const eye = camera.position;
      const direction = camera.getWorldDirection(new THREE.Vector3());
      let yaw = Math.atan2(-direction.x, -direction.z);
      let pitch = Math.asin(THREE.MathUtils.clamp(direction.y, -1, 1));
      // elevated or over-water viewpoints drop onto the nearest walkable spot
      const spots = { rooftop: [7.4, 3.36, 6.2], waterline: [-2.9, 0.02, 3.4], submerged: [2.4, -1.5, -0.2] };
      const feet = spots[still] ?? [eye.x, Math.max(0.01, player.collision.ground(eye.x, eye.z, eye.y, 0.2, 12).height || 0), eye.z];
      if (still === 'rooftop') {
        yaw = 0.55;
        pitch = -0.28;
      }
      player.reset(feet, yaw, pitch);
    }
    toWalk();
  };

  const startDirector = (id = null) => {
    mode = 'director';
    if (id) filmTime = TIMELINE.find((s) => s.id === id).start;
    cueCursor = filmTime - 0.001;
    pipeline.restart();
    if (locked()) document.exitPointerLock();
  };

  // ---------------- photo mode ----------------
  const applySize = () => {
    // photo mode supersamples above display resolution while frozen
    renderer.setPixelRatio(photo ? Math.min(2.5, pixelRatio() * 1.5) : pixelRatio());
    renderer.setSize(viewWidth(), viewHeight());
    pipeline.restart();
  };
  const togglePhoto = () => {
    photo = !photo;
    pipeline.fade.value = 1;
    applySize();
    if (!photo) hud.toast('Photo mode off', 900);
  };

  // ---------------- audio ----------------
  const unlockAudio = () => {
    if (!audio) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      audio = createSoundscape(ctx);
      audio.setMuted(muted);
      cueCursor = filmTime;
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
  };

  // ---------------- input ----------------
  renderer.domElement.addEventListener('click', () => {
    unlockAudio();
    if (photo) return;
    if (mode !== 'walk') startWalking();
    renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  });
  addEventListener('mousemove', (e) => {
    if (locked() && mode === 'walk' && !photo) player.look(e.movementX, e.movementY);
  });
  addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.metaKey) return;
    if (locked() && (e.ctrlKey || e.code === 'Space')) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyH') togglePhoto();
    else if (e.code === 'KeyM') {
      muted = !muted;
      audio?.setMuted(muted);
      hud.toast(muted ? 'Sound off' : 'Sound on', 900);
    } else if (photo) return;
    else if (e.code === 'KeyC') {
      // leaving the film resumes walking from where the player last stood
      if (mode === 'director') toWalk();
      else startDirector();
    } else if (/^(Digit|Numpad)[1-5]$/.test(e.code)) {
      startDirector(SHOT_ORDER[Number(e.code.slice(-1)) - 1]);
    } else if (e.code === 'Space') {
      jumpPressed = true;
      if (mode === 'still') startWalking();
    } else if (/^Key[WASD]$/.test(e.code) && mode === 'still') startWalking();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  // Ctrl+W would close the tab mid-walk: ask first while the mouse is captured
  addEventListener('beforeunload', (e) => {
    if (locked()) e.preventDefault();
  });
  const fit = () => {
    camera.aspect = viewWidth() / viewHeight();
    camera.updateProjectionMatrix();
    if (mode === 'walk') setFov(walkFov());
    applySize();
  };
  addEventListener('resize', fit);

  const input = () => {
    const down = (...codes) => codes.some((c) => keys.has(c));
    const state = {
      forward: (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0),
      strafe: (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0),
      jump: down('Space'),
      jumpPressed,
      crouch: down('ControlLeft', 'ControlRight'),
      sprint: down('ShiftLeft', 'ShiftRight'),
    };
    jumpPressed = false;
    return state;
  };

  // ---------------- simulation ----------------
  const tick = () => {
    world.step();
    if (mode === 'walk') {
      player.update(STEP, input());
      player.apply(camera, STEP);
      adapt(STEP);
    } else if (mode === 'director') {
      filmTime = (filmTime + STEP) % DURATION;
      evaluate(filmTime, film);
      camera.position.copy(film.position);
      setFov(film.fov);
      camera.lookAt(film.target);
      world.exposureScale = film.exposure;
      pipeline.fade.value = film.fade;
      pipeline.vignette.value = film.vignette;
      pipeline.setLens(film.lens);
    }
  };

  /** Eye adaptation while walking: open up in the shaded halls, close down outside. */
  let adaptation = 1;
  const adapt = (dt) => {
    const { indoor } = listenerScene(camera.position);
    const goal = 1 + indoor * 0.75;
    adaptation += (goal - adaptation) * (1 - Math.exp(-dt * 1.6));
    world.exposureScale = adaptation;
  };

  const facing = new THREE.Vector3();
  const sound = () => {
    const events = player.events.splice(0);
    if (!audio || audio.ctx.state !== 'running') return;
    const now = audio.ctx.currentTime;
    if (mode === 'director') {
      filmScene(audio, filmTime, now);
      if (filmTime < cueCursor) cueCursor = -0.001;
      for (const cue of CUES) if (cue.at > cueCursor && cue.at <= filmTime) playCue(audio, cue, now);
      cueCursor = filmTime;
    } else {
      // walking is purely the natural world: no film shimmer
      audio.setDip(1, now);
      audio.setMood(0, now);
      const heading = camera.getWorldDirection(facing);
      audio.setScene(listenerScene(camera.position, { submerged: world.submerged(), yaw: Math.atan2(-heading.x, -heading.z) }), now);
    }
    for (const event of events) {
      if (event.type === 'splash') audio.splash(now, event.strength);
      else audio.step(event.surface, now, event.strength, 0, event.wet ?? null);
    }
    audio.advance(now + 0.5);
  };

  const timer = new THREE.Timer();
  let accumulator = 0;
  const loop = () => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.1);
    hud.update({ walking: mode === 'walk', locked: locked(), director: mode === 'director', photo });
    if (photo) {
      // converge, then hold the finished picture
      if (pipeline.samples < PHOTO_SAMPLES) {
        world.prepare();
        pipeline.accumulate(() => world.mirrors());
        if (pipeline.samples === PHOTO_SAMPLES) console.info('[photo] converged');
      }
      pipeline.present();
      return;
    }
    accumulator = Math.min(accumulator + delta * timeScale, 0.1);
    while (accumulator >= STEP) {
      tick();
      accumulator -= STEP;
    }
    sound();
    world.render();
  };

  // the window may have been resized, or only just shown, while the world loaded
  fit();

  // settle the water before the first visible frame
  for (let i = 0; i < 90; i++) world.step();
  if (mode === 'still') showStill(still);
  else if (mode === 'director') startDirector(camParam);
  else {
    player.apply(camera);
    setFov(walkFov());
  }
  hud.ready();

  // ---------------- tool hooks ----------------
  // the visual check's slow-motion strip is taken beside the ladder
  const checkShots = { ...SHOTS, motion: SHOTS.waterline };
  installWorldTaste({
    camera,
    cameras: Object.fromEntries(Object.entries(checkShots).map(([k, v]) => [k, { position: v.still.position, target: v.still.target, fov: v.fov }])),
    setTimeScale: (s) => (timeScale = s),
    beforeShot: (name) => {
      const shot = checkShots[name];
      mode = 'still';
      still = name;
      world.exposureScale = shot.exposure ?? 1;
      pipeline.fade.value = 1;
      pipeline.vignette.value = shot.vignette ?? 0.14;
      pipeline.setLens(lensFor(shot, new THREE.Vector3(...shot.still.position)));
    },
  });
  if (query.has('pos')) {
    // free viewpoint for development: ?pos=x,y,z&look=x,y,z&fov=
    mode = 'still';
    pipeline.setLens(null);
    camera.position.set(...query.get('pos').split(',').map(Number));
    camera.lookAt(...(query.get('look') || '0,0,0').split(',').map(Number));
    if (query.has('fov')) setFov(Number(query.get('fov')));
  }

  /** GPU time per frame, measured by draining the queue after each frame. */
  window.__benchmark = async (frames = 30) => {
    renderer.setAnimationLoop(null);
    const queue = renderer.backend.device.queue;
    const times = [];
    for (let i = 0; i < frames + 4; i++) {
      const t0 = performance.now();
      renderer._nodes.nodeFrame.update();
      tick();
      world.render();
      await queue.onSubmittedWorkDone();
      if (i >= 4) times.push(performance.now() - t0);
    }
    renderer.setAnimationLoop(loop);
    times.sort((a, b) => a - b);
    return { median: +times[Math.floor(frames / 2)].toFixed(1), p90: +times[Math.floor(frames * 0.9)].toFixed(1) };
  };
  window.__app = {
    player,
    get mode() {
      return mode;
    },
    get audioState() {
      return audio?.ctx.state ?? 'none';
    },
    walk: startWalking,
    director: startDirector,
    still: showStill,
    photo: togglePhoto,
    /** Drive the player for tests: hold `input` for `seconds`. */
    drive(controls, seconds) {
      mode = 'walk';
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        world.step();
        player.update(STEP, { forward: 0, strafe: 0, jump: false, crouch: false, sprint: false, ...controls, jumpPressed: i === 0 && !!controls.jumpPressed });
      }
      player.apply(camera);
      return { position: player.position.toArray().map((v) => +v.toFixed(2)), grounded: player.grounded, swimming: player.swimming, mantle: !!player.mantle, surface: player.surface };
    },
  };

  if (capture) {
    window.__film = installFilm({ renderer, world, camera });
    window.__sound = { createSoundscape, listenerScene, loudness };
  } else {
    renderer.setAnimationLoop(loop);
  }
  window.__ready = true;
}

boot().catch((error) => {
  console.error(error);
  window.__error = String(error?.stack || error);
});
