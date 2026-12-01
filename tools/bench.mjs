// Frame-time benchmark at 1920x1080 against the dev server or the built file.
//   node tools/bench.mjs [--url file or http] [--headed]
// "frame ms" drains the GPU queue after every frame (true CPU+GPU cost per frame);
// "rAF fps" is what the animation loop actually delivered over 4 s.
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const url = opt('url', pathToFileURL(path.resolve('dist/index.html')).href);
const headed = args.includes('--headed');
const browser = await launchGPU({ headed });
const rows = [];
try {
  const started = Date.now();
  const { page, log } = await openPage(browser, `${url}?hud=0`, { width: 1920, height: 1080 });
  const boot = (Date.now() - started) / 1000;
  const info = await page.evaluate(() => ({ stats: window.__stats, canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height] }));
  const fps = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const times = [];
          let last = performance.now();
          const start = last;
          const tick = (t) => {
            times.push(t - last);
            last = t;
            if (t - start < 4000) requestAnimationFrame(tick);
            else {
              times.shift();
              times.sort((a, b) => a - b);
              resolve({ fps: +(1000 / (times.reduce((a, b) => a + b, 0) / times.length)).toFixed(1), p95: +times[Math.floor(times.length * 0.95)].toFixed(1) });
            }
          };
          requestAnimationFrame(tick);
        })
    );
  const measure = async (name) => {
    await page.waitForTimeout(1200);
    const live = await fps();
    const frame = await page.evaluate(() => window.__benchmark(60));
    rows.push({ view: name, ...frame, ...live });
    console.error(`measured ${name}`);
  };
  for (const cam of ['hero', 'corridor', 'waterline', 'submerged', 'rooftop']) {
    await page.evaluate((c) => window.__app.still(c), cam);
    await measure(cam);
  }
  await page.evaluate(() => {
    window.__app.walk();
    window.__app.player.reset();
  });
  await measure('walk (spawn)');
  await page.evaluate(() => window.__app.director('hero'));
  await measure('director');

  console.log(`\nMachine: ${os.cpus()[0].model}, ${Math.round(os.totalmem() / 2 ** 30)} GB · ${headed ? 'headed' : 'headless'} Chromium, WebGPU/Metal`);
  console.log(`Framebuffer: ${info.canvas.join('x')} · boot ${boot.toFixed(1)} s (light bake ${info.stats.bakeSeconds.toFixed(1)} s, ${info.stats.texels} texels)`);
  console.log(`Scene: ${info.stats.triangles} arena triangles, ${info.stats.lamps} light sources\n`);
  console.log('| View | frame ms (median) | frame ms (p90) | rAF fps | rAF p95 ms |');
  console.log('|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.view} | ${r.median} | ${r.p90} | ${r.fps} | ${r.p95} |`);
  console.log(`\nconsole errors: ${log.errors.length}`);
} finally {
  await browser.close();
}
