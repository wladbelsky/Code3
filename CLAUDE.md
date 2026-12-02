# Code 3 — Wallpaper Engine web wallpaper

Isometric three.js scene of a small US town's public safety center: a fire station, a police station and EMS, the
hospital, houses, a school and a park around them. Units roll out to calls on their own and come back; a dispatch
terminal (CAD) logs the radio traffic. The music sets how busy the town is (`LOAD`), the light bars flash to the beat.
Built on the engine of Forward Air Base (`../Forward Air Base`, same author): utilities, seasons, sky, effects, the
main loop, audio analysis, the panel, the settings drawer and the test harness come from there.
Runs 24/7 inside Wallpaper Engine (CEF/Chromium); also previewable in a normal browser.
User-facing docs: `README.md` (keep it in sync when behaviour or properties change).

## Plan (stages)
1. Skeleton from FAB — done. 2. Town and complex (`city.js`) — done. 3. Units: apparatus models, `Unit` state machine,
roll out / return, road graph (`roads.js`), traffic rules — done. 4. CAD: calls, unit assignment, status, line pools,
the terminal UI — done. 5. Scenes on site: structure fire, crash, car fire, crews, transport to the hospital — done. 6. Helicopters
(medevac, police) — done. 7. Civilian traffic yielding to lights and sirens — done. 8. Load from the music, persistence, the new panel (a graphite
dispatch board), the splash and the settings drawer to match — done (see "Panel & persistence"). 9. Polish: performance (vegetation sectors, merged doors, instanced signal lamps), the animated
preview GIF, screenshots, README — done; left: the Workshop upload (by hand, from WE) and GitHub Pages for the live demo.
**Plan B** (three.js r187 / WebGPU, clustered lights, the beam, bloom, fewer draw calls) — done. **Plan C** (the thunderstorm) — done.
**After stage 9** (approved, in this order): civilian headlights at night — done; drills at the station in quiet hours —
done; routine vehicles (school bus, garbage truck, delivery van) — done; weather (rain / fog, wet reflections, more crashes) — done;
2nd-alarm fires with the neighbouring districts' units joining — done; a police pursuit with Air 1 — done; pedestrians — done (A1 doors and goals, A2 room
and onlookers, A3 umbrellas / winter, A4 vehicles give way, A5 the foot pursuit, A5a the crews as the same figure, A6 the
`peds` property, tests, docs: see "Pedestrians"). Also: in the browser
the ⚙ Settings button overlapped the CAD terminal — done (it sits bottom left, under the 58 px the panel and the terminal keep free).
Original work in the genre: no names, logos, models or assets of existing games or real departments; the town is
fictional (default FAIRHAVEN).

## Stack & layout
- Plain JS, no build step for the game, no npm at runtime. `'use strict'` classic scripts sharing **global** scope
  (no modules). three.js **r187** is bundled as `js/three.min.js` (a global `THREE`, IIFE) — never edit it by hand: see "three.js".
- `index.html` loads scripts in dependency order (later files use globals of earlier ones):
  `core → models → vehicles → city → terrain → effects → roads → units → traffic → peds → radio → incidents → dispatch → scenes → helis → persist → main → properties → settings`,
  then an inline script registers the WE audio listener (or starts the browser demo beat).
  `main.js` calls `init()` at its end, so anything `init()` needs must be defined before `main.js`.

