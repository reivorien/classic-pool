# Prompt chain

The three prompts that produced this build, in order, quoted word for word.
Short messages sent between them (retries, holding back the video render, asking
for the renders) and the later request to prepare this repository for release are
left out.

Each prompt describes the project as it stood then. Later prompts replace parts
of earlier ones, and not every goal was fully met: [CRITIQUE.md](CRITIQUE.md)
records what still falls short.

- [1. Initial brief](#1-initial-brief)
- [2. Overhaul: one daylight rig, heavy water, audio](#2-overhaul-one-daylight-rig-heavy-water-audio)
- [3. Pro-Mist and blind critic polish](#3-pro-mist-and-blind-critic-polish)

---

## 1. Initial brief

The original brief. The project started as a multi-time-of-day build: day, golden hour and night.

> # CLASSIC POOL — Photorealistic WebGPU Remake
>
> Build **Classic Pool**: a compact, hyper-photorealistic remake of the iconic rooftop pool arena from *Pixel Gun 3D*, rendered in real time in the browser with **Three.js (`WebGPURenderer` + TSL + `RenderPipeline`)**.
>
> Everything in the build—architecture, ceramic tiles, caustics, water, lighting, props, signage, audio, and HUD—must be generated **100% in code**. Zero external 3D models, image textures, font files, or audio samples ship in the bundle.
>
> Because the entire map is a single bounded rooftop arena rather than a sprawling world, **pour 100% of the rendering budget into uncanny photorealism**: physical light bounce, real-time water refraction and caustics, micro-beveled wet ceramic surfaces, crisp architectural shadows, and film-grade camera composition.
>
> ---
>
> ## 0. Autonomous Setup, Reference Gathering & Open-Source Hygiene
>
> Before writing scene code:
> 1. Initialize the workspace (`npm init -y`, `"type": "module"`), install `three`, `vite`, `vite-plugin-singlefile`, and `playwright`, and run `npx playwright install chromium`.
> 2. Activate and follow the `world-taste` skill strictly, gathering **two separate reference sets yourself**:
>    - **`refs/layout/` (Map Accuracy):** Search and download 5–8 clear screenshots of *Pixel Gun 3D*'s original **Classic Pool** (and its **Night Pool** variant) from public game wikis/galleries—covering the main pool, wading pool, flanking locker corridors, rooftop view, and the *Pool Rules* sign. Verify by eye that every downloaded image is the original tiled **Classic Pool** (not the wooden-deck *Pool Party* rework) before modeling.
>    - **`refs/look/` (Photorealism):** Gather real-world architectural photography (e.g., from Wikimedia Commons, recording licenses in `refs/CREDITS.md`) showing sunlit ceramic swimming pools, underwater caustics, wet mosaic tile speculars, shadowed tiled locker/shower hallways, and night rooftop pools with skyline reflections.
> 3. Keep the repository **open-source ready for GitHub**:
>    - Include an MIT `LICENSE`, a clean `README.md` with controls/benchmarks/credits, and save this prompt as `PROMPT.md` in the repo root.
>    - Add `node_modules/`, `refs/`, `.world-check/`, and temporary render frames to `.gitignore` so no external reference images or scratch files are ever committed.
>    - Configure `npm run build` to output a standalone `dist/index.html` with zero external network requests and zero console errors.
>
> ---
>
> ## 1. Visual Direction: Faithful Layout, Zero Voxels
>
> Use `refs/layout/` **strictly for layout, proportions, sightlines, and iconic landmarks**—never for blocky textures or low-poly shapes. Translate every block into real architectural construction judged against `refs/look/`:
>
> - **No voxel or low-poly aesthetics:** Build every wall, pillar, curb, and pool basin from real beveled architectural geometry—micro-grouted ceramic mosaic tiles with per-tile roughness/tilt variation, brushed stainless steel, damp concrete coping stones, recessed slotted drainage grates, chrome shower fixtures, and weathered enamel signage.
> - **No plastic surfaces or flat shadows:** Use Three.js `RenderPipeline` with MRT (Multiple Render Targets) for screen-space ambient occlusion (GTAO) and subtle indirect light bounce / wet-tile reflections, ACES Filmic tone mapping, and restrained HDR bloom triggered strictly above `1.0` luminance.
> - **High-contrast architectural lighting:** Contrast blinding open-air rooftop sunlight against deep, cool, shadowed interior locker corridors—with animated water caustics dancing upward across the tiled walls and shaded ceilings.
>
> ---
>
> ## 2. Exact Arena Layout & Landmarks
>
> Recreate the unmistakable **Classic Pool** rooftop layout at true human scale (~28 m × 22 m footprint, 1.7 m eye height):
>
> 1. **Main Swimming Pool:** Recessed deep tiled basin in the center of the courtyard with crisp lane/trim tile borders, stainless-steel entry ladders with subtle wet puddles around their mounting bolts, recessed underwater LED/halogen fixtures, coping stones, and water surface 0.15 m below deck level.
> 2. **Secondary Wading Pool / Hot Tub:** Smaller shallow tiled basin tucked beside the deck with gentle surface ripples and bench seating.
> 3. **Symmetrical Flanking Wings (Red & Blue Locker/Shower Halls):** Two opposing covered tiled buildings framing the pool, connected by tight perimeter corridors and open archways. Furnish inside with realistic architectural detail: subtle red/blue glazed tile accent stripes (homage to team spawns), brushed metal lockers, slatted timber benches, wall-mounted chrome shower heads, tiled drain slopes, fogged mirrors, and overhead recessed lights.
> 4. **Climbable / Walkable Roof Decks:** Flat waterproofed concrete roofs atop both flanking wings with low parapet walls, rooftop AC/vent units, and skylight framing—reachable via the side steps/ledges just like the original arena.
> 5. **The Iconic "POOL RULES" Sign:** Mounted prominently at the head of the pool as a real, slightly weathered porcelain-enamel metal sign bolted to the tiles (stroke-drawn or canvas-rendered typography, zero external fonts) reading:
>    `POOL RULES — NO SHOOTING · NO CRAFTING · NO CAMPING · NO MINING · NO DIVING`
> 6. **Rooftop Horizon & Skyline:** Parapet perimeter walls overlooking a realistic distant cityscape of mid-rise and high-rise towers softened by atmospheric aerial perspective—hazy sunlit silhouettes by day, warm/cool lit office windows by night.
>
> ---
>
> ## 3. Water, Caustics & Day-to-Night Track
>
> - **Physical Pool Water (TSL):** Multi-layered animated capillary ripples, Fresnel sky/architecture reflection, depth-based turquoise Beer-Lambert absorption, Snell refraction distorting the submerged mosaic tiles and ladders, and **real-time animated caustics** projected onto both the submerged basin floor/walls *and* reflected lightly onto adjacent shaded walls.
> - **Wet Deck Micro-Detail:** Procedural roughness masks creating glossy wet zones, damp footprints, and shallow puddles near the pool coping and ladders that catch sharp specular reflections of the sky and pool lamps.
> - **Continuous Time-of-Day Track (`?time=0..1`, `T` to cycle):**
>   - **`0.0` — Classic Pool (Afternoon Sun):** Crisp azure sky, intense warm direct sunlight, deep cool corridor shadows, vivid turquoise water caustics.
>   - **`0.5` — Golden Hour:** Low warm sun raking across wet tiles, long dramatic shadows across the pool deck, amber-lit skyline.
>   - **`1.0` — Night Pool:** Direct homage to the *Night Pool* variant—deep indigo night sky, glowing distant skyscraper windows, luminous turquoise underwater pool lights, and warm amber, white, and red architectural bulkhead lamps reflecting across the wet tiles.
>
> ---
>
> ## 4. Controls, Walkable First-Person & Director Mode
>
> Expose URL parameters (`?mode=walk|director`, `?cam=hero|corridor|waterline|rooftop|night`, `?time=0..1`, `?hud=0`) and clean, minimal controls:
>
> - **Walkable First-Person Mode (Default):** Click to lock pointer; `WASD` walk, `Shift` sprint, `Space` jump (able to vault onto low walls and explore the wing roofs), `Ctrl` crouch, full wall/floor/stair collision, plus seamless wading/swimming when stepping into the pool (with subtle underwater color shift and muffled audio).
> - **Director Mode (`C` or `?mode=director`):** Hands-off cinematic short film with zero HUD—smooth, weighted dolly and crane shots holding 5–8 seconds each, sweeping across all five signature compositions while transitioning cleanly from **Classic Pool (Day) → Golden Hour → Night Pool**:
>   1. `1` — **Hero Wide (`hero`):** Low-angle glide across the main pool toward the *Pool Rules* sign, flanking wings, and sunlit skyline.
>   2. `2` — **Corridor Spill (`corridor`):** Slow push down a cool, shadowed tiled locker hallway out toward the blinding sun-drenched pool deck.
>   3. `3` — **Waterline Macro (`waterline`):** Inches above the ripples beside a chrome ladder, showcasing refracted submerged tiles, caustics, and wet coping stones.
>   4. `4` — **Rooftop Overlook (`rooftop`):** Elevated architectural pan across the symmetrical rooftop pool and distant skyline.
>   5. `5` — **Night Pool Reflection (`night`):** Low grazing track over wet deck puddles under glowing underwater lights and warm/red bulkhead lamps.
> - Additional keys: `T` cycle time of day, `H` photo mode (freeze + supersample + hide HUD), `M` mute.
>
> ---
>
> ## 5. Procedural Web Audio
>
> Synthesize the entire soundscape via Web Audio API (unlocked on first click/key):
> - Gentle water lapping against tiled pool edges, subtly shifting to muffled low-pass underwater resonance when the player submerges.
> - Crisp procedural footsteps matching surface material (dry ceramic echo inside the tiled hallways, wet slap near pool edges, water splash in the shallow basin) with subtle tiled-natatorium impulse reverb.
> - Soft open-air rooftop wind, distant faint city air-conditioning hum, and subtle warm lamp/ballast hum in Night Pool mode.
>
> ---
>
> ## 6. Build Order, Visual Verification & 60 FPS Video Export
>
> Build and visually verify **one stage at a time** using Playwright + `world-taste`'s `world-check.mjs` (configured with Metal/WebGPU flags for Apple Silicon) and inspect `.world-check/contact-sheet.png` against both `refs/layout/` and `refs/look/`:
>
> 1. **Stage 1 — Arena Geometry & Layout Lock:** Exact Classic Pool proportions, basins, flanking wings, corridors, roofs, parapet, and distant skyline blockout verified against `refs/layout/`.
> 2. **Stage 2 — Procedural Photoreal Materials & Architectural Detail:** Micro-beveled ceramic tile shaders (grout, tile tilt, wet roughness masks), lockers, benches, showers, ladders, drains, vents, and the porcelain-enamel *Pool Rules* sign.
> 3. **Stage 3 — Water, Refraction, Caustics & Lighting Pipeline:** Physical TSL pool water, projected underwater and bounce caustics, `RenderPipeline` MRT + GTAO + reflections + ACES + HDR bloom, and the full Day → Golden Hour → Night Pool track.
> 4. **Stage 4 — First-Person Controller, Director Mode & Web Audio:** Collision, jumping, roof access, swimming, all 5 cinematic cameras, Director Mode transitions, and procedural audio.
> 5. **Stage 5 — Visual Critic Polish (Minimum 2 Full Rounds):** Log concrete flaws per camera in `CRITIQUE.md` comparing every shot side-by-side against `refs/layout/` (map accuracy) and `refs/look/` (photorealism). Fix lighting flatness, tile repetition, water realism, and scale defects before proceeding.
> 6. **Stage 6 — Performance Check, Single-File Build & 60 FPS MP4 Showcase:**
>    - **Live Performance:** Prioritize maximum photorealism over chasing arbitrary frame caps—target smooth interactive playback (`>= 30 fps`, aiming for 60 fps via instancing and MRT without downgrading shaders or geometry) on Apple Silicon M1 at 1080p, and verify `dist/index.html` runs cleanly from disk with zero errors.
>    - **Deterministic Video Exporter (`tools/render-video.mjs` / `npm run render-video`):** Build an offline frame-by-frame Playwright renderer that steps simulation time by exactly `1/60s` per frame, pipes `1920×1080` frames directly into `ffmpeg` (`libx264` high quality, `yuv420p` for X/Twitter compatibility), renders a synced `OfflineAudioContext` WAV soundtrack matching the camera cuts, and outputs a crisp, stutter-free **45–60 second, 60 fps `classic-pool-showcase.mp4`** opening on bright **Classic Pool (Day)** facing the *Pool Rules* sign and cutting through **Golden Hour → Night Pool**. Run a quick 5-second test first, verify playback, then render the full showcase video.

---

## 2. Overhaul: one daylight rig, heavy water, audio

Removes Golden Hour and Night Pool in favour of one daylight rig, rebuilds the water and caustics, replaces the `night` camera with `submerged`, and rebuilds the audio with much quieter footsteps.

> ## Major Overhaul & Multi-Round Visual Critique Pass — Magical Daylight Classic Pool
>
> We are doing a comprehensive, unhurried overhaul of **Classic Pool** to elevate **every part of the scene**—water physics and optics, magical sunlit lighting, architecture, materials, props, skyline, camera craft, and audio—into genuine "wait, is that a real photo?" WebGPU realism.
>
> Keep the exact Classic Pool layout, zero external assets, single-file `dist/index.html`, and smooth interactive M1 performance. **Do NOT render the showcase MP4 yet**—wait until I inspect the upgraded live build and audio in Chrome.
>
> ---
>
> ### 1. Lock to One Perfected Sunlit Daylight Rig (Remove Golden Hour & Night Pool)
> - **Remove Golden Hour and Night Pool completely:** Strip out the time-of-day cycle (`T` key, `?time=` transitions, Golden Hour preset, Night Pool preset, night stars, and night-only lamp/sky logic) from the renderer, HUD, URL parameters, and Director Mode.
> - **Reclaim GPU Headroom:** Because the sun is now locked to one hero afternoon angle, pre-bake static sky and environment probes at startup to eliminate the dynamic-lighting frame drop in Director Mode and spend that entire M1 GPU budget on water, god rays, material craft, and reflections.
> - **Calibrate One Magical Daylight Atmosphere:** Deep crisp azure zenith melting into luminous sunlit horizon haze, layered high sunlit cirrus clouds, warm golden-white key sunlight, cool sky-blue shadowed interiors, and rich sunlit indirect bounce.
>
> ---
>
> ### 2. Heavy Water Rebuild (Visual Centerpiece)
> Rebuild both the main pool and wading pool water into crystal-clear architectural photography realism:
> - **Multi-Scale Physical Wave Simulation:** Upgrade the surface to a layered physical heightfield combining slow basin swells, crisp high-frequency capillary ripples, subtle perimeter wall-bounce reflections, and **radiating ring ripples around the bobbing yellow floatie and stainless ladders**. In Walk Mode, wading or jumping into the pool must spawn expanding dynamic ripples.
> - **Snell Refraction, Meniscus & Wet Waterline:** Use clean depth-aware Snell refraction so submerged mosaic tiles, drains, and ladder rungs warp smoothly with zero edge-bleeding artifacts. Add a glossy **curved water meniscus** clinging subtly up the vertical edge tiles and ladder poles, plus a darker wet-tile absorption band 8–12 cm above the waterline where water laps the coping.
> - **Optical Absorption & Underwater Sun Shafts:** Tune Beer-Lambert absorption so shallow steps and walls look glassy crystal-clear while the deeper center glows vivid, jewel-like turquoise. Add soft **diagonal volumetric sun shafts piercing down through the water volume** onto the submerged floor, plus subtle drifting underwater micro-particles.
> - **Chromatic Caustics & Upward Wall Bounce:** Upgrade the projected TSL caustics with sharper cellular focusing and subtle **RGB chromatic dispersion** along the brightest caustic ridges—projected accurately along the refracted sun vector onto the basin floor, submerged walls, and ladders—and add **animated turquoise caustic light dancing upward** across shaded courtyard walls, the underside of the diving board, and doorway soffits.
> - **Fresnel Reflections & HDR Sun Glints:** Strengthen grazing-angle Fresnel reflections so the red/blue tiled walls, *POOL RULES* sign, and bright sky mirror crisply across moving ripples, topped with sharp micro-wave sun glints (`>1.0` luminance) catching restrained HDR bloom.
> - **Buoyancy & Micro-Detail:** Match the yellow inflatable floatie's gentle bobbing and tilt to the wave normal, cast a soft refracted shadow onto the pool floor beneath it, and add subtle translucent micro-bubbles near the filtration jets/skimmers.
>
> ---
>
> ### 3. Magical Sunlit Lighting & Volumetric God Rays
> - **Physical Volumetric Sun Shafts (God Rays):** Implement a half-resolution, shadow-map-occluded volumetric scattering pass (or depth-faded, Fresnel-softened raymarched shafts in TSL aligned strictly to the real sun vector). Sun shafts must stream diagonally across the rooftop parapet over the pool and **pour dramatically through the open locker-room doorways** onto the shaded red and blue tiled floors—luminous and airy, never opaque cones or hard clipping against geometry.
> - **Backlit Dust Motes:** Add delicate GPU-instanced drifting dust motes illuminated *only* where they drift through the sunlit doorway beams and corridor thresholds.
> - **Warm Indirect Floor Bounce:** Boost subtle warm sunlit bounce light off the sunny deck and doorway floor patches onto nearby brushed steel lockers, door jambs, and aluminum slat ceilings while preserving crisp, cool, ambient-occluded shadow depth in deep corners.
>
> ---
>
> ### 4. Holistic Arena, Material, Prop & Skyline Upgrade
> Audit and elevate **every surface, prop, and corner of the map** so nothing breaks realism up close:
> - **Architectural & Surface Craft:** Upgrade ceramic tiles with subtle per-tile normal tilt and faint glaze warble, realistic damp-vs-dry grout darkening near the pool coping, finely textured cast-stone coping with subtly weathered seams, anisotropic brushed steel on lockers and ladders, sharper wet-deck puddle specular reflections, and deeper architectural framing around doorways, recessed slotted drains, skylights, and aluminum ceiling slats.
> - **Hero Props & Lived-In Detail:** Upgrade geometry and shading on every prop so every close-up holds up:
>   - Yellow inflatable floatie: realistic sunlit **semi-translucent vinyl** shading with seam ribs and soft warm subsurface glow.
>   - Diving board: textured non-slip grip surface, brushed stainless fulcrum/bolts, damp underside catching animated caustics.
>   - Poolside & locker props: weathered lifebuoys with rope bindings, slatted timber benches with subtle water stains and folded towels, lockers with crisp louver vents/handles/number plates, chrome shower heads, subtly fogged locker mirrors, weathered porcelain-enamel *POOL RULES* sign, and detailed rooftop HVAC units, vents, and railings.
> - **Skyline Overhaul:** Fix the boxy beige center skyscraper behind the *POOL RULES* sign—upgrade it with darker tinted reflective curtain-wall glass, crisp vertical mullions, subtle interior parallax depth, and push the entire distant skyline deeper into bright blue-white sunlit aerial haze so it blends effortlessly behind the rooftop parapet.
> - **Photographic Optics & Grading:** Add restrained film optics in Director Mode—subtle depth-of-field on close shots (`waterline`, `corridor`), clean filmic highlight roll-off on sunlit white tiles (zero harsh clipping), and cohesive sunlit color grading.
>
> ---
>
> ### 5. Updated 5-Camera Daylight Showcase (Replace `night` with `submerged`)
> Update the five fixed cameras and Director Mode (all tuned to the single perfected daylight rig):
> 1. `1` — **`hero`:** Iconic low-angle glide across the sparkling main pool toward the *POOL RULES* sign, bobbing vinyl floatie, and sun shafts cutting across the courtyard.
> 2. `2` — **`corridor`:** Slow push down the cool shadowed locker hallway toward the bright pool deck, showcasing dramatic doorway god rays, floating dust motes, and warm bounced floor light.
> 3. `3` — **`waterline`:** Macro skim inches above the ripples beside the stainless ladder—meniscus, capillary waves, crisp Snell refraction, HDR sun glints, and chromatic caustics.
> 4. `4` — **`submerged` (replaces `night`):** Cinematic underwater glide inside the crystal-clear pool looking diagonally upward through Snell's window, volumetric underwater sun rays, caustic-lit mosaic tiles, submerged ladder rungs, and the backlit translucent yellow floatie overhead.
> 5. `5` — **`rooftop`:** Elevated sunlit architectural pan across both wing roofs, detailed HVAC units, the wading pool, glistening main pool surface, and hazy sunlit skyline.
>
> ---
>
> ### 6. Complete Procedural Web Audio Overhaul
> Rebuild and rebalance the audio mix so it sounds lush, natural, and genuinely relaxing rather than harsh or dry:
> - **Fix Loud Footsteps:** Cut footstep volume by **10–12 dB** relative to the water/ambience bed. Soften initial transient clicks, add subtle per-step pitch and filter randomization so steps never sound robotic, and match surface acoustics (soft tiled echo inside hallways, gentle damp slap near pool edges, soft water splash when wading).
> - **Richer Pool & Spatial Acoustics:** Layer natural stereo water lapping against the tiles, delicate skimmer/filtration trickle near the pool rim, occasional quiet reverb-tailed water drips echoing inside the tiled shower/locker halls, and an instant smooth low-pass underwater immersion shift when submerging in Walk Mode or cutting to the `submerged` camera.
> - **Magical Director Atmosphere:** In Director Mode (and the offline film soundtrack), weave a very subtle, warm, sunlit ethereal ambient shimmer/pad gently beneath the real water and rooftop breeze so the showcase film feels nostalgic and magical without overpowering the water acoustics. Keep first-person Walk Mode purely grounded natural acoustics.
> - Run an offline audio-only check confirming zero clicks, zero clipping (peak <= -2 dB), and footsteps sitting softly underneath the ambient water bed.
>
> ---
>
> ### 7. Mandatory Multi-Round Visual Critique Loop (Do Not Rush)
> Do **not** stop after the first build that passes automated checks. Execute **2 to 3 full visual critique-and-fix rounds** targeting *everything* across the entire arena:
> - **In Every Round:**
>   1. Capture the updated contact sheet (`npm run check`) **and full-resolution `1920×1080` stills** of all 5 cameras (`hero`, `corridor`, `waterline`, `submerged`, `rooftop`) plus the 0.25x motion strip.
>   2. Inspect every full-resolution 1080p still closely against both `refs/layout/` (map faithfulness) and `refs/look/` (photorealism)—explicitly hunting for the weakest remaining visual tells across **water, underwater clarity, god-ray softness, tile/grout realism, prop geometry/materials, reflections, skyline blend, shadow contrast, and framing**.
>   3. Log every single flaw concretely in `CRITIQUE.md`, fix all major and medium issues, rebuild, and re-capture for the next round.
>   4. Only exit the critique loop once a full 1080p pass shows zero obvious CG tells, zero clipping/banding, and cohesive photorealism across all five shots.
>
> ---
>
> ### 8. Final Verification & Open-Source Polish
> 1. Update the MIT `LICENSE` holder to `reivorien` and add explicit MIT attribution to `StarKnightt/world-taste` in `README.md` for `tools/world-check.mjs` and `src/world-taste-hook.js`.
> 2. Update `README.md` to reflect the single perfected daylight rig and the new `submerged` camera.
> 3. Rebuild `dist/index.html`, run the offline zero-error ship check, all walking/audio tests, and the M1 1080p performance benchmark.
> 4. Send me the final `.world-check/contact-sheet.png` plus full-size stills of `hero`, `corridor`, `waterline`, `submerged`, and `rooftop`. **Do NOT run `npm run render-video` yet**—wait for my go-ahead after I walk around and listen to the live build in Chrome.

---

## 3. Pro-Mist and blind critic polish

Adds the Black Pro-Mist 1/4 diffusion look, cool-tinted ambient occlusion, silhouette skyline fog, glassy bubbles and critique rounds judged by a blind visual critic subagent.

> Quota is back—please finish **Critique Rounds 2 and 3** on full `1920×1080` stills to elevate **everything across the entire project** (lighting, atmospherics, water, underwater optics, architecture, props, reflections, camera craft, and audio) into a breathtaking final build before we render the showcase video.
>
> **Core Creative Direction:** Push Classic Pool from "clean architectural daylight" into a **dreamy, luminous, sun-drenched summer nostalgia look**—pairing hyper-real wet ceramic architecture with the optical feel of a **Black Pro-Mist 1/4 diffusion filter** and the atmospheric depth, shadow-carved crepuscular rays, and dark-frame/bright-core contrast of dreamlike underwater/architectural cinema.
>
> **Hard Guardrails:**
> - **Do NOT render the showcase MP4 yet** (`npm run render-video` stays paused until I inspect the final stills and live build in Chrome).
> - **Do NOT downgrade image quality to chase 60 fps live on M1**—30–45 fps live is completely fine because our final showcase MP4 renders deterministically at locked 60 fps.
> - **Do NOT let `world-taste`'s neutral stock-photo saturation/contrast warnings flatten this dreamy look** back into dry, clinical realism.
>
> ---
>
> ### 1. Dreamy Pro-Mist Bloom, Dark-Frame Contrast & Plush Ambient Occlusion
> - **Dark-Frame / Bright-Core Contrast:** Anchor the heavy glow with rich, deep foreground and interior shadows (cool locker hallways, shaded courtyard corners, doorway reveals, under benches/diving board) framing blindingly bright sunlit openings. That contrast is what makes heavy bloom read as velvety and magical instead of milky.
> - **Harder, Velvety Pro-Mist Bloom:** Push HDR bloom noticeably further with a wider multi-mip diffusion radius and a lower soft-knee threshold (~0.75–0.85). Sunlit white tiles, locker doorways opening to the courtyard, chrome ladder edges, and sparkling wave crests should cast a **soft, nostalgic sunlit halation** into adjacent shadows without harsh clipping.
> - **Deeper, Cool-Tinted Ambient Occlusion (GTAO):** Strengthen and widen ambient occlusion in wall/floor corners, tile crevices, recessed drains, and door jambs, tinting deep AO softly cool sky-indigo (never muddy grey) so the luminous bloom pops against plush shadow depth.
> - **Shadow-Carved Crepuscular Sun Shafts:** Restore full volumetric raymarch step counts (with blue-noise/interleaved jitter to prevent banding). Carve crisp alternating bright beams and dark shadow gaps—never flat, milky mist cones—streaming diagonally over the left parapet across the pool in `hero` and pouring sharply through the skylight and doorways in `corridor`, catching delicate backlit dust motes.
>
> ---
>
> ### 2. Glowing Turquoise Water & *Abyssal*-Grade `submerged` Shot
> Keep the baked wave-texture optimization, and push both above-water and underwater optics to showstopper level:
> - **Radiant Internal Water Glow:** Boost volumetric turquoise subsurface in-scatter and internal bounce inside both pools so the basin glows jewel-like in the sunlight—glassy crystal-clear over shallow tiled steps, luminous deep turquoise in the center, with bright sunlit water patches blooming softly into the air.
> - **Pinpoint Blooming HDR Sparkles:** Scatter crisp, sub-pixel HDR specular sun glints (`>1.0` luminance) across sunlit wave crests and wet coping rims so the water surface shimmers delicately through the bloom pass.
> - **Stronger Upward Caustic Bounce:** Let animated turquoise/chromatic caustics dance more visibly across shaded courtyard walls, doorway arches, and the underside of the diving board.
> - **Upgrade `submerged` to Cinema Grade:**
>   - Sharpen the underwater sun shafts into **distinct alternating bright/dark radial striping** fanning down from surface wave ripples through Snell's window.
>   - Upgrade the rising bubbles from tiny specks to **varied, larger glassy refractive bubbles with crisp bright Fresnel rim highlights** catching the sunbeams, plus delicate blooming sunlit underwater motes drifting in the water volume.
>   - Enhance warm sunlit **subsurface translucency** along the welded yellow floatie's ribbed vinyl seams so overhead sunlight visibly glows through the raft from below.
>
> ---
>
> ### 3. Silhouette-Driven Luminous Skyline Fog
> - **Floating Rooftop Sanctuary:** Wrap the distant skyscrapers behind the parapet in thicker, **glowing sunlit summer mist** using height-weighted exponential fog plus warm-white/pale-azure solar Mie forward scattering. Let the lower halves of the towers dissolve smoothly into bright, dreamy atmospheric mist so the distant buildings read as clean, luminous tonal silhouettes rising behind the rooftop. Keep the courtyard air itself crisp and clear (only carved sunbeams, zero milky haze over foreground tiles).
>
> ---
>
> ### 4. Undo Round 1 Emergency Speed Cuts & Holistic Arena/Prop Polish
> Reverse the three Round 1 shortcuts that degraded image quality, then audit every surface and prop in the arena at 1080p:
> - **Upgrade Depth of Field (`corridor` & `waterline`):** Replace the cheap one-pass DoF with a proper depth-aware, bleed-rejected gather pass and pull back blur radius ~35–40% so the sunlit courtyard seen through the `corridor` doorway stays dreamy yet crisp (not tilt-shift mushy) and the white depth-bleed edge specks along the far coping in `waterline` vanish completely.
> - **Restore Mirror Resolution & Fix Deck Puddles (`hero` & `rooftop`):** Raise planar/puddle mirror resolution back up, remove stray grey damp blotches out on the dry foreground deck (confine wetness strictly to natural splash zones around coping stones and ladders), and cut diffuse darkening so wet patches gleam brightly with crisp sky Fresnel reflections instead of looking like muddy grey stains.
> - **Full Surface & Prop Audit:** Inspect every surface and prop at 1080p and refine any remaining CG tells—subtle per-tile glaze warble and damp-vs-dry grout darkening, weathered cast-stone coping seams, anisotropic brushed steel lockers (vents, handles, number plates), slatted timber benches and terry towels, diving board non-slip grip and stainless fulcrum, weathered lifebuoys with rope bindings, fogged locker mirrors, recessed slotted drains, rooftop HVAC units/membrane weathering, and the porcelain-enamel *POOL RULES* sign.
>
> ---
>
> ### 5. Complete Procedural Web Audio Overhaul
> Match the dreamy, lush visuals with an equally immersive, spotless Web Audio mix:
> - **Refined Footsteps:** Keep footsteps sitting softly beneath the ambient water bed (~11–12 dB cut from original), with smooth click-free attacks, subtle per-step pitch/EQ randomization, and natural surface transitions (subtle ceramic hall echo → soft damp-sole tap near coping → organic water wade/splash).
> - **Rich Spatial Pool & Corridor Acoustics:** Layer deep, relaxing stereo water lapping (soft low-end basin swell + crisp edge ripples), delicate skimmer/filtration trickle near the coping, quiet reverb-tailed water droplets echoing inside the tiled locker/shower halls, and a soft open-air rooftop breeze that shifts smoothly as you walk out of the sheltered corridors.
> - **Immersive Underwater Soundscape:** Ensure diving in Walk Mode or cutting to `submerged` smoothly transitions into warm hydrophone acoustics (deep low-pass pool resonance, faint filtration hum, and gentle rising bubble fizz).
> - **Dreamy Director Mode Shimmer:** In Director Mode (and the future offline MP4 soundtrack), weave a restrained, warm, nostalgic ethereal ambient shimmer/pad gently beneath the water and breeze so the showcase feels magical without overpowering the natural water acoustics. Keep Walk Mode purely grounded acoustic ambience.
> - **Offline Audio Check:** Run an audio-only render verifying zero clicks, zero clipping (peak <= -2 dB), smooth cut transitions, and comfortable loudness balance.
>
> ---
>
> ### 6. Mandatory Rounds 2 & 3 With a Blind Visual Critic Subagent
> Do **not** rely solely on self-critique in this main thread:
> 1. **Round 2:** Implement all upgrades above, rebuild, and capture full `1920×1080` stills of all 5 cameras (`hero`, `corridor`, `waterline`, `submerged`, `rooftop`) plus Director Mode frames and the 0.25x motion strip.
> 2. **Spawn a Blind Critic Subagent:** Launch a separate subagent that receives **only the rendered `1920×1080` stills and the visual references** (never the source code, shader explanations, or design excuses). Instruct it to inspect every pixel ruthlessly and grade every defect (severe / major / minor) across bloom/AO balance, ray quality, puddle reflections, skyline fog, DoF edges, underwater bubbles/rays, tile/prop realism, and composition.
> 3. **Round 3:** Log every finding in `CRITIQUE.md`, fix **all severe and major defects** (plus high-impact minor tells), rebuild, re-capture all 5 full-size `1920×1080` stills, and run one final blind critic pass to confirm every frame holds up cleanly.
>
> ---
>
> ### 7. Final Verification & Open-Source Repo Hygiene
> 1. Cleanly archive/separate the earlier v1 multi-time-of-day log inside `CRITIQUE.md` so the repository accurately documents this single-daylight build.
> 2. Check the exact MIT copyright notice from `StarKnightt/world-taste` and match it in `README.md` alongside the `reivorien` MIT `LICENSE`.
> 3. Rebuild standalone `dist/index.html`, verify zero network requests and zero console errors from disk, re-run all walking/audio tests and M1 1080p performance measurements, and send me the final `.world-check/contact-sheet.png` plus all five `1920×1080` stills. Wait for my final live Chrome approval before running `npm run render-video`.
