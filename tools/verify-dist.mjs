// Proves the single-file build: opened straight from disk it must boot, make no
// network requests and log no errors or warnings.
//   npm run build && npm run verify
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchGPU } from './browser.mjs';

const file = path.resolve('dist/index.html');
if (!fs.existsSync(file)) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(2);
}
const others = fs.readdirSync(path.dirname(file)).filter((f) => f !== 'index.html');
const browser = await launchGPU();
let failed = false;
try {
  for (const query of ['', '?mode=director&hud=0', '?cam=submerged']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const problems = [];
    const requests = [];
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text().slice(0, 300)}`));
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('request', (r) => requests.push(r.url()));
    const started = Date.now();
    await page.goto(pathToFileURL(file).href + query);
    await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 180000 });
    const error = await page.evaluate(() => window.__error || null);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    await page.waitForTimeout(2500);
    fs.mkdirSync('.shots', { recursive: true });
    await page.screenshot({ path: `.shots/dist${query.replace(/[^a-z]+/gi, '-') || '-walk'}.png` });
    const external = requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'));
    const files = requests.filter((u) => u.startsWith('file:'));
    const ok = !error && !problems.length && !external.length && files.length === 1;
    failed ||= !ok;
    console.log(`${ok ? 'pass' : 'FAIL'}  file://dist/index.html${query}  boot ${seconds} s  requests: ${requests.length} (external ${external.length})  console problems: ${problems.length}`);
    if (error) console.log(error);
    for (const p of problems.slice(0, 6)) console.log('   ', p);
    for (const u of external.slice(0, 6)) console.log('    external', u);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(`dist/ holds only index.html: ${others.length === 0}  (${(fs.statSync(file).size / 1024).toFixed(0)} kB)`);
process.exit(failed || others.length ? 1 : 0);
