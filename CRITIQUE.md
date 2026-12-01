# Critique log

Each round captures all five cameras, compares them with the layout references
(`refs/layout/`) and the photographic ones (`refs/look/`, side by side with
`tools/compare.sh`), runs `tools/world-check.mjs`, and lists concrete flaws.

The current build (one afternoon sun) comes first. The log of the earlier build
with day, golden hour and night is archived at the bottom.

# Current build: one afternoon rig

## Rounds

### Round 1: own review (1920x1080, all five cameras and the 0.25x strip)

| Shot | Flaw seen | Fix |
|---|---|---|
| submerged | Raft read as separate tubes with gaps from below | Welded sheet under the tubes, lower and with less refraction offset on floating things |
| submerged | Walls flat, underside of surface noisy, drain frame yellow | Faint moving caustic on walls, calmer capillaries below, white plastic frame |
| hero | No visible sun shafts across the courtyard | Beams combed along the sun; a first pass washed out the far wall and was cut back |
| hero | Deck puddles read as grey stains | Sharper puddle mirror, drying rim, lighter damp patches |
| corridor | Doorway milky, little warm bounce | Less and striated hall haze, warm light from sunlit floor patches |
| waterline | Few sun glints, black coping joints | Second layer of glinting facets, paler mortar |
| rooftop | Striped boxy tower, flat roof membrane | Quieter ribbon facades, grit and stains on the roof |
| all | 25 to 34 ms frames | Waves baked to a texture, one-pass depth of field, smaller mirrors, fewer march steps |

### Round 2: blind critic

Captured at 1920x1080: five stills, the eight-frame 0.25x strip and six Director
frames. A separate agent saw only those images and the references: no source,
notes or explanations. Verdict: **all five stills failed.** All 92 findings follow,
with what round 3 did about each. "Improved" means better but not claimed solved;
"Kept" means deliberate or correct as rendered.

