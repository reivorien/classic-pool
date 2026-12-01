// Procedural soundscape. Everything is synthesised: water lapping along each side
// of the pool and trickling into the skimmers, a rooftop breeze, distant city
// air-conditioning and traffic, drips echoing in the tiled halls, soft footsteps
// for each surface, splashes, the muffle of being underwater and, for the film
// only, a faint warm shimmer. The same graph runs live and in an
// OfflineAudioContext.
import { mulberry } from '../materials/noise.js';
import { POOL, WADE, WATER_Y, SKIMMERS } from '../config.js';

const FOOTSTEPS = 0.372; // level of the foley bus against the ambience bed
const SHIMMER = 0.5; // level of the film pad when fully on

export function createSoundscape(ctx, { seed = 7 } = {}) {
  const random = mulberry(seed);
  const rate = ctx.sampleRate;

  const noiseBuffer = (seconds, colour) => {
    const buffer = ctx.createBuffer(1, Math.round(seconds * rate), rate);
    const d = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let brown = 0;
    for (let i = 0; i < d.length; i++) {
      const white = random() * 2 - 1;
      if (colour === 'white') d[i] = white;
      else if (colour === 'brown') {
        brown = (brown + 0.02 * white) / 1.02;
        d[i] = brown * 3.4;
      } else {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        d[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
      }
    }
    // crossfade the loop seam
    const fade = Math.round(rate * 0.05);
    for (let i = 0; i < fade; i++) d[i] = d[i] * (i / fade) + d[d.length - fade + i] * (1 - i / fade);
    return buffer;
  };
  const white = noiseBuffer(2.3, 'white');
  const pink = noiseBuffer(5.1, 'pink');
  const brown = noiseBuffer(6.7, 'brown');

  // ---- small builders ----
  const filter = (type, frequency, q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  };
  const gain = (value, to) => {
    const g = ctx.createGain();
    g.gain.value = value;
    if (to) g.connect(to);
    return g;
  };
  const panner = (value, to) => {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, value));
    p.connect(to);
    return p;
  };
  const loop = (buffer, offset = 0) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start(0, offset % buffer.duration);
    return src;
  };

  // ---- mix buses ----
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 8;
  limiter.ratio.value = 4;
  limiter.attack.value = 0.006;
  limiter.release.value = 0.3;
  limiter.connect(ctx.destination);
  const master = gain(0.95, limiter);
  const film = gain(1, master); // used to dip with the picture
  const submerge = filter('lowpass', 19000, 0.4); // the whole airborne world
  submerge.connect(film);
  const bed = gain(1.7, submerge);
  const foley = gain(FOOTSTEPS, submerge);
  const shimmer = gain(0, submerge);

  // tiled natatorium impulse response: dense early reflections, about 2 s tail
  const impulse = ctx.createBuffer(2, Math.round(rate * 2.0), rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = impulse.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / rate;
      const w = random() * 2 - 1;
      low += (w - low) * (0.6 - 0.42 * Math.min(1, t));
      d[i] = low * Math.exp(-t * 3.1) * Math.min(1, Math.max(0, (t - 0.008) / 0.012)) * 0.8;
    }
    for (const [at, g] of [[0.011, 0.5], [0.017, -0.4], [0.027, 0.34], [0.039, -0.26], [0.056, 0.2]]) d[Math.round((at + ch * 0.0017) * rate)] += g;
  }
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse;
  const reverbOut = gain(0.85, submerge);
  reverb.connect(reverbOut);
  const toReverb = gain(1, reverb);

  // ---- rooftop breeze ----
  const windGain = gain(0.1, bed);
  const windFilter = filter('bandpass', 300, 0.5);
  loop(pink).connect(windFilter).connect(windGain);
  const windAir = filter('bandpass', 1700, 0.35);
  const windAirGain = gain(0.05, windGain);
  loop(pink, 1.9).connect(windAir).connect(windAirGain);

  // ---- the city far below: air-conditioning plant and traffic ----
  const cityGain = gain(0.075, bed);
  loop(brown, 1.3).connect(filter('lowpass', 140)).connect(cityGain);
  const traffic = gain(0.28, cityGain);
  loop(pink, 2.6).connect(filter('bandpass', 380, 0.35)).connect(traffic);
  for (const [f, g] of [[58.2, 0.12], [116.9, 0.055], [175.3, 0.018]]) {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    o.start(0);
    o.connect(gain(g, cityGain));
  }

  // ---- the pool: four stretches of edge, each lapping on its own ----
  const emitter = (x, z, level, reach, verb = 0.16) => {
    const out = gain(0, bed);
    const pan = ctx.createStereoPanner();
    pan.connect(out);
    const send = gain(verb, toReverb);
    out.connect(send);
    return { x, z, level, reach, input: pan, pan, out, next: random() * 0.6 };
  };
  const midX = (POOL.x0 + POOL.x1) / 2;
  const midZ = (POOL.z0 + POOL.z1) / 2;
  const edges = [
    emitter(POOL.x0, midZ, 1.0, 2.4), emitter(POOL.x1, midZ, 1.0, 2.4), emitter(midX, POOL.z0, 0.8, 2.2), emitter(midX, POOL.z1, 0.85, 2.2),
    emitter((WADE.x0 + WADE.x1) / 2, (WADE.z0 + WADE.z1) / 2, 0.7, 1.6),
  ];
  edges.forEach((e, i) => {
    // a soft continuous slosh under the discrete laps
    const slosh = filter('bandpass', 330 + i * 47, 0.8);
    const level = gain(0.05, e.input);
    loop(brown, 0.9 + i * 1.1).connect(slosh).connect(level);
    e.slosh = level;
    e.tone = slosh;
    const glint = gain(0.006, e.input);
    loop(pink, 1.4 + i * 0.7).connect(filter('bandpass', 1450 + i * 130, 1.2)).connect(glint);
  });

  // ---- the deep, slow swell of the whole basin, decorrelated left and right ----
  const swell = gain(0, bed);
  [[-0.75, 0.9, 0.113], [0.75, 3.7, 0.157]].forEach(([side, offset, speed]) => {
    const level = gain(0.2, panner(side, swell));
    const heave = ctx.createOscillator();
    heave.frequency.value = speed;
    heave.connect(gain(0.11, level.gain));
    heave.start(0);
    loop(brown, offset).connect(filter('lowpass', 240, 0.6)).connect(filter('highpass', 55, 0.5)).connect(level);
  });

  // ---- skimmers: water slipping over the weir ----
  const skimmers = SKIMMERS.slice(0, 3).map(([x, z], i) => {
    const e = emitter(x, z, 0.55, 1.3, 0.1);
    const flow = gain(0.032, e.input);
    loop(pink, 2.2 + i).connect(filter('bandpass', 1750 + i * 260, 2.2)).connect(flow);
    loop(white, 0.4 + i * 0.5).connect(filter('bandpass', 3100 + i * 180, 3.5)).connect(gain(0.006, flow));
    e.flow = flow;
    e.next = random();
    return e;
  });

  // ---- tub jets ----
  const tubGain = gain(0, bed);
  loop(white, 1.1).connect(filter('bandpass', 700, 0.8)).connect(gain(0.055, tubGain));
  loop(brown, 4.2).connect(filter('lowpass', 340)).connect(gain(0.26, tubGain));

  // ---- drips in the tiled halls ----
  const dripGain = gain(0, submerge);
  const dripSend = gain(1.5, toReverb);
  dripGain.connect(dripSend);

  // ---- underwater, as a hydrophone hears it: deep basin resonance, the hum of
  // the filtration plant and a fine fizz of rising bubbles, all warm and dark ----
  const deepTone = filter('lowpass', 640, 0.5);
  deepTone.connect(film);
  const deep = gain(0, deepTone);
  loop(brown, 5.0).connect(filter('lowpass', 230, 1.0)).connect(gain(0.42, deep));
  loop(pink, 3.3).connect(filter('bandpass', 320, 1.4)).connect(gain(0.06, deep));
  loop(brown, 2.4).connect(filter('bandpass', 108, 5.5)).connect(gain(0.9, deep));
  loop(brown, 4.6).connect(filter('bandpass', 171, 7.0)).connect(gain(0.55, deep));
  for (const [f, level] of [[49.1, 0.05], [98.3, 0.032], [196.9, 0.01]]) {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    const throb = ctx.createOscillator();
    throb.frequency.value = 0.21 + level;
    const g = gain(level, deep);
    throb.connect(gain(level * 0.35, g.gain));
    throb.start(0);
    o.connect(g);
    o.start(0);
  }
  const fizzTone = filter('lowpass', 1150, 0.5);
  fizzTone.connect(film);
  const fizz = gain(0, fizzTone);

  // ---- the film's shimmer: a warm open chord that breathes ----
  const pad = filter('lowpass', 2100, 0.4);
  pad.connect(shimmer);
  const padSend = gain(0.8, toReverb);
  shimmer.connect(padSend);
  const chords = [
    [146.83, 220.0, 329.63, 369.99, 554.37], // D add9, major seventh on top
    [196.0, 246.94, 293.66, 369.99, 587.33], // G major seventh
  ];
  const swells = chords.map((notes, c) => {
    const bus = gain(c === 0 ? 1 : 0, pad);
    notes.forEach((f, i) => {
      for (const detune of [-5, 4]) {
        const o = ctx.createOscillator();
        o.type = i < 2 ? 'sine' : 'triangle';
        o.frequency.value = f;
        o.detune.value = detune + (random() - 0.5) * 3;
        const level = gain(0.0145 / (1 + i * 0.28), bus);
        // each voice breathes at its own slow pace
        const breath = ctx.createOscillator();
        breath.frequency.value = 0.035 + random() * 0.075;
        breath.connect(gain(0.0055 / (1 + i * 0.28), level.gain));
        breath.start(0);
        o.connect(panner((i % 2 ? 1 : -1) * (0.15 + i * 0.1) * Math.sign(detune), level));
        o.start(0);
      }
    });
    return bus;
  });
  // high partials that catch the light
  for (const [f, speed, side] of [[1174.66, 0.21, -0.6], [1479.98, 0.17, 0.55], [2349.32, 0.29, 0.2]]) {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    const level = gain(0.0016, pad);
    const tremolo = ctx.createOscillator();
    tremolo.frequency.value = speed;
    tremolo.connect(gain(0.0014, level.gain));
    tremolo.start(0);
    o.connect(panner(side, level));
    o.start(0);
  }

  // ---- one-shot building blocks ----
  const burst = (at, { type = 'bandpass', from = 800, to = from, q = 0.8, attack = 0.012, decay = 0.1, level = 0.2, out, buffer = pink }) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = filter(type, from, q);
    f.frequency.setValueAtTime(from, at);
    if (to !== from) f.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
    const g = ctx.createGain();
    g.gain.value = 0; // a new gain node sits at 1 until its first event: that clicks
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), at + attack);
    g.gain.setTargetAtTime(0, at + attack, decay / 3.2);
    src.connect(f).connect(g).connect(out);
    src.start(at, random() * Math.max(0, buffer.duration - 1.5));
    src.stop(at + attack + decay * 2.2);
  };
  const ping = (at, { freq = 440, to = freq, decay = 0.06, level = 0.1, type = 'sine', out, attack = 0.008 }) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), at + attack);
    g.gain.setTargetAtTime(0, at + attack, decay / 3.2);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + attack + decay * 2.2);
  };
  const bubble = (at, level, out) => {
    const f = 300 + random() * 650;
    ping(at, { freq: f, to: f * (1.45 + random() * 0.8), decay: 0.03 + random() * 0.05, level, out, attack: 0.007 });
  };

  /**
   * A footstep (or swimming stroke) on the given surface: heel, then sole.
   * `wet` (0..1) blends a dry ceramic pat into a damp slap.
   */
  function step(surface, at = ctx.currentTime, strength = 0.7, side = 0, wet = null) {
    const hall = surface === 'hall' || surface === 'wet-hall';
    const ceramic = ['tile', 'hall', 'wet', 'wet-hall'].includes(surface);
    const damp = wet ?? (surface === 'wet' || surface === 'wet-hall' ? 1 : 0);
    const to = ctx.createGain();
    to.connect(panner(side * 0.18 + (random() - 0.5) * 0.08, foley));
    // the halls answer softly; the open deck barely at all
    // the answer from the walls grows smoothly as the walker steps indoors
    const echo = gain(Math.max(hall ? 0.85 : 0.07, indoorNow * 0.85), toReverb);
    const send = gain(FOOTSTEPS, echo);
    to.connect(send);
    // never the same step twice: pitch, colour, weight and timing all wander
    const pitch = 0.82 + random() * 0.38;
    const colour = 0.76 + random() * 0.5;
    const s = strength * (0.8 + random() * 0.4);
    const roll = 0.03 + random() * 0.035;
    if (surface === 'swim') {
      burst(at, { type: 'lowpass', from: 800 * colour, to: 300, attack: 0.16, decay: 0.42, level: 0.2 * s, out: to });
      for (let i = 0; i < 4; i++) bubble(at + 0.12 + random() * 0.4, 0.02 * s, to);
      return;
    }
    if (surface === 'water') {
      burst(at, { from: 780 * colour, to: 300, q: 0.55, attack: 0.035, decay: 0.28, level: 0.4 * s, out: to });
      burst(at + roll, { type: 'lowpass', from: 2300 * colour, attack: 0.05, decay: 0.2, level: 0.08 * s, out: to });
      for (let i = 0; i < 3; i++) bubble(at + 0.06 + random() * 0.16, 0.037 * s, to);
      return;
    }
    // dry surfaces are a touch quieter than wet ones
    to.gain.value = 0.88 + 0.12 * (ceramic ? damp : 0);
    const heel = surface === 'metal' ? 250 : surface === 'wood' ? 170 : 96;
    ping(at, { freq: heel * pitch, to: heel * pitch * 0.66, attack: 0.012, decay: surface === 'wood' ? 0.1 : 0.06, level: 0.15 * s, out: to });
    if (ceramic) {
      const dry = 1 - damp;
      if (dry > 0.04) {
        // bare feet on dry ceramic: a muted pat of heel and sole
        burst(at + roll * 0.3, { from: 620 * colour, q: 0.8, attack: 0.011, decay: 0.05, level: 0.11 * s * dry, out: to });
        burst(at + roll, { from: 1500 * colour, q: 0.9, attack: 0.012, decay: 0.045, level: 0.075 * s * dry, out: to });
      }
      if (damp > 0.04) {
        // a soft damp slap
        burst(at + roll, { from: 920 * colour, to: 640 * colour, q: 0.75, attack: 0.014, decay: 0.1, level: 0.2 * s * damp, out: to });
        burst(at + roll + 0.016, { type: 'lowpass', from: 3000 * colour, attack: 0.022, decay: 0.08, level: 0.035 * s * damp, out: to });
        if (random() > 0.55) bubble(at + roll + 0.05, 0.018 * s * damp, to);
      }
    } else if (surface === 'concrete' || surface === 'stone') {
      burst(at + roll, { type: 'lowpass', from: (surface === 'stone' ? 1900 : 1250) * colour, attack: 0.012, decay: 0.065, level: 0.17 * s, out: to });
    } else if (surface === 'metal') {
      for (const [f, l, d] of [[390, 0.05, 0.16], [1040, 0.022, 0.1]]) ping(at + roll * 0.4, { freq: f * pitch, decay: d, level: l * s, out: to });
      burst(at + roll, { type: 'lowpass', from: 1800 * colour, decay: 0.05, level: 0.08 * s, out: to });
    } else if (surface === 'wood') {
      ping(at + roll, { freq: 300 * pitch, attack: 0.012, decay: 0.07, level: 0.05 * s, out: to });
      burst(at + roll, { type: 'lowpass', from: 1400 * colour, attack: 0.012, decay: 0.05, level: 0.09 * s, out: to });
    }
  }

  function splash(at = ctx.currentTime, strength = 1) {
    const to = gain(1, submerge);
    to.connect(gain(0.5, toReverb));
    burst(at, { from: 720, to: 240, q: 0.45, attack: 0.035, decay: 0.7, level: 0.34 * strength, out: to });
    burst(at + 0.05, { type: 'lowpass', from: 3600, to: 1500, attack: 0.07, decay: 0.55, level: 0.1 * strength, out: to });
    ping(at, { freq: 140, to: 52, attack: 0.02, decay: 0.22, level: 0.2 * strength, out: to });
    for (let i = 0; i < 20; i++) bubble(at + 0.1 + random() * 0.8, 0.028 * strength, to);
    for (let i = 0; i < 14; i++) bubble(at + 0.05 + random() * 0.9, 0.05 * strength, deep);
  }

  let indoorNow = 0;

  // ---- events produced a little ahead of the clock ----
  let nextGust = 0;
  let nextBubble = 0.4;
  let nextDrip = 0.9;
  let nextFizz = 0.3;
  let nextChord = 12;
  let chord = 0;
  function advance(until) {
    const now = () => ctx.currentTime;
    for (const e of edges) {
      while (e.next < until) {
        const at = Math.max(e.next, now());
        const f = 270 + random() * 360;
        // the water arrives, slaps the tile and drains back
        burst(at, { from: f, to: f * (1.5 + random() * 0.9), q: 1.0, attack: 0.1 + random() * 0.17, decay: 0.25 + random() * 0.45, level: 0.07 + random() * 0.15, out: e.input });
        if (random() > 0.5) burst(at + 0.1 + random() * 0.1, { type: 'lowpass', from: 1900 + random() * 900, attack: 0.05, decay: 0.2, level: 0.012 + random() * 0.022, out: e.input });
        if (random() > 0.62) bubble(at + 0.12 + random() * 0.28, 0.008 + random() * 0.018, e.input);
        // small bright ripples ticking along the tile
        for (let k = 0; k < 2; k++) {
          if (random() > 0.45) burst(at + 0.2 + random() * 0.5, { from: 1900 + random() * 1500, to: 2600 + random() * 1600, q: 2.4, attack: 0.018, decay: 0.05 + random() * 0.06, level: 0.006 + random() * 0.012, out: e.input });
        }
        if (random() > 0.84) ping(at + 0.14, { freq: 190 + random() * 120, to: 130, attack: 0.02, decay: 0.14, level: 0.045, out: e.input });
        e.next += 0.45 + random() * random() * 2.3;
      }
    }
    for (const e of skimmers) {
      while (e.next < until) {
        const at = Math.max(e.next, now());
        bubble(at, 0.012 + random() * 0.02, e.input);
        e.next += 0.07 + random() * random() * 0.5;
      }
    }
    while (nextGust < until) {
      const at = Math.max(nextGust, now());
      windFilter.frequency.setTargetAtTime(230 + random() * 260, at, 2.2);
      windAirGain.gain.setTargetAtTime(0.025 + random() * 0.06, at, 2.0);
      traffic.gain.setTargetAtTime(0.18 + random() * 0.24, at, 2.8);
      for (const e of edges) {
        e.slosh.gain.setTargetAtTime(0.032 + random() * 0.045, at, 1.3);
        e.tone.frequency.setTargetAtTime(260 + random() * 260, at, 1.6);
      }
      for (const e of skimmers) e.flow.gain.setTargetAtTime(0.02 + random() * 0.026, at, 0.7);
      nextGust += 1.6 + random() * 2.4;
    }
    while (nextBubble < until) {
      const at = Math.max(nextBubble, now());
      bubble(at, 0.018 + random() * 0.028, panner(random() - 0.5, tubGain));
      if (random() > 0.8) bubble(at + random() * 0.2, 0.03, panner(random() * 1.2 - 0.6, deep));
      nextBubble += 0.05 + random() * 0.14;
    }
    while (nextFizz < until) {
      const at = Math.max(nextFizz, now());
      // little runs of rising bubbles
      const n = 1 + Math.floor(random() * 5);
      const side = panner(random() * 1.4 - 0.7, fizz);
      let f = 480 + random() * 520;
      for (let i = 0; i < n; i++) {
        ping(at + i * (0.018 + random() * 0.03), { freq: f, to: f * (1.3 + random() * 0.35), attack: 0.007, decay: 0.02 + random() * 0.03, level: 0.005 + random() * 0.009, out: side });
        f *= 1.05 + random() * 0.18;
      }
      nextFizz += 0.07 + random() * random() * 0.5;
    }
    while (nextDrip < until) {
      const at = Math.max(nextDrip, now());
      drip(at, 0.6 + random() * 0.4, random() * 1.4 - 0.7);
      nextDrip += 1.9 + random() * 3.4;
    }
    while (nextChord < until) {
      const at = Math.max(nextChord, now());
      chord = 1 - chord;
      swells.forEach((bus, i) => bus.gain.setTargetAtTime(i === chord ? 1 : 0, at, 2.6));
      nextChord += 12.5;
    }
  }

  /** One drop falling into a wet floor somewhere down the hall. */
  function drip(at = ctx.currentTime, strength = 1, side = 0) {
    const out = panner(side, dripGain);
    const f = 760 + random() * 520;
    ping(at, { freq: f, to: f * (1.7 + random() * 0.5), attack: 0.004, decay: 0.05, level: 0.05 * strength, out });
    burst(at, { from: 2400 + random() * 800, q: 1.5, attack: 0.004, decay: 0.02, level: 0.012 * strength, out });
  }

  const nearness = (x, z, p, reach) => 1 / (1 + (Math.hypot(x - p.x, z - p.z, Math.max(0, p.y - 0.2) * 0.9) / reach) ** 2);

  let muted = false;
  return {
    ctx,
    step,
    splash,
    drip,
    advance,
    /** Set the mix for where the listener is (see listenerScene). */
    setScene({ position, indoor = 0, submerged = 0, yaw = 0 }, at = ctx.currentTime, glide = 0.18) {
      const set = (param, value, k = glide) => param.setTargetAtTime(value, at, k);
      indoorNow = indoor;
      const open = 1 - indoor * 0.86;
      // the breeze eases in as you leave the shelter of a hall, and stiffens up on the roofs
      const aloft = Math.max(0, Math.min(1, (position.y - 2.6) / 2.4));
      set(windGain.gain, (0.1 + aloft * 0.045) * open + 0.008, 0.55);
      set(cityGain.gain, 0.065 * (1 - indoor * 0.6), 0.45);
      set(swell.gain, 0.85 * nearness((POOL.x0 + POOL.x1) / 2, (POOL.z0 + POOL.z1) / 2, position, 4.6) * (1 - indoor * 0.6), 0.4);
      const right = [Math.cos(yaw), -Math.sin(yaw)];
      for (const e of [...edges, ...skimmers]) {
        const dx = e.x - position.x;
        const dz = e.z - position.z;
        const d = Math.hypot(dx, dz) || 1;
        set(e.pan.pan, Math.max(-0.85, Math.min(0.85, ((dx * right[0] + dz * right[1]) / d) * Math.min(1, d / 1.2))));
        // walls muffle the pool from inside the halls
        set(e.out.gain, e.level * nearness(e.x, e.z, position, e.reach) * (1 - indoor * 0.55) * 1.5);
      }
      set(tubGain.gain, 0.42 * nearness((WADE.x0 + WADE.x1) / 2, (WADE.z0 + WADE.z1) / 2, position, 1.5));
      set(toReverb.gain, 0.55 + indoor * 0.75);
      set(dripGain.gain, indoor * 0.9, 0.35);
      // going under: the world closes over your ears in about a quarter second
      set(submerge.frequency, submerged ? 360 : 19000, 0.07);
      set(deep.gain, submerged ? 0.62 : 0, 0.11);
      set(fizz.gain, submerged ? 1 : 0, 0.14);
    },
    /** 1 brings in the film's shimmer, 0 leaves only the natural world. */
    setMood(value, at = ctx.currentTime) {
      shimmer.gain.setTargetAtTime(value * SHIMMER, at, 1.4);
    },
    setDip(value, at = ctx.currentTime) {
      film.gain.setTargetAtTime(value, at, 0.09);
    },
    setMuted(value) {
      muted = value;
      master.gain.setTargetAtTime(value ? 0 : 0.95, ctx.currentTime, 0.04);
    },
    get muted() {
      return muted;
    },
  };
}

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const underWater = (p) => [POOL, WADE].some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1) && p.y < WATER_Y - 0.02;

