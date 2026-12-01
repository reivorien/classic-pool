# Classic Pool

[![Classic Pool: the rooftop pool, yellow float and POOL RULES sign in afternoon sun](screenshots/hero.jpg)](https://reivorien.github.io/classic-pool/)

**100% procedural WebGPU remake of *Pixel Gun 3D*'s Classic Pool: zero 3D models, zero image textures, zero audio samples, compiled into a single standalone HTML file.**

## ▶ [Play it now](https://reivorien.github.io/classic-pool/)

Or [watch Director Mode](https://reivorien.github.io/classic-pool/?mode=director), a 47-second tour (press `1` to restart it with sound; clicking takes you into walking).

To play offline, download [`index.html`](index.html) and open it in Chrome or Edge. It is one file of about 1.1 MB and makes no other requests.

- Needs WebGPU, a desktop keyboard and a mouse. There are no touch controls.
- The first load compiles shaders and bakes the light: 12 to 25 s on an Apple M1, about 4 s afterwards.
- Tested in Chrome and Chromium on an Apple M1 Mac. Edge and other GPUs are untested.

| Corridor | Waterline |
|:---:|:---:|
| ![Looking from the red locker hall out to the sunlit pool](screenshots/corridor.jpg) | ![Stainless pool ladder over clear turquoise water and tiled steps](screenshots/waterline.jpg) |
| **Submerged** | **Rooftop** |
| ![Underwater view of sun rays and the yellow float from below](screenshots/submerged.jpg) | ![Rooftop overlook of both wings, both pools and the city in mist](screenshots/rooftop.jpg) |

## Controls

| Key | Action |
|---|---|
| Click | Capture the mouse and walk (`Esc` releases it) |
| Mouse | Look around |
| `W` `A` `S` `D` / arrows | Walk, swim |
| `Space` | Jump, climb onto ledges and walls, swim up, climb out of the pool |
| `Shift` | Sprint |
| `Ctrl` | Crouch, dive |
| `C` | Director Mode on / off |
| `1` to `5` | Director Mode cameras: hero, corridor, waterline, submerged, rooftop |
| `H` | Photo mode: freeze, supersample, hide the HUD |
| `M` | Mute |

To reach the roofs, take the stairs at the south end of either wing, or use the step beside the T-shaped wall. On some systems `Ctrl`+`W` closes the tab; while the mouse is captured the page asks for confirmation first.

URL parameters: `?mode=director`, `?cam=hero` (or `corridor`, `waterline`, `submerged`, `rooftop`) and `?hud=0`.

## How it works

**Stack:** [three.js](https://threejs.org) `WebGPURenderer` and `RenderPipeline`, shaders in TSL (the light bake is hand-written WGSL), Web Audio synthesis, and a [Vite](https://vite.dev) single-file bundle.

- **Geometry and materials.** The arena (about 22 m x 28 m), props, sign lettering and city are built in code. Glazed tile with per-tile tilt and damp grout, cast stone, steel, timber, vinyl and enamel are all shader or canvas work.
- **Light.** One fixed afternoon sun. At start-up a compute shader path-traces sky, bounced sun and hall lamps into a lightmap and probes; sun shafts are ray-marched through a baked visibility volume.
- **Water.** Layered waves and interactive ripples, planar reflection, depth-aware refraction, absorption, caustics, underwater rays, Snell's window and glass bubbles.
- **Picture.** Tinted ambient occlusion, temporal anti-aliasing, depth of field on two film shots, a two-layer diffusion bloom in the style of a Black Pro-Mist filter, ACES and a warm-and-indigo grade.
- **Sound.** Water, breeze, city, drips, footsteps, splashes, hall reverb, underwater muffling and a Director Mode pad, all synthesised.
- **Blind visual critic loop.** After a self-review round, a separate agent that saw only the renders and reference photos graded the flaws, once in round 2 and once after round 3. It failed all five stills both times (92 findings, then 33). The log says what was fixed afterwards and what is still open.

## Prompts and iteration log

- [`PROMPT.md`](PROMPT.md): the three prompts that produced this build, word for word.
- [`CRITIQUE.md`](CRITIQUE.md): every critique round, finding by finding.
- [`docs/art-direction.md`](docs/art-direction.md): art direction and targets.

## Build and render locally

Needs Node 20.19+ or 22.12+.

```bash
npm install
npm run dev          # http://localhost:5173
```

```bash
npm run build        # dist/index.html, one standalone file
```

To update the hosted page, copy the build over the root `index.html` (the source page is `src/index.html`):

```bash
cp dist/index.html index.html
```

The checks and the video renderer use Playwright's Chromium, and rendering also needs `ffmpeg`. These browser tools force Metal graphics flags and have only been run on an Apple silicon Mac.

```bash
npx playwright install chromium
npm run build
npm run render-video -- --seconds 5 --out render-tmp/test.mp4   # quick test
npm run render-video                                            # classic-pool-showcase.mp4
```

The full render steps Director Mode at exactly 60 fps, supersamples every 1920 x 1080 frame and encodes H.264 with the synthesised soundtrack. It took about 9 minutes on an M1. Options: `--from`, `--seconds`, `--samples` (default 8), `--crf` (default 17), `--out`.

`verify`, `bench` and `check-audio` need `npm run build` first.

| Command | What it does |
|---|---|
| `npm test` | Drives walking and modes in a real browser (needs `npm run dev` running) |
| `npm run verify` | Opens the built file from disk: no network requests, no console errors or warnings |
| `npm run bench` | Frame times for every view at 1080p |
| `npm run check-audio` | Offline soundtrack check: peak, clipping, clicks, footstep level, underwater muffling |
| `npm run check` | Visual check against your own reference images in `refs/layout/` and `refs/look/` (not included; needs `npm run dev`) |
| `node tools/film-preview.mjs` | Stills from the Director Mode timeline (needs `npm run dev`) |

```
src/scene/      geometry builder, arena layout, props, lamps, signs and lettering
src/materials/  tile, stone, metal, timber, glass, enamel; noise and wetness maps
src/lighting/   daylight, sky, GPU light bake, indirect light, probes, sun shafts
src/water/      waves, ripples, caustics, surface shader, mirrors, light through water
src/render/     render pipeline and supersampling
src/player/     collision and first-person controller
src/director/   cameras, film timeline, sound cues
src/audio/      procedural soundscape
tools/          checks, benchmark, video renderer
```

## Performance

Apple M1 (8 GB), 1920 x 1080, headless Chromium, `npm run bench` on the built file. Image quality is not lowered to reach 60 fps live.

| View | Frame ms (median) | Frame ms (p90) | Delivered fps |
|---|---|---|---|
| Hero | 30.1 | 31.0 | 36 |
| Corridor | 31.4 | 32.4 | 34 |
| Waterline | 33.8 | 34.7 | 31 |
| Submerged | 22.4 | 22.9 | 49 |
| Rooftop | 34.8 | 35.4 | 31 |
| Walking (spawn) | 27.2 | 27.8 | 39 |
| Director Mode | 29.4 | 30.5 | 36 |

"Frame ms" waits for the GPU after each frame; "delivered fps" is what the animation loop achieved.

## Known differences

- The skyline is box massing with shader facades, meant to be seen as silhouettes in mist. From the roof it can look like a model.
- The wet deck reads more like lacquer than standing water.
- The look is deliberately softer, deeper in shadow and more saturated than the reference photographs.
- Reflections on chrome and glazed tile come from box-projected probes, so they are approximate on curved metal.
- Underwater, distant metal is faint behind the sun shafts and the surface mirrors wall lights as dark shapes.
- Footprints and puddles are static: they neither dry nor form as you walk.
- The sign includes "NO DIVING", as the brief asked, and drops the original's "THANK YOU".

## License and attribution

Classic Pool is [MIT licensed](LICENSE), copyright (c) 2026 reivorien.

> Fan homage to the *Pixel Gun 3D* map layout. Not affiliated with or endorsed by the game's rights holders. No game assets are included.

**Libraries and tools:** [three.js](https://threejs.org) (MIT, bundled in the build with its notice), [Vite](https://vite.dev) and [vite-plugin-singlefile](https://github.com/richardtallent/vite-plugin-singlefile) (MIT), [Playwright](https://playwright.dev) (Apache-2.0), [FFmpeg](https://ffmpeg.org).

**Process:** built following the `world-taste` skill by Prasenjit Nayak ([@prasenx](https://x.com/prasenx)), which credits its builder-and-critic browser check to Matt Shumer's gauntlet loop and its structure to Leon Lin's Taste Skill.

**world-taste files:** `src/world-taste-hook.js` (that skill's hook) and `tools/world-check.mjs` (its check script, modified for WebGPU) come from [StarKnightt/world-taste](https://github.com/StarKnightt/world-taste) and remain under its license:

```
MIT License

Copyright (c) 2026 Prasenjit Nayak

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

**Layout reference:** screenshots from the [Pixel Gun 3D community wiki](https://pg3d.wiki.gg/wiki/Classic_Pool), used only for layout and proportions and not redistributed here.

<details>
<summary><b>Photographic references</b> (Wikimedia Commons; viewed for lighting and materials, not redistributed here)</summary>

| Photo | Author | License |
|---|---|---|
| [Caustic light](https://commons.wikimedia.org/wiki/File:Caustic_light_-_Flickr_-_fdecomite.jpg) | fdecomite | CC BY 2.0 |
| [Water Ripples](https://commons.wikimedia.org/wiki/File:Water_Ripples.jpg) | Drakonfly | CC BY-SA 4.0 |
| [Charité locker room](https://commons.wikimedia.org/wiki/File:Charit%C3%A9_Berlin_16_06_38_219000.jpeg) | Shisma | CC0 |
| [Swimming changing room 9543](https://commons.wikimedia.org/wiki/File:JCRG_%E2%80%93_Schwimmumkleide_20240830_HOF9543_RAW-Export.png) | PantheraLeo1359531 | CC BY 4.0 |
| [Swimming changing room 9556](https://commons.wikimedia.org/wiki/File:JCRG_%E2%80%93_Schwimmumkleide_20240830_HOF9556_RAW-Export.png) | PantheraLeo1359531 | CC BY 4.0 |
| [Sea Point swimming pool](https://commons.wikimedia.org/wiki/File:Sea_Point_swimming_pool,_Cape_Town_-_panoramio_(1).jpg) | ~ souTH AFRica ~ | CC BY 3.0 |
| [Milwaukee hazy skyline](https://commons.wikimedia.org/wiki/File:Milwaukee_July_2026_115_(hazy_skyline_from_Lakeshore_State_Park).jpg) | Michael Barera | CC BY-SA 4.0 |
| [Mussidan swimming pool](https://commons.wikimedia.org/wiki/File:Mussidan-Swimming_pool.jpg) | Cjp24 | CC BY-SA 3.0 |
| [Hotel Terra Barichara pool](https://commons.wikimedia.org/wiki/File:Swimming_pool_at_Hotel_Terra_Barichara.jpg) | Bernard Gagnon | CC BY-SA 4.0 |
| [The Standard rooftop pool](https://commons.wikimedia.org/wiki/File:The_Standard,_Down_Town_Los_Angeles_-_rooftop_pool_(2014-04-28_22.27.13_by_Blake_Patterson).jpg) | Blake Patterson | CC BY 2.0 |
| [Rooftop pool neon reflections](https://commons.wikimedia.org/wiki/File:DFC_5409_Neon_reflections_a_food_truck_glows_beside_a_rooftop_pool_casting_colorful_lights_across_the_water_in_Pattaya_City.jpg) | PattayaPatrol | CC BY-SA 4.0 |
| [WET Deck (Night)](https://commons.wikimedia.org/wiki/File:WET_Deck_(Night).jpg) | W Kuala Lumpur | CC BY-SA 4.0 |
| [Pan Pacific Hotel pool](https://commons.wikimedia.org/wiki/File:Pan_Pacific_Hotel_Swiming_Pool_-_August_2023.jpg) | Anass Sedrati | CC BY-SA 4.0 |
| [Salt Lake City haze](https://commons.wikimedia.org/wiki/File:Salt_Lake_City_smog_haze_skyline_01.jpg) | Eltiempo10 | CC BY-SA 4.0 |
| [La Piscine soap tile](https://commons.wikimedia.org/wiki/File:Fr_Roubaix_LaPiscine_-_Shower_soap_tile.jpg) | Pethrus | CC BY-SA 3.0 |
| [Albufeira mosaic tiles](https://commons.wikimedia.org/wiki/File:2017-08-01_Swimming_pool_mosaic_tiles,_Albufeira.JPG) | Kolforn | CC BY-SA 4.0 |
| [Tiled pool by the sea](https://commons.wikimedia.org/wiki/File:DSC_6376_Calm_morning_by_the_tiled_pool_with_a_view_of_the_sea_a_small_boat_drifting_past_and_the_distant_city_skyline_beyond.jpg) | PattayaPatrol | CC BY-SA 4.0 |
| [Gan Shmuel swimming pool](https://commons.wikimedia.org/wiki/File:Swimming_pool_Gan_Shmuel.jpg) | Laliv g | CC BY-SA 4.0 |
| [Shadows on a tiled pool wall](https://commons.wikimedia.org/wiki/File:Two_people_appear_as_shadows_on_a_tiled_pool_wall_above_a_wet_pool_floor.jpg) | Shixart1985 | CC BY 2.0 |

</details>
