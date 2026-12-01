// Deterministic film renderer: the built app is stepped exactly 1/60 s per frame,
// each frame is supersampled in the browser, raw 1920x1080 RGBA is piped into
// ffmpeg, and the matching OfflineAudioContext soundtrack is muxed in.
//
//   npm run build && npm run render-video
//   options: --seconds 5  --from 0  --samples 8  --out file.mp4  --crf 17
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 60;
const samples = Number(opt('samples', 8));
const from = Number(opt('from', 0));
const crf = String(opt('crf', 17));
const out = path.resolve(opt('out', 'classic-pool-showcase.mp4'));
const dist = path.resolve('dist/index.html');
const tmp = path.resolve('render-tmp');

if (!fs.existsSync(dist)) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(2);
}
if (spawnSync('ffmpeg', ['-version']).status !== 0) {
  console.error('ffmpeg is required (brew install ffmpeg).');
  process.exit(2);
}
fs.mkdirSync(tmp, { recursive: true });
const wav = path.join(tmp, 'soundtrack.wav');

// ---- local server: serves the build and receives audio and frames ----
let encoder = null;
let written = 0;
const body = (request) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (c) => chunks.push(c));
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      fs.createReadStream(dist).pipe(response);
      return;
    }
    if (request.method === 'POST' && url.pathname === '/audio') {
      fs.writeFileSync(wav, await body(request));
    } else if (request.method === 'POST' && url.pathname === '/frame') {
      const frame = await body(request);
      if (frame.length !== WIDTH * HEIGHT * 4) throw new Error(`frame is ${frame.length} bytes`);
      if (!encoder.stdin.write(frame)) await new Promise((resolve) => encoder.stdin.once('drain', resolve));
      written++;
    } else {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200).end('ok');
  } catch (error) {
    console.error(error);
    response.writeHead(500).end(String(error));
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await launchGPU();
let failed = false;
try {
  const { page, log } = await openPage(browser, `${base}/?capture=1&hud=0`, { width: WIDTH, height: HEIGHT, timeout: 240000, trackRequests: false });
  const duration = await page.evaluate(() => window.__film.duration);
  const seconds = Math.min(Number(opt('seconds', duration)), duration - from);
  const frames = Math.round(seconds * FPS);
  const first = Math.round(from * FPS);
  console.log(`film ${duration.toFixed(1)} s; rendering ${seconds.toFixed(1)} s (${frames} frames, ${samples} samples each) -> ${out}`);

  await page.evaluate(([start, length]) => window.__film.audio({ from: start, seconds: length, sink: '' }), [from, seconds]);
  console.log(`soundtrack: ${(fs.statSync(wav).size / 1e6).toFixed(1)} MB WAV`);

  encoder = spawn('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(FPS), '-i', 'pipe:0',
    '-i', wav,
    '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-maxrate', '24M', '-bufsize', '48M',
    '-profile:v', 'high', '-level', '4.2', '-g', String(FPS * 2),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const encoded = new Promise((resolve, reject) => {
    encoder.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))));
    encoder.on('error', reject);
  });

  await page.evaluate((options) => window.__film.begin(options), { width: WIDTH, height: HEIGHT, from });
  const started = Date.now();
  const spent = { render: 0, send: 0, n: 0 };
  for (let i = 0; i < frames; i++) {
    const timing = await page.evaluate(([index, n]) => window.__film.frame(index, { samples: n, sink: '' }), [first + i, samples]);
    spent.render += timing.render;
    spent.send += timing.send;
    spent.n++;
    if ((i + 1) % 60 === 0 || i === frames - 1) {
      const rate = (i + 1) / ((Date.now() - started) / 1000);
      console.log(`frame ${i + 1}/${frames}  ${rate.toFixed(1)} fps  eta ${Math.round((frames - i - 1) / rate)} s  (render ${(spent.render / spent.n).toFixed(0)} ms, send ${(spent.send / spent.n).toFixed(0)} ms)`);
      Object.assign(spent, { render: 0, send: 0, n: 0 });
    }
    if (log.errors.length) throw new Error(`page error during render: ${log.errors[0]}`);
  }
  await page.evaluate(() => window.__film.flush());
  encoder.stdin.end();
  await encoded;
  console.log(`wrote ${written} frames in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,profile,pix_fmt,width,height,r_frame_rate,nb_frames:format=duration,size', '-of', 'compact', out]);
  console.log(probe.stdout.toString().trim());
} catch (error) {
  failed = true;
  console.error(error);
  encoder?.kill('SIGKILL');
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
