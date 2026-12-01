// Development screenshots.
//   node tools/shot.mjs [--url http://localhost:5173] [--cams hero,submerged] [--out .shots]
//                       [--size 1280x720] [--query "pos=0,2,8&look=0,0,0"] [--wait 1200]
import fs from 'node:fs';
import path from 'node:path';
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? def : args[i + 1];
};
const url = new URL(opt('url', 'http://localhost:5173/'));
url.searchParams.set('hud', '0');
for (const [k, v] of new URLSearchParams(opt('query', ''))) url.searchParams.set(k, v);
const cams = opt('cams', 'hero,corridor,waterline,submerged,rooftop').split(',').filter(Boolean);
const out = path.resolve(opt('out', '.shots'));
const [width, height] = opt('size', '1280x720').split('x').map(Number);
const wait = Number(opt('wait', 1200));
fs.mkdirSync(out, { recursive: true });

const browser = await launchGPU();
try {
  const t0 = Date.now();
  const { page, log } = await openPage(browser, url.toString(), { width, height });
  console.log(`booted in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const info = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    return { webgpu: !!adapter, vendor: adapter?.info?.vendor, arch: adapter?.info?.architecture, stats: window.__stats || null };
  });
  console.log(JSON.stringify(info));
  for (const cam of cams) {
    if (cam !== 'current') await page.evaluate((c) => window.__worldTaste.setCamera(c), cam);
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(out, `${cam}.png`) });
  }
  const ms = await page.evaluate(() => (window.__benchmark ? window.__benchmark(30) : null));
  if (ms) console.log(`gpu frame ms: ${JSON.stringify(ms)}`);
  for (const line of log.info.slice(0, 20)) console.log(`[info] ${line.slice(0, 300)}`);
  const warnings = [...new Set(log.warnings)];
  for (const line of warnings.slice(0, 12)) console.log(`[warn] ${line.slice(0, 400)}`);
  console.log(`errors: ${log.errors.length}  warnings: ${log.warnings.length}`);
  for (const e of [...new Set(log.errors)].slice(0, 8)) console.log(`[error] ${e.slice(0, 1500)}`);
} finally {
  await browser.close();
}