| File | Contents |
|---|---|
| `js/core.js` | utils (`V3`, `TAU`, `rand`, `clamp`, `lerp`, `smoothstep`, `pick`…), `CFG` defaults, `WIND` (smoke drift), `groundH` (flat ground), `SEASONS` + `seasonNow()`, sun position, sky palette, canvas textures `TEX` |
| `js/models.js` | mesh helpers (`M`, `box`, `cyl`, `taper`, `prism`, `strut`, `deckLine`…), `mergeStatic`, `disposeTree`, nav lights (`navLights`, `NAV_MATS`), searchlights, seasonal shared materials `ROOF_MAT` / `HOUSE_ROOFS` (`seasonMats`) |
| `js/vehicles.js` | vehicle models, facing +x, wheels on y = 0: civilian cars (`carModel(kind, colour)`, `randomCar`); apparatus `UNIT_MODELS[type](livery)` (engine, ladder with `aerial` yaw / pitch / fly, rescue, medic, chief, patrol) → `{ group, bars, len, wid, dyn }`; `LIVERY` (town / county / ambulance / sheriff, `livery(l)` fills in the town's); headlights, grille and front warning lights; light bar segments swap `LB_MATS` [off, on] |
| `js/city.js` | `CITY_LAYOUT` (the one source of positions), `buildCity()`, `CITY` (houses with addresses, bays with roll-up doors, police lot stalls, signals, signs, `vegAt`, `signal(axis)`, `update`, `setTown`), `pavedAt` — see "Town" |
| `js/terrain.js` | `TERRAIN`: the ground (tiled canvas texture + vertex-colour patches), the vegetation per season (InstancedMesh per kind, placed where `CITY.vegAt` allows), weather particles (snowfall, falling leaves), `WEATHER` (rain, fog, wet roads) — see "Weather" |
| `js/roads.js` | `ROADS`: the street graph (crossings + far ends), `route(from, to)` (Dijkstra over node × heading: no U-turns on screen), `lane` (right-hand offsets), `way(from, to, pre, post, o)`; `Way` (rounded, sampled polyline with headings and a curvature / braking speed limit) — see "Units & traffic" |
| `js/units.js` | `UNIT_TYPES`, `ROSTER`, `HOSP` (the ER places), `Unit` (homes, run state machine, zones, traffic rules, light bars; `radio` / `short` names, `callRef`; `transport` / `leaveHospital`; `redeploy` (curb to curb on a call); the ladder's aerial: `aimAerial`, `aerialTip`, `aerialK` / `aerialWant`), `UNITS`, `ZONES`, `houseDest` / `farDest`; `Visitor`, `VISITORS`, `VISITS`, `MOVERS`, `offEnd` / `throughWay` — see "Units & traffic" |
| `js/traffic.js` | `CIVS` (a pool of `CIV_MAX` civilian cars), `Civ` (spawn off screen → across town → off screen; following, crossings and their boxes `CIV_BOXES`, giving way to units `unitCap`, pulling over for code 3, easing round obstacles, backing off), `TRAFFIC` (spawning by `trafficWanted`: `CFG.traffic` by the hour), `wayBoxes`, `boxConflict`, `alongStreet` — see "Civilian traffic" |
| `js/peds.js` | `PEDS`: pedestrians (see "Pedestrians"): one InstancedMesh of seven-box figures (the first `PED_RES` 3 slots: `PEDS.roles`, zero matrices unless a scene places them — `role` / `unrole` / `step`, `kneel` in `pose`; `pedBox` / `pedPose` (shared with `CREW`) write each matrix's w: zeroed while inside), a graph of sidewalk corners and crosswalks, crossing on the green / when clear, stopping short of vehicles' paths; trips door to door (`PED_DOORS` from `CITY.doors`, goals by the hour `PED_GOALS` / `PED_FROM`, `distTo`: Dijkstra per door; 'in' = hidden inside, the park strolled round: 'linger'); joggers wander; room (`sep`, every 0.2 s: buckets per edge pair `pid`, passing / meeting / a runner behind, rows at a corner `PED_SLOTS`); scenes (`sceneOpen` from `SCENES.open`, `close`: `e.closed` shut sidewalks / a crash's crosswalks, penalised in `distTo` (`gen`), `gather`: onlookers 'watch' 14–30 m off (`hidden`: not behind a building from the camera), `release` from `SCENES.update` / `reset`); clothes (`umb`: umbrellas in the rain, the figures' own material — no new program — hidden while none is open, `uOn` raises the arm; `dress(season)` from `updateEnvironment`: winter colours `wcols` and `p.win` in pose); vehicles give way (`road`: the figures out of doors with `vx` / `vz`; `capFor(o, w)` from `Civ.update` and `Unit.drive` — not code 3: stops 1.2 m short of a figure within wid/2 + 0.9 (+0.7 long ones) of its way now or within 1.5 s; `pedHold` = standing for `zone` / `canCross`; 10 s held → `pedIgnore` 4 s, creeping (still not into one at its bumper or where its nose turns to in the next metres; a figure on a crosswalk in its path runs back if on over runs into it); a long one turning waits for those by its tail (it swings wide); driveways `e.drv` crossed like crosswalks; `canCross` scans a way from the vehicle's tail and a long one's 1.8 m wider; `esc`: out from beside a standing one); `CFG.peds` (property `peds`, `?peds=`; `drop(k)` swaps a figure into the last slot as it goes in / off the screen), `PEDS.overlaps()`, `PEDS.trips` |
| `js/radio.js` | line pools (`DISPATCH_LINES`, `ACK_LINES`, `ON_SCENE`, `UPDATE_LINES`, `CLEAR_LINES`…), `radioLine(pool, vars)`, load tiers, `cadNow`, `RADIO` (the queue the terminal prints) — see "CAD" |
| `js/incidents.js` | `INCIDENT_TYPES`, sites (houses, `BUSINESSES`, street spots, crossings, far ends), `pickSite`, `siteSlots`, `siteDest` |
| `js/dispatch.js` | `DISPATCH` (calls, assignment, the call's course, `onState`), `TERM` (the CAD terminal DOM) |
| `js/helis.js` | `HELI_TYPES`, `HELI_LZ` / `lzFor`, `heliModel` / `HELI_MODELS`, `Heli` (flight, CAD states like a unit's, searchlight / landing light, rotor wash), `HELIS`, `buildHelis` — see "Helicopters" |
| `js/persist.js` | `PERSIST`: the CAD between sessions (call counter, today's calls by service, the last log lines, the load) — see "Panel & persistence" |
| `js/scenes.js` | `SCENES`, `FireScene`, `CarFireScene`, `CrashScene`, `PursuitScene`, `FootScene`, `PROPS` (pooled wrecks / burnt cars / cones), `CREW` (figures on scene: the walkers' figure, `CREW_LOOK`), `waterArc` — see "Scenes" |
| `js/effects.js` | `Tracers` (InstancedMesh, will carry the hose streams), `SpriteFX` (flash / smoke pools), `Scorch`, `FlashLights` |
| `js/main.js` | WE property listener, scene init, camera, `VIEW` (screen helpers), light / season (`updateEnvironment`, `updateLights`), audio analysis + `onBeat`, `TEMPO`, `AUD.pulse` and the beat on the lights (`musicLights`, `beatUI`), `LOAD`, the panel (`buildUI` / `updateUI`, `TILE_STATES`), main loop — see "Music on the lights" |
| `js/properties.js` | **generated** from `project.json` — do not edit by hand |
| `js/settings.js` | browser-only settings drawer, demo beat, audio-file player (returns early inside WE) |
| `tools/gen_properties.py` | regenerates `js/properties.js` |
| `tools/preview.spec.js` | renders image candidates (`powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g gif]` → `test-results/gif-<seed>.gif` animated 256², scene only (a dusk house fire, the aerial up), + `-sheet.png` stills: the Workshop preview `preview.gif` from `project.json` — WE takes ≤ 256 px, < 1 MB (aim < 500 KB), encoded with the `gifenc` devDependency; `test-results/<scene>-<seed>.jpg` 1280x720 for each of `SCENES` (the walkers: `peds` / `pedtown` / `pednight`, `footchase`) (`-g "night,"` for one), `screenshots/<scene>.jpg` in README.md; copy the best over them). A scene whose moment never comes fails |
| `tests/`, `playwright.config.js`, `package.json` | automated tests (Playwright Test) — see "Running & testing" (the walkers: `peds.spec.js`, `footchase.spec.js`); `tools/test.ps1` runs them in Docker, `.github/workflows/tests.yml` in CI |

## three.js (`js/three.min.js`, `tools/build_three.*`; r187, `WebGPURenderer` with the r149 look)
- r187 (`three` 0.187.0 in `package.json` devDependencies), bundled with esbuild 0.28.2 into an IIFE that sets the
  global `THREE` (`tools/three-entry.js`: `three/webgpu` — `WebGPURenderer` and the node materials — TSL as `THREE.TSL`,
  `THREE.ClusteredLighting` from `tools/three-clustered.js` (the add-on, fixed for orthographic cameras) and
  `THREE.bloom`). Rebuild: `bash tools/build_three.sh` (needs Node; or `powershell -File tools/build_three.ps1`, in
  Docker). The banner carries the version; `repo.spec.js` checks it matches `package.json`. Bump the cache-buster on
  `three.min.js` like every other script. Updating three: read the migration guide, re-check `three-clustered.js`.
- **Renderer**: `THREE.WebGPURenderer` — WebGPU where the browser has it (Wallpaper Engine's CEF does), its WebGL 2
  backend otherwise; `?gl=webgl2` forces the fallback. `renderer.init()` is async: `init()` builds the scene
  synchronously (`ready`), the frame loop (`renderer.setAnimationLoop(frame)`) starts after `init()` + `warmShaders()`
  (`shadersReady`); `GPU.webgpu` tells which backend it got. The loop must stay three's animation loop: it advances the
  node frame (shadow maps update once per frame) and resets `renderer.info`.
- **Materials**: built-in ones (`MeshPhong`, `MeshBasic`, `LineBasic`, …) are converted to node materials by three; custom
  shading is TSL node materials, never `ShaderMaterial` / `onBeforeCompile` / `ShaderChunk` patches (the node renderer
  ignores them): `SpriteFX` (one instanced `Sprite` with a `SpriteNodeMaterial` per pool), the nav lights / light-bar
  glows and the snowflakes / leaves (`pointSprites`, `models.js`: WebGPU draws points 1 px wide only, so sized points
  are instanced sprites with a `PointsNodeMaterial`; the positions in `sprite.userData.pos`), the searchlight beam
  (`coneMaterial`, `MeshBasicNodeMaterial`, opacity uniform in `material.userData.uOpacity`).
- **The r149 look** (`core.js` top + `init()`): `THREE.ColorManagement.enabled = false` (hex colours as they are — set
  before any `THREE.Color` exists), `outputColorSpace = LinearSRGBColorSpace`, `toneMapping` none, and **every light
  intensity is × `LIGHT_K`** (π) where it is set. Point / spot lights fall off physically (`1 / d^decay` × a window to
  `distance`); r149's `(1 − d / D)^decay` is matched by `SPOT_FIT` (the searchlight, decay 0) and `FLASH_FIT` (the
  flash lights, decay 1). Shadows: `PCFShadowMap`. Buffer updates: `clearUpdateRanges()` / `addUpdateRange()`.
- **Shaders compile per set of lights (by object)**, and a render object keeps one pipeline only: when the set of
  visible lights changes, every lit material recompiles (a hitch of seconds). **The light set never changes**: the sun,
  the sky, the 4 `FlashLights` and Air 1's searchlight `SpotLight` — in the scene, not under the helicopter
  (`makeSearchlight`), moved onto its holder in `updateLights`, zero intensity by day and while hidden. Never add /
  remove / show / hide a light at runtime — except the clustered ones on WebGPU (below).
- **Clustered lights (WebGPU only)**: `clusteredLights()` (`main.js`, after `renderer.init()`) sets `renderer.lighting =
  new THREE.ClusteredLighting(LIGHTS_MAX 128, …)` (grid sized for the whole screen up front). Point / spot lights without
  shadows are culled per tile and depth slice on the GPU and stay out of the shader cache key, so they may come and go.
  **`GLOW`** (`effects.js`): emitters ask every step — `GLOW.add(p, colour, I, d)` (I as in `FlashLights`: × `LIGHT_K` ·
  `FLASH_FIT` · d, decay 1, × `GLOW.boost` = the night boost); `GLOW.update()` (end of `step`) lights the strongest on the
  screen with a pool of up to 96 `PointLight`s (made on demand) and hides the rest. Emitters: the flashing light bars and
  the routine vehicles' amber lights, the street lamps at night (`glowLights`, `main.js`), the fires (`FireScene` /
  `CarFireScene`, `flicker`), the beat flashes (`FX.lights.toGlow(32)`: no lights of their own). Air 1's searchlight is
  hidden while dark; the wet road's film turns glossy (`WEATHER.glossy`: Phong, `specular` with `ENV.wet`). On WebGL 2
  `GLOW.cap` = 0: `add` does nothing, the fixed set stays. Off: `?glow=0` / `perfFlags({ glow: false })`. `GLOW` lights
  create objects (`generateUUID`): WebGPU runs are not seed-for-seed the same as WebGL 2 ones. Tested: `GLOW` selection
  (`units.spec`), requests consumed / pool within its cap / ≤ `LIGHTS_MAX` (`checkInvariants`), lights lighting the street
  and coming and going without a compile (`webgpu.spec`).
- **Render pipeline** (`PIPE`, `main.js`): with an effect on (`CFG.volumetric`, `CFG.bloom`) a `THREE.RenderPipeline` — the scene pass
  (`pass(scene, camera)`, MSAA like the canvas) plus the effects; off, plain `renderer.render`. `renderFrame()` renders
  every frame (`frame`, the harness's `__t.render`). `warmShaders` warms each pass for its own target. `updatePipeline()`
  (from `applySettings`) builds one `RenderPipeline` per combination the settings allow (`PIPE.rps`, `pipeFor(v, b)`, all
  on the same scene pass), each rendered once on the first frame (`PIPE.warm`, under the splash: switching compiles
  nothing); `renderFrame` uses only what shows (`PIPE.use`): the beam pass while a beam is lit (`s.vol.visible`), bloom
  while `ENV.night` > 0.02. Always on, the two cost ~2 ms of an iGPU's frame and a third of the frames missed the vsync
  (UHD 770: p95 21.7 ms → 11.4 without them). Tested (`boot.spec`).
- **Volumetric beam** (property `volumetriclight`, order 8, `CFG.volumetric`, default on): each searchlight (Air 1's
  search beam, both helicopters' landing lights) has a closed proxy cone on layer 1 (`s.vol`, `beamMaterial`, `models.js`),
  drawn by a half-resolution pass of layer 1 that reads the scene pass's depth: 16 steps along the orthographic view ray
  (`BEAM.viewDir`, one for all rays) from the cone's front face to where the ray leaves it or meets the scene; denser in
  fog and rain (`BEAM.density` = 1 + 1.4 fog + 0.6 rain, `updateLights`). Added onto the scene pass (minus the clear
  colour). Off: the old open cone (`coneMaterial`). three's `VolumetricLightingModel` assumes a perspective camera.
  Tested (`helis.spec`): the beam lights the air over the ground, more in fog, cut by the depth, off = the old cone.
- **Bloom** (property `bloom`, order 9, `CFG.bloom`, default on): `THREE.bloom` on the pipeline's composite (strength
  0.8, radius 0.4, a soft knee), threshold `bloomThreshold()` 1.0 by day (nothing glows: no hazy town) … 0.6 at night
  (lamps, windows, light bars, fires); then `rolloff()` — Khronos PBR Neutral without its toe: identity under 0.76 (the
  r149 look), a soft shoulder to white above; three's own tone mapping stays off. Tested (`boot.spec`).
- **Shadows follow the weather** (`updateEnvironment`): `sunLight.shadow.intensity` fainter in rain / fog (to 0.3) and
  towards dusk (× 0.55), at least 0.15. Tested (`boot.spec`).
- **No shader compiles after the start**: `warmShaders()` (`main.js`) compiles every pipeline the scene can need
  (`renderer.compileAsync`, hidden objects shown for its synchronous part) before the loop starts (`shadersAll`); only
  the shadow map's pipelines compile on the first frame, under the splash. Something with a new material at runtime
  compiles mid-frame: create materials at build time.
- **`renderer.info`**: `render.drawCalls` (main **and** shadow pass), `render.triangles`, `memory.programs`,
  `memory.geometries` / `textures`; reset per frame by three's animation loop.

## Rules / conventions
- **After changing any JS/CSS file, bump the cache-buster** `?v=N` on all `<script>`/`<link>` tags in
  `index.html` (WE's CEF caches aggressively). Current: `v=43`.
- **New WE property**: add it to `project.json`, read it in `applyUserProperties` (`main.js`) into `CFG`,
  then run `python tools/gen_properties.py`. Property `order` decides the browser-drawer group
  (0–9 camera/time, 10–19 audio/calls, 20–29 terrain & season, 30–39 panel & terminal, 40–49 units, 50–59 town).
- Match the existing style: dense one-liners, short comments, `const` scratch vectors at module level.
- Sim time is `T` (advances only in `step(dt)`); real time is `RT()` (audio, beat gaps).
- **No scrolling UI**: WE passes clicks and mouse movement to the wallpaper but not the wheel (page long lists).
- **How busy the town is** (`LOAD.level` 0..1): `CFG.loadMode` (property `loadmode`, order 13, `?load=`) — `'auto'` (default):
  `LOAD.pickMood` every 4–10 min (× 0.6 for a surge) picks `want` (quiet 42 % / busy 34 % / heavy 17 % / surge 7 %), a heavy
  spell from a quiet one brings a call within 10–25 s, the music only on the lights; `'music'`: below. The harness sets
  `'music'` in `H.setup` (the suite was written against silence = a quiet town); `music.spec` tests `'auto'`.
- **The music is load, not combat** (`loadMode` 'music'): `LOAD.level` (0..1) climbs while sound plays (higher when dense, `AUD.heavy`) over
  ~2 minutes and drains over ~3 in silence; what it drives must show: calls every `600 / calls` s × (1 … 0.14), up to
  3 … 6 open (`maxOpen`), the heavier types (tiers), the visitors, a third more traffic; labels ROUTINE / BUSY / HEAVY / SURGE. `AUD.beat` = `T` of the last beat
  the lights took (see "Music on the lights"). The wait for the next call is rescaled whenever the load moves (`DISPATCH.lf`), and
  music in a quiet town (`LOAD.music` comes on, the load < 0.2; 'music' mode only) brings a call within 10–20 s.

## World & town (`js/city.js`)
- World axes: +X east, +Y up, +Z south; **1 unit = 1 m** (Forward Air Base: 10 m — its vegetation is scaled by
  `VEG_SCALE`). The camera looks from the south-west (azimuth 135°): north is the top-left of the screen, east the
  top-right. ~125 m of screen height at 100 % zoom (`VIEW_H`). Traffic keeps right.
- **Streets**: E-W streets `CITY_LAYOUT.streets` (z −150 Birch, −50 Oak, 50 Main, 150 Elm), N-S avenues `avenues`
  (x −150 Pine, −50 1st, 50 2nd, 150 Cedar), running on to `ext` (±520, off screen); the town (sidewalks, lights,
  houses) inside `inner` (157.5). Carriageway `ROAD_W` 9 (lanes at ±`LANE_OFF` 2.25 from the centre line), sidewalk
  `WALK_W` 3; a block's edge is `EDGE` (7.5) from the street's centre line. Signals at the four inner crossings
  (`signals`), all-way stops elsewhere. `CITY.signal(axis)` — `'ns'` (on an avenue) / `'ew'`: `'g'`/`'y'`/`'r'`,
  50 s cycle (`SIG_CYCLE`) with 2 s all-red; the heads swap lamp materials (`SIG_MATS`) only on a change.
- **Blocks**: centre — the complex (the fire station: six drive-through bays on the ground floor, doors front (Main St)
  and back (the yard), the quarters upstairs, a hose tower on the west lawn; the one-way lane `fire.laneX` from Main St
  up to the yard; the police station east with its lot behind (gate onto 2nd Ave at `lot.gate`); the helipad north); east — the hospital (roof pad
  `hospital.pad`, ER wing, ambulance bay `hospital.bay` off Main St); west — gas station (Main / 1st) and strip mall;
  north — the school and its field, apartments (north-east); south — the park; NW / SW / SE — houses (two rows of four
  per block, each facing its street: `CITY.houses` with `addr` "214 OAK ST", `face` ±1, `x`, `z`, `garageX`).
- **Bays** (`CITY.bays`): `x`, `zFront`, `zBack`, `door` (front) and `rear` (`g` = the door group, `k` 0 shut … 1 up,
  `want`), `unit`. A door group hangs from the top of the opening and scales up into the header (`scale.y = 1 − 0.96 k`).
- **Signs** (`makeSign`): canvas textures; `town` ones are redrawn by `CITY.setTown` (property `townname`); unlit
  (MeshBasic), dimmed by hand at night (`updateEnvironment`).
- **Vegetation**: `CITY.vegAt(x, z)` 0 (streets, `CITY.keep` rectangles: buildings, lots, driveways) … `zones`
  (yards 0.3, park 0.45…) … 1 outside the town. Register anything new on the ground with `keepOut` / `paved`, and a
  driveway onto a street with `drive` (no street light there; street lights are built last, `buildStreetLights`).
- **Doors** (`CITY.doors`, `pedDoor(kind, pts, w)`): `pts` by hand from 0.6 m inside the wall to the sidewalk's building side (0.5 m in from the block's edge), round the lots' cars and off the units' drives (footpaths: `footpath`); kinds home / shop / school / hosp / office / park. `CITY.solids`: building footprints (the tests keep the figures out of them). A house's door: `lot.door`.
- Plane layering (y): ground −0.02, road 0.01, sidewalk 0.02, lots / aprons 0.025–0.027, markings 0.04.

## Units & traffic (`js/units.js`, `js/roads.js`)
- **Roads**: a place on a street is `{ ax: 'ew' | 'ns', at, a }`; `ROADS.way(from, to, pre, post, o)` = exact points
  `pre`, the route on the right lane, exact points `post` (`join`: the exact points meet the street square on, like a
  driveway, and the lane corner turns from / into them). Headings are letters E W N S (+x −x −z +z). `Way.at(s, out)`:
  position, travel heading `h`, speed limit `v`; `rev` ways are driven backwards (the vehicle faces against `h`).
- **Homes & runs**: fire / EMS / the chief in the bays (out the front onto Main St; home up the lane, along the yard
  (`fire.yardZ`), in through the rear door — everything forward, nobody maneuvers on the street); patrol cars in the lot's
  front row (`stalls` row −36; out backwards (`pullout`), home forwards through the gate). On scene a unit pulls over
  at the curb half on the sidewalk (`houseDest`: `ROAD_W/2 + 0.5` from the centre line), off the lane: nobody has to
  get round it. `farDest`: out of town to a street's far end (`away`, hidden; back one at a time when the end is clear).
- **States**: quarters → turnout → [pullout] → responding (code 3, lights) → on_scene / away → returning (code 1)
  → [parking] → quarters. `UNIT_STATES` = state labels, `TILE_STATES` (`main.js`) = the board's tiles; a new state needs an
  entry in both (the harness checks; a helicopter's: `HELI_STATES` and `TILE_STATES`).
- **Zones** (`ZONES`: apron, yard, lot) — one unit at a time: a crew ready to roll books the apron / the lot (`take(z,
  true)`; it may take it over from one on its way home still > 20 m short of its waiting point — past it, it would stop where it stands, maybe in a crossing), freed once `clear`; a unit coming home books
  the yard / the lot ~40 m before its waiting point (`waitS`: in the lane at z 14 / 28 m short of the gate; never in a
  crossing's box — at its line instead) and waits
  there while it is busy, the nearest to its waiting point first (`homeRem`: a lane's order; it takes the zone over from a
  holder that fell behind it); freed in quarters. Every zone holder must reach a
  state that frees it (quarters, `arrive`).
- **Traffic rules** (per step, in `drive`): `gapCap` (follow the unit ahead in the lane: stop within the gap allowing
  for its own braking), `crossCap` (code 1 stops at the line on red / rolls through stops; code 3 slows to 7 m/s through
  a red, 10 through a stop), `yieldCap` (paths that cross within ~3 s: the later one stops short; a tie goes to code 3, then the lower
  roster number), pulling away from a curb waits for `trafficBy`. Each unit records whom it waits for (`wait`, `waitKind`
  'move' / 'zone'); `leads(o)`: units waiting on each other round a circle — the first 'move' waiter (code 3 first, then
  the roster) drives on. The harness flags two units closer than half their widths, a unit through a shut door, and
  states held past `STATE_LIMITS`.
- **Turnout** (`UNIT_TYPES.turnout`, s): engine / ladder / rescue 10–18, medic 8–14, the chief 6–11, patrol 3–6 (the bay door
  takes ~4 s; the run starts once it is up).
- **Code 3 runs** (`runOpts(true)`: responding, a code-3 transport, the visitors): vmax × 1.2 (was 1.12), `alat` × 1.4, braking
  4 m/s², off the line × 1.4, 6 m/s through a red, 8 through a stop — they drive like a run, not like the drive home.
  (Pushing it further — × 1.25 with `alat` × 1.6, 7 / 10 m/s — gained ~0.3 m/s on average on these short blocks and broke the
  giving-way timings: overlaps. The blocks are 100 m: a run is mostly getting up to speed and braking for the next turn.)
- **Visitors** (`VISITORS`, `Visitor extends Unit`, `VISITS`; property `visitors`): units of the neighbouring districts
  (`VISITOR_ROSTER`, liveries `LIVERY.county / ambulance / sheriff`) passing through code 3 — `throughWay` (off the screen in
  on one street, out on another, as the civilian cars), hidden in 'quarters' between passes, never on the CAD or the board.
  At once `1 + floor(LOAD × 2.6)`, one every `lerp(200, 25, LOAD)` s × rand. **`MOVERS`** = units + visitors: everything
  physical (following, giving way, crossings, cars pulling over, the harness's overlaps) iterates `MOVERS`; the CAD, the
  zones and the board iterate `UNITS`.
- **Second alarm** (`DISPATCH.secondAlarm`, `ALARM2_UNITS`, `ALARM2_LINES`): a structure fire is marked at the call
  (`strike`: 25 … 70 % with the load); 14–28 s after the first arrival command strikes it, if `visitors` is on and a
  neighbour's engine is free. `c.aid` = the free visitors of 2 engines, a ladder, a medic (`aidFor` reserves them), sent in
  one by one (`Visitor.respond`: off the screen to the nearest free curb on either side — `freeSlot(c, u, true)`, none free: it waits — code 3); they join `c.units` with `aid` set (the card's
  chips, `onState` — `DISPATCH.update` also watches `VISITORS` — but not what the call still `need`s, nor the board), are
  released first, and leave off the screen (`Visitor.goHome`). The scene (`strike`, `big`, `bigK`) flares until a
  neighbour is working (at most 150 s), three more emitters, each stream worth half; up to three engine lines (`yards` /
  `targets` / `crews`) and two aerials (a neighbour's only within 34 m).
- **Pursuit** (`PursuitScene`, `scenes.js`; `SUSPECT`, `class Suspect`; call type `pursuit`, `late`: its scene asks for the units;
  only with `visitors` on, a free sheriff's cruiser and no pursuit running: `pursuitReady`): the car comes in off the screen and
  runs ~450–1000 m through two crossings (`ROADS.wayVia`, `plan`) to a curb of the site, on the road like a code 3 unit (cars
  pull over, `MOVERS`) but without lights, a little slower than a cruiser (`suspect.vmax` 17). Up to two sheriff's cars
  (`c.aid`, `Visitor.respond` → `wayFor`: the same route, a Way of their own, to a free curb, 22 m clear to start) catch up
  and sit behind it; Air 1 follows (`goal.follow`: `goal` is moved to the car every step, straight after it beyond its orbit).
  Under 260 m to go the town's two patrols are called in to meet it. It stops (`stopped`), `ready` 35 s after; `close` hides it.
- **Foot pursuit** (`FootScene`, `scenes.js`; call type `foot`, `self`: the patrol's own stop; `footReady`: one at a time): the patrol
  pulls up at a street curb, its officer and the subject stand on the sidewalk (`PEDS.role`: the reserved figure slots, colours of
  their own — `FOOT_COP`, `FOOT_SUS`; `u.noCrew` keeps `CREW` off the car meanwhile); 3–6 s later he runs (5 m/s, tiring to 4.3 after
  22–40 s) along `plan`: 3–6 sidewalk edges, 1–2 crosswalks, no U-turn, no shut edge, ending ≥ 25 m from both corners, ≥ 70 m from
  the start, as many corners on the screen as can be (a line 7 m off the street's centre: `FOOT_OFF`). The officer goes once he
  is 8–12 m ahead, keeps that gap at 5.0, closes at 5.4 once the other tires. 3 s in, `moveCar`: `c.site` moved to the route's
  end, `Unit.redeploy(dest)` (from the curb, code 3, the call kept; `redep`: it pulls away as on the way home), a second patrol
  (`c.need`, `assign`); Air 1 (`extra` 25 %, held back till he runs) gets `goal.follow` on him. Caught (the officer within 1.2 m,
  the end of the route, or the car standing within 12 m of him): `kneel`; ~25 s later, with a call car within 40 m (90 s: the nearest) (else the
  first one is fetched: `fetch`), both walk to its kerb side and are hidden (`unrole`), then `ready`. The roles ignore the lights;
  the drivers give way to them (`PEDS.road`). Lines: `FOOT_LINES`, `ON_SCENE.foot`, `UPDATE_LINES.foot`, `CLEAR_LINES.foot` (the
  car with the prisoner: `mine(u)`).
- **Drills** (`DRILLS`, `units.js`; state `drill`, tile 'Training'): with the load < 0.2 and calls on, every 3–6 min a
  free fire / EMS unit with a bay rolls out onto the apron in front of it (`spot`: its tail just clear of the door), works
  80–140 s — the engine's deck gun straight up (`pump`), the ladder's aerial raised (`aerial`), the rescue / medics washed
  (a hose and suds, `wash`) with a crew from `CREW` on the west (camera) side — then backs in (a `rev` way) and the door
  comes down (CAD: `OOS TRAINING` / `IN SVC`). Not free while drilling; a call that needs that type, or the load > 0.3,
  ends it early (the aerial bedded first). Only while nobody holds the apron.
- **Light bars**: `flash(on, a)` swaps the segments' materials (merged per colour and phase: `mergeBars`) and the glow points' `userData.on` only on a change; with
  music (`AUD.gate` > 0.5: a few seconds in) the beat swaps the sides (by `AUD.mode`: see "Music on the lights"), otherwise they alternate at ~2.4 Hz.

## Pedestrians (`js/peds.js`; property `peds`, URL `?peds=`)
- **How many**: `CFG.peds` (property `peds`, 0–160, default 60, order 43) by day; fewer at night, in the rain and in winter.
  The pool is built for the maximum once; `n` live in slots `PED_RES + idx` (`list[idx].i === PED_RES + idx`), `mesh.count`
  up to the last. Fewer wanted: a figure is dropped only when it is 'in' or off the screen (`drop(k)`: swapped into the
  last slot, colours rewritten) — never vanishes in view. Meanwhile one that goes in stays in till dropped, and one setting out with far fewer
  wanted (< 80 %) heads for the nearest door (`nearDoor`). 0: all of them gone once they have gone in or off the screen.
- **Where**: door to door (`PED_DOORS`, goals by the hour), the park strolled round, joggers; the sidewalk / crosswalk
  graph (crossing on the green or when clear; `sep` keeps them apart); scenes shut sidewalks and gather onlookers
  (`sceneOpen` / `close` / `gather` / `release`); umbrellas in the rain (not winter), winter colours (`dress`).
  An onlooker whose spot a vehicle pulls up over (or whose path comes over it) goes on (`unwatch`); a driveway is
  waited for 2.6 m short of it (a long one's nose swings over the sidewalk beside it); those waiting at a corner by the
  nose of a vehicle held for them step back (`byNose` → `p.nose`, `sep` puts their place 5 m up the sidewalk; come
  over a crosswalk: off along the sidewalk leading away). `capFor` also holds a vehicle pulling away from a curb
  (`w.s` < its length, < 2.5 m/s) for anyone by its body + 1.8 m (parked at an angle, its tail swings over the
  sidewalk) and a long one in a turn for anyone by its nose (it runs outside the Way's curve).
- **Vehicles** give way through `PEDS.capFor` (civilians and code 1, not code 3; held 10 s → `pedIgnore` creep), the
  figures step out of the way of code 3 (`esc`). Scenes borrow the reserved slots (`PEDS.roles`: the foot pursuit);
  crews on scene are `CREW`, the same seven-box figure.
- **Tested** (`peds.spec.js`, `footchase.spec.js`): doors and goals, never inside a building (`CITY.solids`), room
  between walkers, shut sections empty, onlookers, umbrellas only in the rain and not in winter, winter colours, none at
  `peds` 0, no geometry leaks, `PEDS.update` ≤ 0.3 ms at 60 (≈ 0.1). **Harness invariant** (`checkInvariants`): no figure
  inside the body of a civilian car or a code-1 unit moving > 0.5 m/s; code 3 (and the pursuit's suspect) only counted
  (`H.hit3`).

## CAD (`js/dispatch.js`, `js/incidents.js`, `js/radio.js`)
- **Calls**: every `600 / CFG.calls` s × (1 … 0.14 with `LOAD`) × rand, at most `maxOpen()` open (3 quiet … `MAX_CALLS` 6); the type by the load
  tier's weights (`INCIDENT_TYPES.w` = [routine, busy, surge]) among types whose first unit type has someone free.
  `newCall(key)` → a site of one of the type's kinds (`pickSite`, ≥ 70 m from other open calls on the same street) →
  `assign`: one free unit (quarters, no `callRef`) per needed type (+ `extra` by chance); what is missing is filled in
  every 2 s as units come free (HOLDING while none). Statuses: pending → holding / dispatched → onscene → clearing → closed.
- **Course**: `DISPATCH.update` watches each unit's state (`cadState`) and calls `onState`: ENRT, ONSC (the first
  arrival sets `arrived` and gives the size-up `ON_SCENE[kind]`), returning = cleared (AVAIL, `callRef` = null). Up to two
  `UPDATE_LINES` while working; after `dwell` the units are released one by one (the chief last); closed once all cleared.
  Police units on a fire / EMS call use the `pd` pools.
- **Sites**: curbs (`site(kind, ax, at, a, side, name)`); `siteSlots` = curb places 15 m apart on the site's side, then
  across the street (±10 × 15 m: a corner site near the gas station has few), none within 16 m of a crossing (a crash's wrecks are 11 / 17 m from it) or across a wide entrance (a `drive` wider than 6 m: the ER, the apron, the lot gate, the gas station); each unit takes the first place no other unit is headed for or still stands at (`freeSlot`: a closed call's unit may not have pulled away yet); units pull over 8 m after leaving the lane. Far (mutual aid): a
  street's end, the same for all of the call's units.
- **Radio** (`RADIO.say(who, text, kind, prio)`): 'sys' CAD lines go straight to the log, the rest are queued one at a
  time (gap ~1.6 s + length), stale ones (> 45 s, prio 0) dropped. Every line through `radioLine` (tiers: routine /
  busy / surge from `LOAD`; placeholders {U} {L} {T} {A} {X} {N} {D} {S} {H} {P}). Fire / EMS plain language, police
  10-codes. Times: `cadNow` (the fixed hour runs on with T).
- **Terminal** (`TERM`, `#cad`): header (town 911 · CAD, TONES flashing on a new call, clock), up to 3 call cards (unit
  chips coloured by status: dsp / enr / osc / avl / clr), the last 9 log lines; properties `terminal`, `terminalposition`.
  The cards are rebuilt only when their HTML changes.

## Scenes (`js/scenes.js`)
- `SCENES.open(call)` when a call comes in (by `type.kind`), `scene.close()` when it closes; `scene.ready` gates the
  dispatcher's clearing (a fire: out for 20 s). Nothing is built per call: wrecks / burnt cars come from `PROPS` pools
  (`car(list)` / `put`), cones are one InstancedMesh (`cone` / `dropCones`), crews one InstancedMesh (`CREW.take` /
  `drop`; `CREW.update` puts a unit's crew beside it on the sidewalk side while it stands on scene). The crews are the walkers'
  seven-box figure (`pedBox` / `pedPose`, `peds.js`: any InstancedMesh's matrices; `PED_MAT` one material for all), 60 of them,
  matrices written only in `take` / `drop` (`put`), `mesh.count` up to the furthest one taken; clothes `CREW_LOOK` (fire: tan
  turnout, yellow helmet; EMS: navy, white sleeves; police: dark, a peaked cap — the foot pursuit's officer too), a random skin;
  `take(svc, x, z, yaw, 'nozzle')`: arms forward (the nozzle crews in `FireScene.yards`, facing the house).
- **FireScene**: emitters at the front windows and the roof (`house.rot` 0 / π: local → world by ±1); `heat` 0.35 → 1
  until water, −0.009/s per stream (the engine's line from the yard, the ladder's aerial over the roof, from 6 s after
  arrival); `out` at 0, steam for a minute. Particles by time accumulators: `FX.fire` (additive flames), `FX.smoke` (black
  smoke / white steam — colour given, not tinted), `FX.water` (`waterArc`: ballistic, `rise` −9.8).
- **Aerial** (`Unit.aimAerial(p)`): yaw first, then pitch and fly together (`aerialK` 0 … 1 at 1/7 per s). The
  dispatcher beds it (`aerialWant` 0) before releasing the ladder; it never drives with it up (tested).
- **Transports**: on medical / crash calls the dispatcher sends the first medic it clears (70 %) to the ER (`transport`,
  code 3 at 25 %): in at `HOSP.inX`, under the canopy to a free place (`HOSP.slots`), `at_hospital` 40–80 s, out at
  `HOSP.outX` and home (`leaveHospital` → `goHome(from, pre)`). Its radio goes on without the call (`onState`, `!callRef`).
- **CrashScene**: the wrecks 11 / 17 m from the crossing; the units' curb (`crossingSite`) 30 m up the approach.

## Civilian traffic (`js/traffic.js`)
- A pool of `CIV_MAX` (24) cars built once; `CFG.traffic` (property **traffic**, default 16) of them by day, a quarter at
  night, a third more under a full load (`trafficWanted`); well short of it, they spawn every ~1 s instead of ~2.5. Each comes in off the screen on a street end (`spawn`: the first point off the screen ≥ 175 m out) and
  leaves off the screen on another (`ROADS.way` on the right lane, `vmax` 10–12.5), then goes back to the pool.
- **Crossings** (`way.boxes` from `wayBoxes`: key, way distances in / out, entry / exit headings, signal): stop at the line
  on red (or yellow when it can), a full stop then in turn at all-way stops; into a box only when no car committed to it
  (`CIV_BOXES`) and no unit in it, at its line (free to go: no red) or due within 3.5 s makes a crossing move
  (`boxConflict`: same entry heading or opposite straights don't cross). Committed, it clears the box.
- **People** (A4, `PEDS.capFor` in `Civ.update` and `Unit.drive`): cars and units on code 1 stop 1.2 m short of a figure on their way (crosswalks, driveways); code 3 does not; a long one turning also waits for those by its tail. Held 10 s, a vehicle creeps on and they step out of its way.
- **Units**: cars give way to units, units to no car. `Civ.unitCap`: short of where a unit is going (its way ~3.5 s ahead;
  one held at a red light or waiting for its zone (`held`) claims only its body, one standing 10 m), if the car can still
  stop or already brakes for it; on that way or past stopping it clears it — but never into the unit's body (front /
  middle / back points); merging into one lane, the one nearer the merge goes first. A unit only never drives into a car
  on its path within its stopping distance (`Unit.yieldCap`), waits at a crossing's line while a car is in its box (or
  can no longer stop short of it: `crossCap`), and follows cars ahead in its lane (`gapCap`, not one across its way). A
  car nose to nose with a unit that waits for it backs off up to 14 m (`jamT`, `behindBy`).
- **Code 3**: a car with a code-3 unit coming within 70 m pulls over to the curb (`lat` +1.2) and stops — unless the
  curb is taken (then it just slows), its nose is in a box (it clears it first) or the unit stops right there (then it
  drives on out of its way); it moves on once the unit's tail is by. The unit passes on the centre line (`latOff`
  −`LANE_OFF`, only along a street (`alongStreet`), sideways only while rolling, not with a unit coming the other way
  (`oncoming`)), back in 25 m before its stop (crawling if a car is still alongside); into a turn slowly, and back in first if a car comes the other way.
  Coming back in, its `gapCap` measures the cars from the lane it is going to, not from where it is (a car pulled over
  just short of its stop was out of its way on the centre line and right in it back in the lane: too late to brake).
- **Pulled over**, a car stays at the curb till the unit's tail is 3 m by — 10 m while the unit is still coming back in
  off the centre line or slower than 6 m/s (it cuts in just ahead, slowing for a turn). The unit stays out on a straight
  while a car is alongside or within its stopping distance (`abreast`), whatever comes the other way in its own lane;
  two out head-on: the one later in the roster goes back in. It starts out only with no unit coming within 60 m + 3 s. A unit standing out there (`latOff` < −1.5, not waiting for that car) keeps a car it has just passed (one behind it, not alongside) at the curb (driven on ahead, it would leave no lane to come back into); standing out with a unit coming the other way (they don't fit side by side) and its own lane free beside it (`laneFree`), it tucks back in where it stands (`tuckT`).
- **In a box it is committed to**, a car clears it: inside the box only a unit's body stops it, not the unit's way (beyond the box it gives way as ever; stopping
  mid-box for a unit still coming leaves it standing in the way of that unit).
- **Oncoming**: a unit about to turn into the street toward the passer counts (its way 15 / 30 m on); other units'
  ways are taken where they really drive (out on the centre line while passing: `yieldCap`). A unit waits for a car in
  its box until half its length is in (braking for it from code 3) — not for one that waits for its body (it clears out:
  else both stand) — and for another unit only while its nose is barely in.
- **Queues and boxes**: a car standing in a queue short of a box (whoever is ahead stands too) has no claim on it
  (`queued`: one it cannot use holds up the cross traffic, maybe what the one ahead waits for); a unit `held` for its zone
  or a red does not hold a box it is not in. A car jammed with a unit and no room to back (a unit close behind, or 8 m
  backed) squeezes by the unit's nose with no margin for 6 s (`squeeze`). A car backs off from a unit it follows too
  (`gapCap`), not only one it gives way to, when that unit waits for it (one cutting in to its curb across the lane).
- **Pulling away** from a curb (`trafficBy`): nobody coming its way within ~4 s behind (`o.v × 4 + 10` m, ≥ 35), in a
  10 m wide band (it is already turned out toward the lane).
- **Look-ahead by speed**: a unit's `yieldCap` looks at least its stopping distance + 15 m ahead (≤ 80), `crossCap`
  finds the next box within its stopping distance + 12 m (≥ 45): at code 3 speeds 45 m was too short to stop.
- **Waiting claims little**: a unit stopped waiting for another mover (`wait`, kind 'move') is `held` like one at a red —
  the cars go by it (a ring of waits through a car otherwise). It drives by a car that stands waiting for it with a
  centre-to-centre check (`waits`), not the car's front / back circles; a car backs off up to 14 m.
- **A unit standing at its line for people on foot or for another unit** (`pedHold`, `held` 'move') claims no box from a car
  (`unitDue`): a left-turner lost green after green behind a right-turning unit held by the walkers.
- **A committed car re-checks** the units while it is still short of the box and can stop (`unitDue`): one come up
  meanwhile (it crawled, it pulled over) and it lets go of the box. Under 6 m/s a car brakes for a unit's way even past
  its stopping point (it stops short of the hit anyway); a held unit it already gives way to keeps a 6 m claim.
- **Tight pairs**: out on the centre line a unit is `LANE_OFF` from the other lane's centre — a wide unit and a wide
  car coming the other way don't fit side by side, so such a car (one not truly over at the curb, `lat` > 0.6) stops a
  pass even on a straight (`oncoming`); a car coming the other way in the next lane is passed with 0.3 m less margin
  (`yieldCap`; arrivals within 1.2 s of each other: one fixed order, code 3 then the roster — each one's own estimate
  would flip). A pulled-over car that comes up to a driveway stays where it is while the unit goes by.
- **Bodies count**: a unit that another gives way to still stops for its body where it stands (pulling out across
  the street), and so does one meeting a unit standing out on the centre line or standing for someone on foot (`pedHold`: half round a turn, its tail out in the lane) (waiting for a car it passes: the turn by way
  points alone had it drive through the body); its own way is checked where it will really drive (`wayAt`: out on the centre line while passing); it
  does not go out to pass with another unit standing or crossing on the centre line ahead (`centreBlocked`). A car moves
  back toward the lane only while rolling (standing it would edge into whoever is beside it). A routine vehicle backs
  out of a stop only with nobody coming up behind (`comingBy`) and skips a stop where something stands at the curb.
- **Rings and bodies**: the one that leads a ring of waits (`leads`) — like one another gives way to — ignores the
  other's way, not its body (`bodyBlocked`); one whose way another's body blocks cannot lead. Standing 6 s (`stillSince`), it takes the slow units within 20 m by their bodies alone,
  centre to centre (as they really fit — no to and fro over who is first). A car closer than its margin behind whoever is
  ahead stands (no creeping on at their pace).
- **Crossings between units are booked** (`claim`, `crossCap`): from its stopping distance + 6 m (≥ 10) a unit books the crossing for its move, the first in range has it, and whoever crosses that move waits at the line. Decided once and early: by arrival times alone each side flipped at the last moment, both too close to stop. Standing 3 s outside the box it holds no booking (moving off, it books anew, behind whoever booked meanwhile). Within `yieldCap`'s ties, one that can no longer stop short of the meeting goes first.
- **Don't block the box**: a unit waits at the line while something stands in its lane just past the crossing (it would stand in the cross traffic's way: a ring of waits).
- **Rolling out onto a street** (bay, lot, driveway): 5 m/s at the curb line, giving way to anything coming along the street (a unit within ~3.5 s) — or turning into it toward its path out into the lanes (`wayTo`, `EXIT_PTS`: along the other's way). **Turning left off a street** (a driveway, the lane up to the yard): gives way to whatever comes the other way within 5 s, until 8.5 m from the turn.
- **Left turns and the centre line**: a unit does not go out to pass a car about to turn left at its next crossing (`turnerAhead`); a car in the lane does not start a turn across a unit out on the centre line beside it (`unitDue`, `outBy`), even one that waits for that car. A car halfway round something at the curb gets by before it pulls over, and stays out beside a car pulled over there; a van whose stop is over still looks behind before it comes out (`comingBy`).
- **Beside a unit on the centre line**: a car coming the other way moves 0.6 m to the right of its lane; a car behind one about to come back in (under 35 m to go) follows it as if it were in the lane; a unit just pulling away from the curb counts as something at the curb (no pulling over into it).
- **Safety net** (`TRAFFIC.tidy`, every 2 s): a unit that has not got 3 m on its way in 25 s while it and a car wait for
  each other (`yieldTo`, `blocker`, or the box it waits at for that unit: `boxFor`) — or the car has stood 25 s giving way (a ring through other units): the car goes (`TRAFFIC.cleared`). Two units waiting for each other 20 s: one of them, turn about, takes the other for 6 s by its centre alone (`ghost`, `TRAFFIC.unstuck`: its way ignored, never its centre). Taking turns has not helped: the one with room behind it backs a few metres (`roomBehind`, `backUntil`). Anyone waiting 75 s for another mover (a knot of several): a car it waits for goes, a unit is taken by its centre. The rules untangle nearly all standoffs; this is for the rare rest.
- **Obstacles** at the curb (units on scene, wrecks, burnt cars): a car eases left round them, slowly.
- **Routine vehicles** (`ROUTINE`; `Civ` with a `kind`: their own models `busModel` / `garbageModel` / `deliveryModel`,
  warning lights as `bars`): one of each in the pool, set out by the hour (the bus 7–8:45 and 14:30–16:30, the garbage
  truck 6:30–12, the van 8:30–18:30), across town (`throughWay`) with stops on the way (`spawnRoutine`: along a street, in
  town, clear of the boxes, `spacing` apart). At a stop it stands (`atStop`, `dwell`) with its lights on — the bus and the
  truck in the lane (the traffic waits behind them), the van over at the curb (`aside`: cars ease round it, units pass; its stops 6 m clear of a driveway, 14 m of a wide one —
  a long unit swings out of the apron or the lot gate). `trafficWanted` counts only the cars; none with `CFG.traffic` 0.
- **Headlight beams** (`BEAMS`): at night a soft oval on the road ahead of every car and unit with its lights on — one
  additive InstancedMesh, faded with `ENV.lightsOn`, updated in `TRAFFIC.update`.
- The tests count cars let into a box without committing (`TRAFFIC.intruded`, must be 0) and watch `civStill` (a car
  standing > 120 s: two reds and a knot of units the safety net untangles) with the stuck detector.

## Weather (`WEATHER`, `js/terrain.js`; property `sky`, URL `?sky=`)
- `sky`: `auto` (a roll every 15–40 min: mostly clear, rain ~20 %, fog only 4–11 h, a storm now and then) / `clear` / `rain` / `fog` / `storm`. `WEATHER.rain` /
  `.fog` ease 0 … 1 over a minute or so. `updateEnvironment` dims the sun and the hemisphere, greys the fog colour, closes the
  fog in, brings the street lights on sooner; the board's day line gets `· Rain` / `· Snow` / `· Fog`.
- **Rain**: one `LineSegments` of `RAIN_N` drops round the camera target (as many drawn as it is heavy). In winter no streaks:
  the snowfall thickens, and `ENV.wet` stays 0.
- **Wet roads** (`ENV.wet`, `wetRoads`): a dark film over the asphalt (y 0.016, the avenues broken at the streets so a
  crossing is not darkened twice; drawn before the additive pools), long soft smears toward the camera (`WET_D`, the camera
  is fixed at 135°) under the street lights and under every flashing unit (red / blue with its flash, `lastFlash`), the
  light pools and the headlight beams brighter. +4 draw calls, only while wet.
- **Thunderstorm** (`sky` `storm`, plan C): `WEATHER.storm` eases 0 … 1 like the rain (a storm brings the rain to 1 too);
  `auto` rolls it ~6 % (9 % 13–21 h, 3 % otherwise), never in winter, for 8–20 min, then rain (`after`). The light follows a
  changing sky every 0.25 s (`WEATHER.settling`, `envSettle`); darker (sun × 0.55, sky × 0.72, fog × 0.62). Rain: `RAIN_BASE`
  1600 drops, a storm up to `RAIN_N` 2400, slanting in the gusts (`WEATHER.gust`). **Lightning** (`WEATHER.lightning`): every
  6–35 s 2–4 pulses within ~0.4 s → `WEATHER.flash`; `LIGHTNING` (`main.js`, every step) takes its base after
  `updateEnvironment`'s palette and scales hemi × (1 + 3.2 f) (its colour to a cold white), sun × (1 + 1.1 f), the fog / clear
  colour to white; back to the base exactly once over. No light added. The bolt: one `LineSegments` built in `build()` (three
  strands, forks), placed near the top of the screen (`VIEW.groundAt`) or over the struck house, drawn only while `flash` >
  0.12 (+1 draw call); its colour > 1 so bloom catches it at night. **Strike**: at most once a storm, ~30 % of a bolt,
  `DISPATCH.lightning()` — a house on the screen with no call, an engine free → `newCall('structure', houseSite(h))`,
  `c.lightning`, `LIGHTNING STRIKE` on the CAD and a caller line. **Winter: a blizzard** — twice the snowfall (the pool 5600),
  driven by the wind, no lightning, `· Blizzard`.
- **The dispatcher in a storm**: `mva` × (1 + 1.5 rain + 1.5 storm), `alarm` × (1 + storm); at storm > 0.3 the CAD gets
  `WX ALERT: SEVERE THUNDERSTORM (BLIZZARD) WARNING UNTIL hhmm` and `AIR 1 GROUNDED, WX` (`DISPATCH.wxAlert`). Grounded
  (`WEATHER.grounded`: storm > 0.5): no helicopter in a new call's `need` (nor assigned to an older one), MEDEVAC REQUEST
  weighs 0 (asked for anyway: no call), an entrapment asks for no helicopter (`c.noAir`: the medic always transports), the pursuit goes without Air 1;
  one already up finishes its call. People × (1 − 0.8 storm); umbrellas as in the rain. Tested (`weather.spec`); preview
  scene `storm`.
- The dispatcher weighs `kind: 'mva'` calls × (1 + 1.5 rain).

## Helicopters (`js/helis.js`)
- **Air 1** (police) lives on the complex's pad (`CITY_LAYOUT.helipad`), **Medevac 1** on the hospital's roof pad. They
  are not `UNITS` (no roads, no zones): `HELIS`, the same CAD states (`HELI_STATES`), `air: true`; the dispatcher treats
  them as units (`free`, `assign` → `dispatch(site)`, `release`; their radio: `DISPATCH.onAir`, `AIR_LINES`).
- **Flight** (`ph`): pad → spinup → lift (8 m) → fly → hover (8 m over the spot, turned to the pad's heading) → descend →
  pad / ground. `fly` steers: the heading turns no faster than a 0.45 rad bank allows, speed and height are eased; a landing
  slows to stop over the spot (the last 40 m straight at it), an orbit keeps `orbitR` round the call, an exit leaves the
  screen (`away`: hidden until released, then back from there). Rotor wash: dust (`ENV.dustTint`) when low.
- **Calls**: SUSPECT SEARCH (two patrols + Air 1; a burglary alarm sometimes gets it), Air 1 orbits the site, its
  searchlight (the one real `SpotLight`) wandering on the ground there at night. MVA WITH ENTRAPMENT: the first unit in asks
  for the helicopter (`type.air` → `need`), Medevac 1 lands at the nearest landing zone (`HELI_LZ`: the school field, the
  park lawn — kept clear of trees) and, released, flies the patient to the roof (`transporting` → `at_hospital` →
  quarters). MEDEVAC REQUEST (`kind: 'air'`, `airSite`): out of town and back to the roof.

## Music on the lights (`js/main.js`)
- **Detection** (`onAudio`, WE's 2 × 64 bins ~30×/s): per band (`BANDS` low / mid / high) energy over its 40-frame average
  or spectral flux over its 30-frame mean + σ (ring buffers `hist` / `fh`) → `onBeat(band, strength 1..3)`.
- **`TEMPO`**: low / mid onsets (merged within 0.1 s) → the period (the commonest interval between any two of the last 12,
  folded into 80–200 bpm) and a grid; locked while ≥ 60 % of the onsets sit on it. Locked, `TEMPO.update` (first in `step`)
  fires the beats on the grid `LEAD` (50 ms) ahead of the analysis and on through a break (8 beats without an onset, or
  silence: unlocked); an onset on the grid only corrects the phase (× 0.35), one off it only pulses. Unlocked, every onset
  fires at once. Every 4th grid beat is accented.
- **`beatHit`**: `AUD.beat = T` (the light bars swap), the pulse, a red / blue `FX.lights` flash (the 4 pooled point lights,
  coloured per flash) by a unit with its lights on, in turn.
- **The values the lights read** (a source of their own — the lights will be rebuilt for a newer three.js; hook them to these):
  `AUD.pulse` (low / mid: up at once by the strength, down in ~0.15 s), `AUD.shimmer` (high, ~0.1 s), `AUD.breath` (the mids,
  smoothed), `AUD.gate` (0 … 1 a few seconds into music: `LOAD.music`). All scaled by `CFG.musicFx` (property
  `musiceffects`, %; 0 keeps only the swap).
- **What shows**: `LB_MATS` lit segments' `emissiveIntensity` and the bars' glow points (`userData.day`) / the pads' edge
  lights (`userData.pad`) size (`updateLights`), the windows (× breath) and the signs (+ shimmer at night) (`musicLights`,
  every step; their base values from `updateEnvironment`: `signK`), the panel's badge and stripe (`--beat`, `beatUI`, 20×/s,
  written on a change). No new draw calls, lights or shaders.
- **The scenes on the beat** (`musicK()` = `musicFx` × `gate`, `beatP()` = the pulse × that, `newBeat(o)`: a beat `o` has not
  taken yet, `main.js`): a fire flares on each beat (`FireScene` / `CarFireScene`: more flames, bigger, a puff of smoke, a
  burst of `sparks` — small `FX.fire` particles flung up — and the `GLOW` × (1 + 0.8 pulse)); the streams come in bursts
  (`waterArc` and the drill's deck gun: the rate × (1 + 1.2 pulse), fatter drops); Air 1's searchlight over a search snaps
  to a new spot every 4th beat (`Heli.slJump` / `slOff`, mixed with its wander by `musicK`).
- **The track's energy** (`TEMPO.update`): `AUD.eFast` (~1.5 s) over `AUD.eSlow` (~20 s, reset in silence) = `AUD.drive`;
  `AUD.mode` 0 (a quiet part, < 0.7) / 1 / 2 (a chorus or a drop, > 1.25), with hysteresis. The light bars: mode 0 swap on
  every other beat, 1 on each, 2 on each with a triple strobe (dark 70–140 ms after the beat); `musicFx` 0: each beat, no strobe.
  Tested (`music.spec`).

## Panel & persistence (`index.html`, `style.css`, `js/main.js`, `js/persist.js`)
- **The panel** is a flat graphite dispatch board (not FAB's radar look): a red-blue stripe, the header (a `911` badge in
  the accent colour — property `uicolor` — the town, the clock), the day and the season, today's calls, the load (10
  cells: `#loadbar`, label `#load`; the label, its colour and the cells' colours all from `loadLv`), the sound (`#meter`), the units as status tiles (`#units`: one per unit and
  helicopter, built in `buildUI`; the service's colour on the left edge, the status as the tile's colour —
  `TILE_STATES`: avl / ret green, dsp / enr amber, osc red, trn blue), the open calls as cards (`#callcards`, at most 3).
  Sans-serif text, monospace only for numbers and callsigns. `updateUI` (4×/s) writes only what changed (`setTxt` /
  `setCls`; the cards as one string compared). The splash and the browser settings drawer share the style; the CAD
  terminal (`#cad`) stays a phosphor screen on purpose.
- **Persistence** (`PERSIST`, property `savestate`): `code3.cad.v1` in localStorage, every 10 s only when changed and on
  `pagehide` / hiding: the call counter (`DISPATCH.seq`: the numbers run on), today's calls by service (`count` from
  `DISPATCH.newCall`; a new day starts again), the last 9 log lines (back on the terminal with their times, then
  `CAD RECONNECTED`, one: the previous one is not restored), the load (rounded to 0.05). Not the units: they start in
  quarters, open calls are dropped. `restore()` runs in `init()`, before the properties come in: turning `savestate` off
  clears the key (`applyUserProperties`), or the next start would restore it. Text into `innerHTML` goes through
  `escHtml` (site names carry the town name).

## Performance & memory invariants (the wallpaper never restarts — leaks accumulate for days)
- **Never create geometry per spawn and drop it.** Pool and clone templates; anything removed for good is disposed
  (`disposeTree`; it skips materials with `userData.shared`: everything from `M()` / `sharedMat()`).
- **Static meshes are merged** via `mergeStatic(root, dynamicNodes)` (per material, all plain `M(colour)` together into
  `PLAIN_MAT`). Every node that moves, rotates, toggles `visible` or swaps its material at runtime (bay doors, signal
  lamps, signs) **must be listed as dynamic**. Don't keep references to static meshes after the builder returns.
- Repeated objects are `InstancedMesh` (vegetation, street light pools, the signals' lit lamps: one mesh moved and
  recoloured, `CITY.sigLamps`). **An InstancedMesh's bounding sphere** covers all its instances only once `computeBoundingSphere()` is called (r187); the moving pools set `frustumCulled = false`: the
  vegetation is one mesh per kind **and sector** (`VEG_CELL`) with the sector's own bounding sphere and culling back on —
  one mesh for all 820 trees drew them all (and into the shadow map) for the ~20 on screen; 240 m sectors (~45 meshes on
  screen, not ~115 at 120 m: the same triangles, half the draw calls). A dynamic group that moves
  as a whole (a bay door) is merged on its own (`mergeStatic(door, [])`). A vehicle's light bar segments are merged per
  colour and phase (`mergeBars`: they always share a material). A dark set of point sprites (`navLights`: opacity ~0)
  is hidden (`userData.sp.visible`, `updateLights`): not drawn at all — a draw call each.
- Budget (a busy night, 3 calls, full traffic, default zoom): ~270 draw calls (shadow pass included; ~590 before B6), ~510k triangles (both passes),
  `step()` ≈ 0.1 ms. Measure with `__t.render()` then `renderer.info.render.drawCalls` / `triangles` (`__t.render` resets the counters).
- `THREE.MathUtils.generateUUID` uses `Math.random`: adding or removing objects shifts the seeded sequence, so the
  town and the preview scenes change with them (tests must not depend on a seed's exact layout).
- Shared scratch vectors must not be passed into a function that also writes them. Top-level names are global across
  all files: no duplicates.
- Pools are ring buffers; spawn rates must not scale with FPS (time accumulators).
- The sun's shadow camera is fitted to the visible ground every frame (`fitShadow`): no fixed shadow bounds.
- Main loop (`frame`): FPS limit keeps cadence via `frameDue`; simulation runs in ≤50 ms sub-steps.
- The panel's DOM is written only where a value changed (`setTxt` / `setCls`).

## Running & testing
- WE: "Open from File" → `project.json` (audio listener + properties come from WE).
- Browser preview: serve the folder, e.g. `python -m http.server 8766`, open `http://localhost:8766/`.
  The ⚙ Settings drawer mirrors all WE properties (stored in `localStorage`); URL params `?hour=22`,
  `?zoom=150`, `?season=winter`, `?sky=rain`, `?demo=1`, `?ts=N` (time scale).
- **Automated tests** (`tests/`, Playwright Test in headless Chromium + SwiftShader WebGL): run them in Docker —
  `powershell -ExecutionPolicy Bypass -File tools/test.ps1 [file / -g pattern]` (no local Node; `$env:SEED = N` for
  another seed); CI runs the same image on every push / PR. Run them after a change.
  - The harness (`tests/support/harness.js`) boots the page deterministically: seeded `Math.random` (`SEED`), fixed
    date in UTC, no `requestAnimationFrame` (time only advances through `__t.sim(sec)` = `step(0.05)` per tick),
    `RT()` on simulated time, Wallpaper Engine mode (audio fed by `__t.sim(sec, { audio: true/false })`).
  - The suite runs on the WebGL 2 backend (`?gl=webgl2`; `GL=webgpu` env or `boot({ gl: 'webgpu' })` leaves it out):
    headless Chromium loses the WebGPU device as soon as a WebGPU canvas is presented, so `webgpu.spec.js` (SwiftShader's
    WebGPU adapter) renders into a `RenderTarget` only and reads it back with `__t.sampleRT` (async).
  - `tests/support/inpage.js` (`window.__t`): `sim` runs `checkInvariants()` after every step; `render` (one frame as
    three's animation loop would: `renderer.info` reset, node frame); `sample` (pixels, copied from the canvas) /
    `sampleRT`; `pipelines` (render pipelines created = compiles), `programs`, `drawCalls`, `glError`, `lit`;
    `geometries` (leak check); `props` (apply WE properties).
  - `checkInvariants` also flags a figure inside a moving civilian car / code-1 unit (see "Pedestrians").
  - `repo.spec.js` checks the cache-buster (all tags equal, matches "Current: `v=N`" here), the load order line above,
    and that `js/properties.js` is regenerated.
- **Performance on a real GPU** (`perfReport(sec)` / `perfFlags(f)`, `PERF`, `main.js`): in WE set Settings → General →
  "CEF devtools port" (e.g. 8080), open `http://localhost:8080` in Chrome, pick the wallpaper; in its console
  `perfReport(60)` logs and returns frame ms (avg / p95 / max, hitches > 2 vsyncs), CPU ms (the steps + the render call),
  draw calls, triangles, programs / geometries / textures, simRate and the scene's state (night, wet, load, calls, cars,
  people). `perfFlags({ gputime: true })` + reload: GPU ms per frame (`EXT_disjoint_timer_query_webgl2`); the flags live in
  localStorage `code3-perf` (WE passes no URL parameters; `?gputime=1` in a browser). Plan B compares against the r149 baseline (see README, "Performance").
- **Close-ups in the browser**: `CFG.zoom = 320; CAM_TGT.set(x, 0, z); updateCamera()`; hide the UI with
  `#panel, #cfgGear` → `display: none`. The Browser pane's screenshot can show a stale frame: render by hand
  (`renderer.render(scene, camera)`) and take it in a call of its own.