/** Mix parameters for a listener at world position p facing `yaw`. */
export function listenerScene(p, { submerged = null, yaw = 0 } = {}) {
  const hall = smooth(4.8, 5.9, Math.abs(p.x)) * (1 - smooth(9.9, 10.3, Math.abs(p.x))) * (1 - smooth(7.6, 8.2, p.z));
  const passage = 1 - smooth(-11.6, -10.8, p.z);
  const indoor = Math.max(hall, passage) * (1 - smooth(2.9, 3.4, p.y));
  return { position: { x: p.x, y: p.y, z: p.z }, indoor, submerged: submerged ?? underWater(p) ? 1 : 0, yaw };
}

/**
 * Integrated loudness in LUFS (ITU-R BS.1770 weighting and gating) of 48 kHz
 * channel data.
 */
export function loudness(channels, rate = 48000) {
  const biquad = (x, b, a) => {
    const y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = b[0] * x[i] + b[1] * (x[i - 1] || 0) + b[2] * (x[i - 2] || 0) - a[0] * (y[i - 1] || 0) - a[1] * (y[i - 2] || 0);
    return y;
  };
  const weighted = channels.map((x) => biquad(
    biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]),
    [1, -2, 1], [-1.99004745483398, 0.99007225036621]
  ));
  const block = Math.round(rate * 0.4);
  const hop = Math.round(rate * 0.1);
  const powers = [];
  for (let from = 0; from + block <= weighted[0].length; from += hop) {
    let sum = 0;
    for (const d of weighted) for (let i = from; i < from + block; i++) sum += d[i] * d[i];
    powers.push(sum / block);
  }
  const lufs = (p) => -0.691 + 10 * Math.log10(p + 1e-12);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  const audible = powers.filter((p) => lufs(p) > -70);
  const gate = lufs(mean(audible)) - 10;
  return lufs(mean(audible.filter((p) => lufs(p) > gate)));
}