| # | Grade | Where | Finding | Round 3 action | Status |
|---|---|---|---|---|---|
| 1 | severe | hero | Towers are pale half-transparent slabs with ruled grids and melting bases | Height mist rebuilt so upper floors stay solid; facade and roof tones vary; more low blocks; near towers keep a trace deep in the mist | Fixed |
| 2 | severe | hero | Caged lamp grows out of the clock | Clock moved along the wall | Fixed |
| 3 | severe | hero | Blue and red bays are flat empty placeholders | Benches, service doors, towel rails, towels, hose reels, brighter lamps | Fixed |
| 4 | major | hero | Sunbeams are broad grey smears with no gaps | Beams now come only from light that clears the blue parapet, split into golden sheets, held back over sunlit surfaces | Fixed |
| 5 | major | hero | Sawtooth shading band on the upper walls | Roof fascia, parapet and wall heads re-seated so no ledge or open underside is left | Fixed |
| 6 | major | hero | Lamp shadows are fuzzy offset squares | Tighter sun shadow frustum and filter radius | Improved |
| 7 | major | hero | Unidentifiable blue ring on a pole | Leaf skimmer removed | Fixed |
| 8 | major | hero | Pool is a pale flat veil without sparkle or crisp reflection | Smaller capillaries, less milky body, sharper mirror, stronger caustic net, new glints | Improved |
| 9 | major | hero | Vertical streaks on the right of the pool | Less reflection distortion | Improved |
| 10 | minor | hero | Dotted mesh near the water | This is the slotted overflow grate seen at distance | Kept |
| 11 | major | hero | Float is flat, with pale teeth under the front tube | Ribs shortened inside the end tubes, under-sheet narrowed | Fixed |
| 12 | major | hero | Diving block reads as a bathroom scale | Rebuilt as an open stainless stand with grab rails | Improved |
| 13 | major | hero | Two blank tiled blocks fill the lower corners | Camera moved past the end walls | Fixed |
| 14 | major | all | Haze, lifted blue-grey shadows, no contact darkening | Black lift cut, firmer S curve, stronger occlusion, higher veil threshold | Fixed |
| 15 | major | hero | Deck is dry lacquer with identical tiles; pink patches | More tone, tilt and grime variation; gentler wet mirror. The pink is bounce from the red wall | Improved |
| 16 | minor | hero | Dashed strip along the top edge | Same roof joint fix as 5 | Fixed |
| 17 | minor | hero | Black groove and grainy ledge above the bands | The dark course on the north wall is a deliberate tile stripe; the ledge went with fix 5 | Kept |
| 18 | minor | hero | NO DIVING deck plate is mushy | Plate is only a few pixels tall at this distance | Open |
| 19 | minor | hero | Towels are rigid slabs | Draped towel with folds on the near bench | Improved |
| 20 | minor | hero | Lifebuoy has loose wire rope and a tan tab | Thicker, tighter rope; quieter bracket | Fixed |
| 21 | minor | hero | Black rod through lamp cages | Removed | Fixed |
| 22 | minor | hero | Drain is a flat blue rectangle | Grey slats seated flush | Improved |
| 23 | severe | corridor | Skylight reads as a hanging grey screen | Frosted lit pane and daylit shaft reveals | Fixed |
| 24 | major | corridor | Ceiling light clipped, no frame or diffuser | Dimmer diffuser with egg-crate bars | Fixed |
| 25 | major | corridor | Beams over solid ceiling; soft bands lift the blacks | Hall haze more than halved with no uniform base | Fixed |
| 26 | major | corridor | Bright slits under walls | Walls standing on the deck now sink slightly into it | Fixed |
| 27 | major | corridor | Lockers are murky mauve with a repeated streak | Neutral satin paint, scratches, scuffs, door shadow lines, less warm fill | Improved |
| 28 | major | corridor | Hinges are floating black bars | Removed | Fixed |
| 29 | major | corridor | Handle plate blazes white; other is an orange mirror | Satin finish on both | Fixed |
| 30 | major | corridor | Courtyard is a frosted-glass blur | Depth of field radius almost halved | Fixed |
| 31 | minor | corridor | Dust looks like sensor noise | Dust dimmed by about 40 percent | Improved |
| 32 | minor | corridor | Slat ends are stubby and jagged | Not addressed | Open |
| 33 | minor | corridor | Floor is clean with little water | Wet footprints now cross the threshold | Improved |
| 34 | severe | waterline | Reflections and steps are hard-edged torn patches | Refraction blends by how trustworthy the screen sample is, with no hard switching | Fixed |
| 35 | severe | waterline | White quadrilaterals float in the water | The coping had no underside, so the mirror view saw through it | Fixed |
| 36 | severe | waterline | Coping plaques, black end slivers, blue pinstripe, blotchy undersides | Continuous cast-stone beams with joints drawn in the material | Fixed |
| 37 | severe | waterline | Chrome has barcode stripes and a teal capsule | Satin chrome, unboxed soft reflections, float left out of the probes | Fixed |
| 38 | major | waterline | Rails smear, treads disconnected, a floating rod | Thicker rails, wall flanges, clamp collars, underwater metal shading | Improved |
| 39 | major | waterline | Screen-door hatch on the water | Per-frame noise removed from the water shafts | Fixed |
| 40 | major | waterline | Identical firefly sparkles and a milky cloud | Glints rebuilt as fixed drifting facets of varied strength | Fixed |
| 41 | major | waterline | Hard cut-out deck puddle | Soft puddle edges | Fixed |
| 42 | major | waterline | Dim, cold, dusk-like | Recomposed on the sunlit east ladder against the red wing | Fixed |
| 43 | minor | waterline | Flip-flops look like toy boats | Moved out of the compositions | Fixed |
| 44 | minor | waterline | Unidentifiable slots and a green lump | Out of the new framing | Fixed |
| 45 | minor | waterline | Diagonal blue smudges and rainbow fringes on the coping | Underwater lighting now stops at the basin walls | Fixed |
| 46 | minor | waterline | Cut-off tubes, mushy background | Whole ladder framed | Fixed |
| 47 | severe | submerged | Bubbles are identical icons with two dots | Irregular lenses with a bright cap, dark keel and varied softness | Improved |
| 48 | severe | submerged | Float is neon-piped yellow-green, ruler-edged and hovering | Warm shaded vinyl, soft seam glow, contact line where it meets the water | Improved |
| 49 | severe | submerged | Surface has a torn cyan patch, flat void and grey blobs | Mirrored tiled basin computed where the screen has no answer; smooth window edge | Fixed |
| 50 | severe | submerged | Ladder and steps are pale line drawings | Darker underwater metal and risers | Improved |
| 51 | major | submerged | Milky ray fan with little striping | Narrower, brighter-contrast rays that reach the floor | Fixed |
| 52 | major | submerged | Wall fittings are floating hoops | Solid faces in flat moulded rings | Improved |
| 53 | major | submerged | Walls are pixel-block squares | Calmer mosaic, darker grout, shaded risers | Improved |
| 54 | major | submerged | Drain is a thick white tray | Flush grey grate | Fixed |
| 55 | major | submerged | No float shadow; caustics are not a net | Darker float shadow, higher caustic contrast | Improved |
| 56 | minor | submerged | Button-like plate | It is a depth marker | Kept |
| 57 | minor | submerged | Ruled line and ghost rectangle | Same surface fix as 49 | Improved |
| 58 | minor | submerged | Uniform specks | Not addressed | Open |
| 59 | severe | rooftop | See-through repetitive towers over a void | As 1 | Fixed |
| 60 | severe | rooftop | Coloured bands jump at the front corners; black cracks | Bands unified and corners closed | Fixed |
| 61 | major | rooftop | Grey beam stripes over everything | Beams confined to the shaded side of the courtyard | Fixed |
| 62 | major | rooftop | Red and blue loops beside the ladder | These are the shadows of the ladder rails | Kept |
| 63 | major | rooftop | Grey blob puddles and bright slivers under the bench | Soft puddle edges | Improved |
| 64 | major | rooftop | Milky shallow pool, no float shadow | Less milky water, darker float shadow | Improved |
| 65 | major | rooftop | Blank foreground walls | Higher camera that takes in the wading pool and stairs | Fixed |
| 66 | major | rooftop | Glowing handrail with a heavy navy zigzag | Satin stair rails and a slimmer glass-top rail | Improved |
| 67 | minor | rooftop | Seam on the right facade | Corner rebuilt | Fixed |
| 68 | minor | rooftop | Diving board looks like a phone | As 12 | Improved |
| 69 | minor | rooftop | Cloned air conditioners, marbled roof, drawn cable | Units vary in size; quieter membrane | Improved |
| 70 | minor | rooftop | Tile shimmer | Not addressed beyond temporal anti-aliasing | Open |
| 71 | minor | rooftop | Unidentifiable wall slots | These are wall lamps and scuppers | Kept |
| 72 | severe | director | White rectangle with a black blob on the water | As 35 | Fixed |
| 73 | major | director | White smear in the pool | As 35 | Fixed |
| 74 | major | director | Round caustic patch stamped on the blue wall | Wall caustic bounce blurred and folded smoothly | Fixed |
| 75 | major | director | White hairline and rainbow speckle along the drain channel | As 45 | Fixed |
| 76 | major | director | Pale hard puddles | As 41 | Fixed |
| 77 | major | director | Red glowing gaps under walls | As 26 | Fixed |
| 78 | minor | director | Slivers at frame edges, bare room, big dust | Moves re-staged | Improved |
| 79 | major | director | Submerged faults and a white sliver beside the float | As 49 | Fixed |
| 80 | severe | director | As 60, plus ghost towers and painted-on beams | As 59 to 61 | Fixed |
| 81 | major | director | One frame dim and blue against the others | Waterline recomposed in sun | Fixed |
| 82 | severe | motion | Glare cloud pumps between frames | The broad glint term was removed | Fixed |
| 83 | severe | motion | Sparkles jump and would strobe | As 40 | Fixed |
| 84 | severe | motion | White quads persist | As 35 | Fixed |
| 85 | major | motion | Hard patches morph with no travelling wave | As 34 | Fixed |
| 86 | major | motion | Zigzag rail reflections, no entry rings | Calmer ripples; rings at the rails are subtle | Improved |
| 87 | minor | motion | Black squiggles, hatch, frozen chrome highlights | Hatch gone; refracted lines still break up | Improved |
| 88 | major | all | Identical tiles, no wear | More tone variation and grime; chips remain rare | Improved |
| 89 | major | all | Look inconsistent between shots | One grade; waterline relit by composition | Fixed |
| 90 | major | all | Sign drops THANK YOU and adds 5. NO DIVING | Intentional: the brief asks for these five rules | Kept |
| 91 | minor | all | Platform and benches differ from the game map | Layout is an architectural reading of the map | Kept |
| 92 | minor | all | Stepped central tower unrecognisable; wading pool never shown | Wading pool now in the rooftop shot; the tower is still generic | Improved |

