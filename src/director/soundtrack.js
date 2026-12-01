// Sound cues and mix automation for the film, shared by live Director Mode and
// the offline WAV render so picture and sound stay locked.
import { TIMELINE, DURATION, evaluate, segmentAt } from './director.js';
import { listenerScene } from '../audio/soundscape.js';

export const CUES = (() => {
  const cues = [];
  const segment = (id) => TIMELINE.find((s) => s.id === id);
  // bare feet down the locker passage, matching the dolly
  const corridor = segment('corridor');
  for (let t = 0.7, i = 0; t < corridor.seconds - 0.6; t += 0.88 + (i % 3) * 0.06, i++) {
    const wet = t > corridor.seconds * 0.7;
    cues.push({ at: corridor.start + t, type: 'step', surface: wet ? 'wet-hall' : 'hall', strength: 0.62, side: i % 2 ? 1 : -1 });
  }
  cues.push({ at: corridor.start + 1.35, type: 'drip', strength: 0.9, side: -0.55 });
  cues.push({ at: corridor.start + 4.6, type: 'drip', strength: 0.7, side: 0.6 });
  // drops falling beside the ladder
  const waterline = segment('waterline');
  cues.push({ at: waterline.start + 2.2, type: 'step', surface: 'water', strength: 0.3, side: 1 });
  cues.push({ at: waterline.start + 5.3, type: 'step', surface: 'water', strength: 0.2, side: 1 });
  return cues.sort((a, b) => a.at - b.at);
})();

/** Apply the mix for film time `t` at audio time `at`. */
export function filmScene(audio, t, at) {
  const state = evaluate(t);
  const yaw = Math.atan2(state.position.x - state.target.x, state.position.z - state.target.z);
  audio.setScene(listenerScene(state.position, { yaw }), at, 0.12);
  audio.setMood(1, at);
  const s = segmentAt(t);
  const local = (((t % DURATION) + DURATION) % DURATION) - s.start;
  const edge = Math.min(local, s.seconds - local);
  audio.setDip(edge < 0.22 && s !== TIMELINE[0] ? 0.6 : 1, at);
}

export function playCue(audio, cue, at) {
  if (cue.type === 'drip') audio.drip(at, cue.strength, cue.side);
  else audio.step(cue.surface, at, cue.strength, cue.side);
}