/**
 * Bring a mix to `target` LUFS, holding every sample under `ceiling` with a
 * look-ahead limiter (no clipping, no clicks).
 */
export function master(channels, { target = -19, ceiling = 0.74, rate = 48000 } = {}) {
  const gainUp = Math.pow(10, (target - loudness(channels, rate)) / 20);
  const n = channels[0].length;
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (const d of channels) peak = Math.max(peak, Math.abs(d[i] * gainUp));
    need[i] = peak > ceiling ? ceiling / peak : 1;
  }
  // the lowest gain needed within the next few milliseconds
  const ahead = Math.round(rate * 0.006);
  const held = new Float32Array(n);
  const queue = [];
  let head = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (queue.length > head && need[queue[queue.length - 1]] >= need[i]) queue.pop();
    queue.push(i);
    while (queue[head] > i + ahead) head++;
    held[i] = need[queue[head]];
  }
  // slow release, then a short average so the gain never steps
  const release = 1 - Math.exp(-1 / (rate * 0.12));
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = Math.min(held[i], g + (1 - g) * release);
    held[i] = g;
  }
  let sum = 0;
  const eased = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    sum += held[i];
    if (i >= ahead) sum -= held[i - ahead];
    eased[i] = sum / Math.min(i + 1, ahead);
  }
  for (const d of channels) for (let i = 0; i < n; i++) d[i] *= gainUp * Math.min(eased[i], need[i]);
}

/** 16-bit PCM WAV bytes from an AudioBuffer. */
export function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytes = new ArrayBuffer(44 + frames * channels * 2);
  const view = new DataView(bytes);
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + frames * channels * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, frames * channels * 2, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      view.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true);
      o += 2;
    }
  }
  return new Uint8Array(bytes);
}
