// Stills from the director timeline, rendered the way the film renderer does.
//   node tools/film-preview.mjs [--times 0.5,10,17] [--out .shots/film]
import fs from 'node:fs';
import path from 'node:path';
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const times = opt('times', '0.1,7,9,14.5,17,22.5,24.5,30.5,32.5,38.5,41,46').split(',').map(Number);
const out = path.resolve(opt('out', '.shots/film'));
const [width, height] = opt('size', '960x540').split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const browser = await launchGPU();
try {
  const { page, log } = await openPage(browser, `${opt('url', 'http://localhost:5173/')}?capture=1&hud=0`, { width, height });
  for (const t of times) {
    const title = await page.evaluate((s) => window.__film.preview(s), t);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, `t${String(Math.round(t * 10)).padStart(4, '0')}.png`) });
    console.log(t, title);
  }
  console.log(`errors: ${log.errors.length}`, log.errors.slice(0, 3));
} finally {
  await browser.close();
}
