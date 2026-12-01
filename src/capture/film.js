// Offline film rendering, driven frame by frame from tools/render-video.mjs:
// simulation time advances exactly 1/60 s per frame, every frame is
// supersampled, and pixels and the soundtrack are posted to the encoder.
import * as THREE from 'three/webgpu';
import { evaluate, DURATION, TIMELINE } from '../director/director.js';
import { CUES, filmScene, playCue } from '../director/soundtrack.js';
import { createSoundscape, encodeWav, master } from '../audio/soundscape.js';

export function installFilm({ renderer, world, camera }) {
  const { pipeline } = world;
  let target = null;
  let upload = Promise.resolve();
  const state = { position: new THREE.Vector3(), target: new THREE.Vector3() };

  const pose = (t) => {
    evaluate(t, state);
    camera.position.copy(state.position);
    if (camera.fov !== state.fov) {
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(state.target);
    world.exposureScale = state.exposure;
    world.pipeline.fade.value = state.fade;
    world.pipeline.vignette.value = state.vignette;
    world.pipeline.setLens(state.lens);
  };

  return {
    duration: DURATION,
    /** Times of the picture cuts, in seconds. */
    cuts: TIMELINE.slice(1).map((s) => s.start),

    begin({ width = 1920, height = 1080, from = 0 } = {}) {
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      target = new THREE.RenderTarget(width, height, { type: THREE.UnsignedByteType, depthBuffer: false });
      world.reset();
      pose(from);
      for (let i = 0; i < Math.round(from * 60); i++) world.step();
    },

    /** Show the film frame at `t` seconds on screen (for checks). */
    preview(t, samples = 12) {
      pose(t);
      for (let i = 0; i < 30; i++) world.step();
      for (let i = 0; i < 8; i++) {
        renderer._nodes.nodeFrame.update();
        world.prepare();
      }
      pipeline.restart();
      for (let s = 0; s < samples; s++) pipeline.accumulate(() => world.mirrors());
      pipeline.present();
      return state.title;
    },

    /** Render frame `index` (60 fps) and post its RGBA bytes to `sink`. */
    async frame(index, { samples = 6, sink }) {
      const started = performance.now();
      pose(index / 60);
      world.step();
      world.prepare();
      pipeline.restart();
      // the half-resolution mirrors only need every other jitter position
      for (let s = 0; s < samples; s++) pipeline.accumulate(s % 2 === 0 ? () => world.mirrors() : () => {});
      pipeline.present(target);
      const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height);
      const rendered = performance.now();
      // A Blob body uploads several times faster than a typed array under browser
      // automation. Uploads stay in order but overlap the next frame's rendering.
      const body = new Blob([new Uint8Array(pixels.buffer, pixels.byteOffset, target.width * target.height * 4)]);
      await upload;
      const waited = performance.now() - rendered;
      upload = fetch(`${sink}/frame?index=${index}`, { method: 'POST', body }).then((response) => {
        if (!response.ok) throw new Error(`encoder rejected frame ${index}`);
      });
      return { render: rendered - started, send: waited };
    },

    /** Wait for the last frame to reach the encoder. */
    async flush() {
      await upload;
    },

    /** Render the soundtrack for [from, from + seconds] and post it as WAV. */
    async audio({ from = 0, seconds = DURATION, sink }) {
      const rate = 48000;
      const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
      const audio = createSoundscape(ctx, { seed: 41 });
      for (let t = 0; t < seconds; t += 0.1) filmScene(audio, from + t, t);
      for (const cue of CUES) {
        const at = cue.at - from;
        if (at >= 0 && at < seconds) playCue(audio, cue, at);
      }
      audio.advance(seconds);
      const rendered = await ctx.startRendering();
      // a comfortable, even loudness with the peaks held below -2.5 dBFS
      master(Array.from({ length: rendered.numberOfChannels }, (_, c) => rendered.getChannelData(c)), { target: -19, rate });
      // gentle fades at the head and tail of the film
      for (let c = 0; c < rendered.numberOfChannels; c++) {
        const d = rendered.getChannelData(c);
        const head = Math.round(rate * 0.25);
        const tail = Math.round(rate * 1.2);
        for (let i = 0; i < head; i++) d[i] *= i / head;
        for (let i = 0; i < tail; i++) d[d.length - 1 - i] *= i / tail;
      }
      const response = await fetch(`${sink}/audio`, { method: 'POST', body: encodeWav(rendered) });
      if (!response.ok) throw new Error('encoder rejected the soundtrack');
    },
  };
}