Tally: 53 fixed, 28 improved, 7 kept, 4 open.

### Round 3: fixes

The main changes: refraction, glints and the underside of the water rewritten;
sun shafts rebuilt as sheets over the blue parapet; height mist and skyline
reworked; coping, roof joints, corners, diving board, ladders, north bays and
skylights rebuilt; hero, waterline, corridor and rooftop reframed; firmer
contrast and occlusion. The statuses above are my own reading of the round 3
frames; the final blind pass below is the independent check.

### Final blind pass

A fresh agent saw only the round 3 captures (five stills, motion strip, nine
Director frames) and the references. Verdict: **all five stills failed again**,
with 33 findings. It also disagreed with several "Fixed" marks above (skyline,
beams, water, ladder, float), so read the round 2 statuses as claims it did not
fully accept.

| # | Grade | Shot | Finding | What changed afterwards | Status |
|---|---|---|---|---|---|
| 1 | severe | hero | A broken navy slash splits the right parapet | Roof fascia and parapet re-seated; no open underside | Fixed |
| 2 | major | hero | Skyline is razor-edged boxes and blank blocks | A little more height mist, louvres on blank blocks | Improved |
| 3 | major | hero | Beams are flat soft stripes starting in mid-air | Sheets reach back over the parapet, crisper gaps | Improved |
| 4 | major | hero | Identical specks sprinkled evenly, even in shade | Glints gathered into drifting patches on crests, only where the sun reaches | Improved |
| 5 | major | hero | Float is uniform plastic with no contact | Sits higher, shaded water round it, welded grooves | Improved |
| 6 | major | hero | Chrome rails turn to black stubs at the water | Underwater metal shading rebuilt; softer meniscus. Highlight bloom kept as halation | Improved |
| 7 | major | hero | Blocky white pixels and a one-pixel white wire by the ladder | Grate rail lowered, so the wire is gone; a small blocky sun patch remains (shadow-map resolution) | Improved |
| 8 | major | hero | Wet deck is a uniform gloss without puddle edges | Crisper puddle edges against a more satin damp film, finer wetness map, sharper deck mirror | Improved |
| 9 | major | hero | Left third is lifted blue murk with little halation | Only a stronger edge falloff | Open |
| 10 | minor | hero | Dashed aliasing, a white bar under the bench, diving block reads as a table, tube towels | Block rebuilt as on the map; the bar is sunlight under the bench; aliasing and towels unchanged | Open |
| 11 | major | corridor | Two locker slabs eat 40% of the frame | Camera moved forward | Improved |
| 12 | major | corridor | Courtyard heavily blurred and milky | Blur radius 1.35 to 0.8, much less haze in the doorway | Fixed |
| 13 | major | corridor | Beams look printed on the wall | Narrower indoor rays | Improved |
| 14 | major | corridor | Dust is hard white dots | Softer and dimmer | Improved |
| 15 | major | corridor | Bright hairline under the walls | Sun shadows leaked at wall feet; walls now cast with their sunward faces | Fixed |
| 16 | major | corridor | Floor shows no wetness or reflection | Water film inside the threshold | Improved |
| 17 | minor | corridor | Soffit looks like veneer, noisy threshold, grey skylight | Quieter bounce on soffits; skylight lit | Improved |
| 18 | severe | waterline | A torn refraction patch hangs between the rails | It was the mirrored wall breaking up: mirror read softer, bent less, rendered larger | Improved |
| 19 | severe | waterline | Submerged ladder is flat black bars with an odd peg | Underwater metal shading rebuilt, stand-off peg and black collars removed | Fixed |
| 20 | severe | waterline | Wall light looks like a mirror on a stalk | Pool lights moved clear of the ladder, matte face | Fixed |
| 21 | major | waterline | Sparkle dots on dry coping and submerged tile | Coping beads only where wet; surface glints clustered | Improved |
| 22 | major | waterline | Background is cream blur | Lower exposure, less blur | Improved |
| 23 | major | waterline | Blue smear that breaks up across frames | As 18; a hard edge still shifts at the far left in the motion strip | Improved |
| 24 | minor | waterline | Stair-stepped step stripe and ragged rail edges | Not addressed | Open |
| 25 | major | submerged | Dark cut-out halo round the float | Outline shade cut to a third | Improved |
| 26 | major | submerged | Surface like marbled paint with dark blobs; plain sky window | Calmer swell and softer mirrored tiles. A dark mirrored ring remains | Open |
| 27 | major | submerged | Rails stop as stubs, rungs hang, a rod ends in a ball | Rod removed, rails shaded as tubes; the ladder is still faint at this distance | Improved |
| 28 | minor | submerged | Flat drain, even bubbles, milky discs, caustic fringes | Paler grate, nearest bubbles hidden | Improved |
| 29 | severe | rooftop | Ghostly boxes in blank white with no streets | Many more low blocks, deeper azure between them | Improved |
| 30 | major | rooftop | Stair sides are slats split by black slits | Square-edged steps close into solid flanks | Fixed |
| 31 | major | rooftop | Wall runs into the railing, vent through a skylight, stray hoses | Wall shortened, vent moved, cable rerouted | Fixed |
| 32 | major | rooftop | Dry repetitive deck; pool looks like noise; model-like | Not addressed | Open |
| 33 | minor | rooftop | Overlay-like beam; benches and diving block differ from the map | White diving block restored, beams faded when seen from above; benches unchanged | Improved |

