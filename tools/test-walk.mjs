// Behaviour checks for the walk controller and modes, run in a real browser.
//   node tools/test-walk.mjs [--url http://localhost:5173/]
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const url = args.includes('--url') ? args[args.indexOf('--url') + 1] : 'http://localhost:5173/';
const browser = await launchGPU();
let failures = 0;
const check = (name, ok, detail) => {
  if (!ok) failures++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`);
};
try {
  const { page, log } = await openPage(browser, url, { width: 960, height: 540 });
  const run = (steps) =>
    page.evaluate((list) => {
      const app = window.__app;
      let result;
      for (const s of list) {
        if (s.at) app.player.reset(s.at, s.yaw ?? 0, s.pitch ?? 0);
        else result = app.drive(s.input || {}, s.seconds);
      }
      return result;
    }, steps);
  const NORTH = 0;
  const SOUTH = Math.PI;
  const EAST = -Math.PI / 2;
  const WEST = Math.PI / 2;

  let r = await run([{ at: [0.95, 0, 8.75], yaw: NORTH }, { input: { forward: 1 }, seconds: 1.6 }]);
  check('walks north through the wall gap', r.position[2] < 5.0 && r.grounded, r);

  r = await run([{ at: [3.5, 0.01, 8.4], yaw: NORTH }, { input: { forward: 1 }, seconds: 1.5 }]);
  check('is stopped by the terrace wall', r.position[2] > 7.15 && r.position[1] < 0.1, r);

  r = await run([{ at: [3.5, 0.01, 7.3], yaw: NORTH }, { input: { jumpPressed: true, forward: 1 }, seconds: 0.25 }, { input: {}, seconds: 0.7 }]);
  check('vaults onto the low wall', r.position[1] > 1.1 && r.position[1] < 1.45, r);

  r = await run([{ at: [5.0, 0.01, 8.62], yaw: EAST }, { input: { forward: 1 }, seconds: 2.4 }]);
  check('climbs the east roof stairs', r.position[1] > 3.2 && r.position[0] > 9.3, r);
  r = await run([{ at: [9.45, 3.36, 8.5], yaw: NORTH }, { input: { forward: 1 }, seconds: 1.4 }]);
  check('steps from the stair head onto the roof', r.position[2] < 6.4 && r.position[1] > 3.3, r);

  r = await run([{ at: [-5.0, 0.01, 8.62], yaw: WEST }, { input: { forward: 1 }, seconds: 2.4 }]);
  check('climbs the west roof stairs', r.position[1] > 3.2 && r.position[0] < -9.3, r);

  r = await run([{ at: [10.0, 3.36, 0], yaw: EAST }, { input: { forward: 1, sprint: true }, seconds: 2 }]);
  check('cannot leave the roof', r.position[0] < 10.75 && r.position[1] > 3.3, r);

  r = await run([{ at: [-2.9, 0.02, 0.0], yaw: EAST }, { input: { forward: 1 }, seconds: 0.9 }, { input: {}, seconds: 2.2 }]);
  check('falls into the pool and swims', r.swimming && r.position[1] < -1.0, r);
  r = await run([{ input: { crouch: true }, seconds: 1.0 }]);
  check('dives to the pool floor', r.position[1] < -1.6, r);
  r = await run([{ input: { jump: true }, seconds: 1.6 }]);
  check('swims back up', r.position[1] > -1.65 && r.position[1] < -1.2, r);
  r = await run([{ at: [-1.2, -1.55, 0.6], yaw: WEST }, { input: {}, seconds: 0.5 }, { input: { forward: 1, jump: true }, seconds: 1.8 }, { input: {}, seconds: 0.6 }]);
  check('climbs out over the coping', r.position[1] > -0.05 && r.position[0] < -1.7, r);

  r = await run([{ at: [2.0, 0.02, 9.4], yaw: SOUTH }, { input: { forward: 1 }, seconds: 0.9 }, { input: {}, seconds: 0.5 }]);
  check('wades in the tub', r.position[1] < -0.2 && !r.swimming, r);

  r = await run([{ at: [3.9, 0.01, -1.0], yaw: EAST }, { input: { forward: 1 }, seconds: 1.3 }]);
  check('walks through an archway into the red hall', r.position[0] > 6.2 && r.position[1] < 0.1, r);

  r = await run([{ at: [-3.0, 0.01, -9.6], yaw: NORTH }, { input: { forward: 1 }, seconds: 1.2 }]);
  check('walks into the back passage', r.position[2] < -11.8, r);

  r = await run([{ at: [-4.55, 0.01, 7.35], yaw: SOUTH }, { input: {}, seconds: 0.1 }, { at: [-4.55, 0.01, 8.2], yaw: NORTH }, { input: { jumpPressed: true, forward: 1 }, seconds: 0.25 }, { input: {}, seconds: 0.7 }]);
  check('uses the vaulting step', r.position[1] > 0.55, r);

  r = await run([{ at: [-3.0, 0.01, 2.0], yaw: NORTH }, { input: { crouch: true }, seconds: 0.5 }]);
  const eye = await page.evaluate(() => window.__world.camera.position.y);
  check('crouches', eye < 1.25, { eye: +eye.toFixed(2) });

  // modes and keys
  await page.evaluate(() => {
    window.__clicks = [];
    addEventListener('click', (e) => window.__clicks.push([e.target.tagName, e.target.id, e.target.className, e.target.parentElement?.id]), true);
  });
  await page.mouse.click(480, 270);
  await page.waitForTimeout(900);
  console.log('click targets', await page.evaluate(() => JSON.stringify([window.__clicks, (() => { const e = document.elementFromPoint(480, 270); return [e.tagName, e.id, e.className]; })()])));
  const audio = await page.evaluate(() => window.__app.audioState);
  check('audio unlocks on click', audio === 'running', { audio });
  await page.keyboard.press('Digit4');
  await page.waitForTimeout(700);
  const shot = await page.evaluate(() => ({ mode: window.__app.mode, y: +window.__world.camera.position.y.toFixed(2) }));
  check('key 4 opens the submerged shot in director mode', shot.mode === 'director' && shot.y < -0.5, shot);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(300);
  check('C returns to walking', (await page.evaluate(() => window.__app.mode)) === 'walk', {});
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(4500);
  const samples = await page.evaluate(() => window.__world.pipeline.samples);
  check('H converges a supersampled photo', samples >= 64, { samples });
  await page.keyboard.press('KeyH');
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(600);

  const ms = await page.evaluate(() => window.__benchmark(30));
  console.log(`frame ms at 960x540: ${JSON.stringify(ms)}`);
  check('no console errors', log.errors.length === 0, log.errors.slice(0, 3));
} finally {
  await browser.close();
}
console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
