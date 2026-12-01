// Shared Playwright launcher with the flags WebGPU needs in Chromium on
// Apple Silicon (Metal through ANGLE/Dawn), headless or headed.
import { chromium } from 'playwright';

export const GPU_ARGS = [
  '--enable-unsafe-webgpu',
  '--enable-gpu',
  '--use-angle=metal',
  '--enable-features=WebGPU',
  '--ignore-gpu-blocklist',
  '--enable-gpu-rasterization',
  '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
];

export async function launchGPU({ headed = false, args = [] } = {}) {
  // channel 'chromium' selects the full browser (new headless), which has GPU access;
  // the default headless shell does not expose a WebGPU adapter.
  return chromium.launch({ headless: !headed, channel: 'chromium', args: [...GPU_ARGS, ...args] });
}

export async function openPage(browser, url, { width = 1280, height = 720, timeout = 120000, quiet = false, trackRequests = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const log = { errors: [], warnings: [], info: [], requests: [] };
  page.on('console', (m) => {
    const text = m.text();
    if (m.type() === 'error') log.errors.push(text);
    else if (m.type() === 'warning') log.warnings.push(text);
    else log.info.push(text);
    if (!quiet && (m.type() === 'error')) process.stderr.write(`[page:error] ${text.slice(0, 900)}\n`);
  });
  page.on('pageerror', (e) => {
    log.errors.push(String(e.message || e));
    if (!quiet) process.stderr.write(`[pageerror] ${String(e.stack || e).slice(0, 1200)}\n`);
  });
  if (trackRequests) page.on('request', (r) => log.requests.push(r.url()));
  await page.goto(url, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout });
  const error = await page.evaluate(() => window.__error || null);
  if (error) throw new Error(`Page failed to boot:\n${error}`);
  return { page, log };
}