Tally after one more fix pass: 7 fixed, 21 improved, 5 open.
**The frames captured after these changes have not been judged by a blind critic.**
These statuses are my own reading of them.

## Still different from the references, and why

- The wet deck reads more as smooth lacquer than as water standing on tile.
- The skyline is instanced box massing with shader facades; in the rooftop shot
  it can look like a model.
- Underwater, distant metal and step edges are faint behind the sun shafts, and
  the surface mirrors wall lights as dark shapes.
- Small sun patches near the camera show the shadow map's resolution.
- Lockers, towels and roof tiling are plainer than their photographic references.
- The check tool reports the corridor darker, the underwater shot more saturated
  and flatter, and the rooftop less saturated than the reference average. The
  darkness, colour and mist follow the brief's dark-frame, bright-core look.
- The sign reads as the brief specifies, including "NO DIVING", without "THANK YOU".
- It runs at about 31 to 49 fps at 1080p on an M1. Image quality was not traded
  for 60 fps live; the film export is frame-locked.

# Archive: v1 build (day, golden hour, night)

Superseded by the single afternoon rig. Kept as a record; its cameras, times of
day and numbers no longer match the build.

### Round 1

Compared: hero vs `classic-loading` + `hero-day-pool-ladders`; corridor vs
`classic-spawn-b` + `corridor-lockers-daylight`; waterline vs `classic-wading-pool`
+ `water-tiled-pool-clarity`; rooftop vs `classic-roof` + `golden-pool`; night vs
`night-loading` + `night-deck-lamps`. world-check: no must-fix; warnings: hero less
saturated, waterline brighter, night darker than the reference average.

