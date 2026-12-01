// Screenshots from arbitrary viewpoints, one page load.
//   node tools/views.mjs views.json [--out .shots/views] [--size 1280x720]
// views.json: [{ "name": "underwater", "pos": [x,y,z], "look": [x,y,z], "fov": 70, "exposure": 1 }]
import fs from 'node:fs';
import path from 'node:path';
import { launchGPU, openPage } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const views = JSON.parse(fs.readFileSync(args[0], 'utf8'));
const out = path.resolve(opt('out', '.shots/views'));
const [width, height] = opt('size', '1280x720').split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const browser = await launchGPU();
try {
  const { page, log } = await openPage(browser, `${opt('url', 'http://localhost:5173/')}?capture=1&hud=0`, { width, height });
  for (const v of views) {
    await page.evaluate((view) => {
      const world = window.__world;
      const { camera, pipeline } = world;
      camera.position.set(...view.pos);
      camera.fov = view.fov ?? 65;
      camera.updateProjectionMatrix();
      camera.lookAt(...view.look);
      world.exposureScale = view.exposure ?? 1;
      pipeline.fade.value = 1;
      pipeline.setLens(view.lens ?? null);
      pipeline.air.strength.value = view.air ?? 1; // exaggerate the shafts to inspect them
      for (let i = 0; i < 20; i++) world.step();
      const renderer = world.renderer;
      for (let i = 0; i < 8; i++) {
        renderer._nodes.nodeFrame.update();
        world.prepare();
      }
      pipeline.restart();
      for (let s = 0; s < 16; s++) pipeline.accumulate(() => world.mirrors());
      pipeline.present();
    }, v);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(out, `${v.name}.png`) });
    console.log(v.name);
  }
  console.log(`errors: ${log.errors.length}`, log.errors.slice(0, 3));
} finally {
  await browser.close();
}
