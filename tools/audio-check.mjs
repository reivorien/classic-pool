// Offline audio check of the built page (sound only: no frames are rendered).
//   npm run build && npm run check-audio [-- --wav render-tmp/soundtrack-check.wav]
//
// 1. Film soundtrack: peak at or below -2 dBFS, no clipped samples, no clicks.
// 2. Walking beside the pool: each footstep's loudest 50 ms against the ambience
//    bed, and how much quieter that is than the first version's mix.
// 3. Going under: how far and how fast the high frequencies fall.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const wavOut = opt('wav', null);
// loudest 50 ms of a step minus bed RMS (dB), measured on the first version with
// the same method before its mix was changed
const FIRST_MIX = { tile: -4.6, wet: -2.1, hall: -4.6, water: -3.1 };

const dist = path.resolve('dist/index.html');
if (!fs.existsSync(dist)) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(2);
}
let wav = null;
const server = http.createServer((request, response) => {
  if (request.method === 'GET') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    fs.createReadStream(dist).pipe(response);
    return;
  }
  const chunks = [];
  request.on('data', (c) => chunks.push(c));
  request.on('end', () => {
    wav = Buffer.concat(chunks);
    response.writeHead(200).end('ok');
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await launchGPU();
let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}  ${detail}`);
};
const db = (v) => 20 * Math.log10(v + 1e-12);

/** Sudden jumps that stand far outside the surrounding signal. */
function clicks(channels, rate) {
  const found = [];
  for (const x of channels) {
    const d = new Float64Array(x.length);
    for (let i = 2; i < x.length; i++) d[i] = x[i] - 2 * x[i - 1] + x[i - 2];
    const sum = new Float64Array(x.length + 1);
    for (let i = 0; i < x.length; i++) sum[i + 1] = sum[i] + d[i] * d[i];
    const span = (a, b) => sum[Math.min(x.length, Math.max(0, b))] - sum[Math.min(x.length, Math.max(0, a))];
    for (let i = 600; i < x.length - 600; i++) {
      if (Math.abs(d[i]) < 0.012) continue;
      const around = Math.sqrt((span(i - 512, i - 8) + span(i + 8, i + 512)) / 1008);
      if (Math.abs(d[i]) > 14 * around && !found.some((t) => Math.abs(t - i / rate) < 0.02)) found.push(i / rate);
    }
  }
  return found.sort((a, b) => a - b);
}

try {
  const { page, log } = await openPage(browser, `http://127.0.0.1:${server.address().port}/?capture=1&hud=0`, { width: 320, height: 180, timeout: 240000, trackRequests: false });

  // ---- 1. the film soundtrack ----
  const duration = await page.evaluate(() => window.__film.duration);
  await page.evaluate(() => window.__film.audio({ from: 0, seconds: window.__film.duration, sink: '' }));
  const rate = wav.readUInt32LE(24);
  const channels = wav.readUInt16LE(22);
  const frames = wav.readUInt32LE(40) / (2 * channels);
  const film = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) film[c][i] = wav.readInt16LE(44 + (i * channels + c) * 2) / 32767;
  if (wavOut) {
    fs.mkdirSync(path.dirname(path.resolve(wavOut)), { recursive: true });
    fs.writeFileSync(wavOut, wav);
  }
  let peak = 0;
  let clipped = 0;
  let energy = 0;
  for (const x of film) for (const v of x) {
    peak = Math.max(peak, Math.abs(v));
    if (Math.abs(v) >= 0.999) clipped++;
    energy += v * v;
  }
  console.log(`film soundtrack ${duration.toFixed(1)} s, mean ${db(Math.sqrt(energy / (frames * channels))).toFixed(1)} dBFS`);
  check('peak at or below -2 dBFS', db(peak) <= -2, `${db(peak).toFixed(2)} dBFS`);
  check('no clipped samples', clipped === 0, `${clipped}`);
  const lufs = await page.evaluate((data) => window.__sound.loudness(data.map((d) => Float32Array.from(d))), film.map((d) => Array.from(d)));
  check('comfortable film loudness (-22 to -17 LUFS)', lufs > -22 && lufs < -17, `${lufs.toFixed(1)} LUFS integrated`);
  // at every picture cut the level may move, but never jump
  const switches = await page.evaluate(() => window.__film.cuts);
  const rmsAt = (from, to) => {
    let sum = 0;
    let n = 0;
    for (const d of film) for (let i = from; i < to; i++) { sum += d[i] * d[i]; n++; }
    return db(Math.sqrt(sum / n));
  };
  const jumps = switches.map((t) => {
    let worst = 0;
    for (let a = t - 0.45; a < t + 0.45; a += 0.05) {
      const here = rmsAt(Math.round(a * rate), Math.round((a + 0.1) * rate));
      const next = rmsAt(Math.round((a + 0.05) * rate), Math.round((a + 0.15) * rate));
      worst = Math.max(worst, Math.abs(next - here));
    }
    return worst;
  });
  check('smooth transitions at every cut (under 8 dB per 50 ms)', Math.max(...jumps) < 8, jumps.map((j) => j.toFixed(1)).join(', '));
  const inFilm = clicks(film, rate);
  check('no clicks in the film', inFilm.length === 0, inFilm.length ? `at ${inFilm.slice(0, 8).map((t) => t.toFixed(2)).join(', ')} s` : '0');
  // the detector must be able to see a one-sample click
  const doctored = film.map((x) => x.slice(0, rate * 4));
  doctored[0][rate * 2] += 0.2;
  check('click detector catches a planted click', clicks(doctored, rate).some((t) => Math.abs(t - 2) < 0.01), '');

  // ---- 2 and 3. walking mix ----
  const walk = await page.evaluate(async () => {
    const { createSoundscape, listenerScene } = window.__sound;
    const rate = 48000;
    const position = { x: -2.7, y: 1.7, z: 1.0 };
    const surfaces = ['tile', 'wet', 'hall', 'water'];
    const steps = [];
    for (let i = 0; i < 32; i++) steps.push({ at: 1.0 + i * 0.9, surface: surfaces[i % 4] });
    const seconds = 31;
    const render = async (withSteps) => {
      const ctx = new OfflineAudioContext(2, seconds * rate, rate);
      const audio = createSoundscape(ctx, { seed: 41 });
      audio.setScene(listenerScene(position), 0, 0.05);
      audio.advance(seconds); // all ambience events first, so both renders share them
      if (withSteps) for (const s of steps) audio.step(s.surface, s.at, 0.7, 0);
      const buffer = await ctx.startRendering();
      return [buffer.getChannelData(0), buffer.getChannelData(1)];
    };
    const bed = await render(false);
    const both = await render(true);
    // going under at 3 s
    const ctx = new OfflineAudioContext(2, 6 * rate, rate);
    const audio = createSoundscape(ctx, { seed: 41 });
    audio.setScene(listenerScene(position), 0, 0.05);
    audio.advance(6);
    audio.setScene(listenerScene({ x: 0.4, y: -0.9, z: 0.5 }), 3, 0.18);
    const dive = await ctx.startRendering();
    const pack = (list) => list.map((d) => Array.from(d));
    return { rate, steps, bed: pack(bed), both: pack(both), dive: pack([dive.getChannelData(0), dive.getChannelData(1)]) };
  });
  const rms = (list, from, to) => {
    let sum = 0;
    let n = 0;
    for (const d of list) for (let i = from; i < to; i++) { sum += d[i] * d[i]; n++; }
    return Math.sqrt(sum / n);
  };
  const bedRms = rms(walk.bed, walk.rate, walk.bed[0].length);
  const only = walk.both.map((d, c) => d.map((v, i) => v - walk.bed[c][i]));
  const per = {};
  for (const s of walk.steps) {
    const from = Math.round(s.at * walk.rate);
    const to = from + Math.round(0.3 * walk.rate);
    let loud = 0;
    for (let a = from; a + 2400 <= to; a += 480) loud = Math.max(loud, rms(only, a, a + 2400));
    (per[s.surface] ||= []).push(loud);
  }
  console.log(`ambience bed beside the pool: ${db(bedRms).toFixed(1)} dBFS RMS`);
  const cuts = [];
  for (const [surface, list] of Object.entries(per)) {
    const over = db(list.reduce((a, b) => a + b, 0) / list.length) - db(bedRms);
    const cut = over - FIRST_MIX[surface];
    cuts.push(cut);
    check(`${surface} footsteps sit under the water bed`, over <= -9, `${over.toFixed(1)} dB against the bed (first mix ${FIRST_MIX[surface]} dB): ${cut.toFixed(1)} dB`);
  }
  const mean = cuts.reduce((a, b) => a + b, 0) / cuts.length;
  check('footsteps cut 10 to 12 dB relative to the bed', mean <= -10 && mean >= -12, `average ${mean.toFixed(1)} dB`);
  const inWalk = clicks(walk.both.map((d) => Float32Array.from(d)), walk.rate);
  check('no clicks while walking', inWalk.length === 0, `${inWalk.length}`);

  // high frequencies: everything above 1.5 kHz (two cascaded high-pass biquads)
  const highPass = (d, f, rate) => {
    const w = (2 * Math.PI * f) / rate;
    const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
    const c = Math.cos(w);
    const a0 = 1 + alpha;
    const b = [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0];
    const a = [(-2 * c) / a0, (1 - alpha) / a0];
    const out = new Float64Array(d.length);
    for (let i = 2; i < d.length; i++) out[i] = b[0] * d[i] + b[1] * d[i - 1] + b[2] * d[i - 2] - a[0] * out[i - 1] - a[1] * out[i - 2];
    return out;
  };
  const high = walk.dive.map((d) => highPass(highPass(d, 1500, walk.rate), 1500, walk.rate));
  const at = (t, length = 0.1) => db(rms(high, Math.round(t * walk.rate), Math.round((t + length) * walk.rate)));
  const above = at(2.2, 0.6);
  const settled = at(3.4, 0.6);
  check('underwater muffles the highs', above - at(3.7, 0.6) >= 18, `${(above - at(3.7, 0.6)).toFixed(1)} dB less energy above 1.5 kHz`);
  check('the change arrives within 0.4 s', above - at(3.32, 0.08) >= 14, `${(above - at(3.32, 0.08)).toFixed(1)} dB down by 0.4 s after submerging`);
  check('and glides there rather than snapping', above - at(3.0, 0.03) < 14, `${(above - at(3.0, 0.03)).toFixed(1)} dB down in the first 30 ms`);
  check('no page errors', log.errors.length === 0, log.errors.slice(0, 2).join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `${failures} check(s) failed` : 'all audio checks passed');
process.exit(failures ? 1 : 0);