| # | Camera | Flaw | Fix |
|---|--------|------|-----|
| 1.1 | hero, rooftop | Skyline towers read as cardboard boxes: one flat window grid, no depth, no crowns | Facade shader: mullions, reveals, blinds, cornices, glass tints; vertical fins on near towers |
| 1.2 | hero | Shaded red facade has a frosted, speckled glare at grazing angles | Geometric specular anti-aliasing; calmer glaze ripple and tile tilt |
| 1.3 | hero | North passage mouths nearly black; the original shows clear blue and maroon tiled recesses | Lighter passage glaze, stronger passage lamps |
| 1.4 | hero, waterline | Coping and wall caps look like styrofoam | Smoother, darker cast stone; weaker bump |
| 1.5 | hero | Water paler than reference turquoise | More red absorption and turquoise in-scatter |
| 1.6 | hero | Soft contrast: shade too bright next to sunlit deck; sky featureless | Less sky fill, stronger sun, fuller cirrus |
| 1.7 | corridor | Ceiling is a black void; real halls have lit slat ceilings | Aluminium slat ceiling in halls and passage |
| 1.8 | corridor | Lockers read as rusty dark steel with blotches | Brighter brushed finish, far less smudging |
| 1.9 | waterline | Ladder chrome looks like glass against the white deck | Darker, slightly rougher stainless |
| 1.10 | rooftop | Golden hour washed pink; shadows lack bite | Deeper amber sun, stronger key, dimmer fill, sun glare in the haze |
| 1.11 | night | Pool not the brightest large area; flood pools on deck barely read | Stronger underwater lamps, glow and floodlights |
| 1.12 | night | Skyline nearly unlit compared with Night Pool | More lit windows, brighter, red obstruction lamps |
| 1.13 | hero | Black slot under the facade fascia | Shallower roof overhang |

Round 1 result: all items addressed. The grazing-angle speckle (1.2) turned out to be
screen-space occlusion sampling a depth buffer at twice its resolution; the AO
prepass now runs at half resolution and AO fades out at grazing angles.

### Round 2

Same comparisons, re-captured. world-check: no must-fix; warnings: hero brighter and
less saturated, waterline brighter, night darker than the reference average.

| # | Camera | Flaw | Fix |
|---|--------|------|-----|
| 2.1 | hero, waterline | Sunlit white deck sits near clipping | Lower day and golden exposure |
| 2.2 | hero | Water less saturated than the original's turquoise | Stronger red absorption, deeper in-scatter |
| 2.3 | hero | Foreground wall tiles look crumbly | Less wall grime |
| 2.4 | corridor | Halls now warm and bright; brief asks for cool, shadowed corridors against blinding sun | Cool-white panels, lower day lamp level and shot exposure |
| 2.5 | night | Pool still not the most luminous area; deck too bright | Brighter, more saturated underwater glow; lower night exposure |
| 2.6 | rooftop, film | Golden hour never faces the low sun | Re-stage the sundown move to look into the sun across the water |

Round 2 result: all items addressed. The sundown move now starts high in the
north-east and settles at eye level looking into the sun, so the film passes through
amber glare, pink dusk and into night without a cut.

After round 2 one more pass toned down and re-saturated the underwater glow so the
night pool keeps its mosaic instead of washing out to pale cyan.

### v1 final check

`tools/world-check.mjs` at 1920x1080 against all 27 references: no must-fix items.
Remaining warnings and why they stand:

- Hero and corridor less saturated, corridor and night darker than the reference
  average: the average includes near-monochrome turquoise water close-ups and a
  flat-lit white locker room. The arena is mostly white tile (as on the map), and
  the brief asks for shaded corridors and a dark Night Pool.
- Waterline brighter: sunlit white coping and deck fill the upper half.

A soundtrack-only render then showed a one-sample click at the start of one-shot
sounds (a new gain node sits at 1 until its first scheduled value). With that fixed
the film mix averages -19 dB instead of -26 dB at the same -3 dB peak.

### v1: still different from the references

- The skyline is instanced box massing with shader facades. Up close it lacks real
  window depth; it is only ever seen beyond the parapet through haze.
- Chrome and glazed tile reflect box-projected probes, so curved metal reflections
  are approximate (no screen-space or ray-traced reflections).
- The rules sign adds "5. NO DIVING" (per the brief) and drops the original's
  "THANK YOU" line.
- The original is brighter and flatter at night; ours keeps more contrast so the
  underwater and bulkhead lamps read as the light sources.
- Footprints and puddles are painted into a static wetness map; they do not dry or
  form as the player walks.
