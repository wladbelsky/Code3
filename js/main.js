'use strict';
/* ===== Scene, camera, light & seasons, audio (→ the call load), the panel, Wallpaper Engine properties, main loop ===== */
let scene, camera, renderer, sunLight, hemi;
const FX = {};
let T = 0, paused = false, fpsLimit = 0, lastMs = 0, ready = false;
const ENV = { wet: 0, elev: 30, lightsOn: 0, night: 0, day: 1, ppu: 10, smokeTint: new THREE.Color(0xbbbbbb), dustTint: new THREE.Color(0xa89878) };

/* ---- URL test parameters (for browser preview) ---- */
const QS = new URLSearchParams(location.search);
if (QS.has('hour')) { CFG.timeMode = 'fixed'; CFG.fixedHour = parseFloat(QS.get('hour')); }
if (QS.has('zoom')) CFG.zoom = parseFloat(QS.get('zoom'));
if (QS.has('peds')) CFG.peds = parseFloat(QS.get('peds'));
if (QS.has('season')) CFG.season = QS.get('season');
if (QS.has('sky')) CFG.sky = QS.get('sky');
if (QS.has('load')) CFG.loadMode = QS.get('load');

/* ---- Wallpaper Engine properties ---- */
function rgbFromWE(str) { return str.split(' ').map(c => Math.round(clamp(parseFloat(c), 0, 1) * 255)).join(','); }
window.wallpaperPropertyListener = {
  applyUserProperties(p) {
    const has = k => p[k] !== undefined && p[k] !== null;
    if (has('zoom')) CFG.zoom = p.zoom.value;
    if (has('camerarotate')) CFG.camRotate = p.camerarotate.value;
    if (has('rotationspeed')) CFG.camSpeed = p.rotationspeed.value;
    if (has('rotationdirection')) CFG.camDir = parseInt(p.rotationdirection.value, 10) || 1;
    if (has('timemode')) CFG.timeMode = p.timemode.value;
    if (has('fixedhour')) CFG.fixedHour = p.fixedhour.value;
    if (has('audiosensitivity')) CFG.sens = p.audiosensitivity.value;
    if (has('musiceffects')) CFG.musicFx = p.musiceffects.value;
    if (has('callfrequency')) CFG.calls = p.callfrequency.value;
    if (has('loadmode') && !QS.has('load')) CFG.loadMode = p.loadmode.value;
    if (has('traffic')) CFG.traffic = p.traffic.value;
    if (has('visitors')) CFG.visitors = p.visitors.value;
    if (has('peds') && !QS.has('peds')) CFG.peds = p.peds.value;   // (PEDS.wanted reads it: they come and go off the screen)
    if (has('shadows')) CFG.shadows = p.shadows.value;
    if (has('volumetriclight')) CFG.volumetric = p.volumetriclight.value;
    if (has('bloom')) CFG.bloom = p.bloom.value;
    if (has('season') && !QS.has('season')) CFG.season = p.season.value;
    if (has('weather')) CFG.weather = p.weather.value;
    if (has('sky') && !QS.has('sky')) CFG.sky = p.sky.value;
    if (has('showpanel')) CFG.showPanel = p.showpanel.value;
    if (has('panelposition')) CFG.panelPos = p.panelposition.value;
    if (has('panelscale')) CFG.panelScale = p.panelscale.value;
    if (has('terminal')) CFG.terminal = p.terminal.value;
    if (has('terminalposition')) CFG.termPos = p.terminalposition.value;
    if (has('uicolor')) CFG.uiColor = rgbFromWE(p.uicolor.value);
    if (has('savestate')) { CFG.saveState = p.savestate.value; if (!CFG.saveState) PERSIST.clear(); }   // (off: forget it, or the next start would restore it: init() runs before the properties come)
    if (has('townname')) CFG.townName = String(p.townname.value || '').trim().toUpperCase().slice(0, 18) || 'FAIRHAVEN';
    applySettings();
  },
  applyGeneralProperties(p) { if (p.fps !== undefined) fpsLimit = p.fps; },
  setPaused(v) { paused = v; }
};

let townShown = null;
function applySettings() {
  const panel = document.getElementById('panel');
  if (panel) {
    panel.style.display = CFG.showPanel ? '' : 'none';
    panel.className = 'pos-' + CFG.panelPos + (panel.classList.contains('collapsed') ? ' collapsed' : '');
    panel.style.setProperty('--ui', CFG.uiColor);
    panel.style.setProperty('--scale', CFG.panelScale / 100);
  }
  const title = document.querySelector('#panel .title'); if (title) title.textContent = CFG.townName;
  if (!ready) return;
  if (townShown !== CFG.townName) { townShown = CFG.townName; CITY.setTown(CFG.townName); }
  TERM.apply();
  sunLight.castShadow = CFG.shadows;
  updatePipeline();
  updateCamera(); updateEnvironment();
}

/* ---- init ---- */
function init() {
  const canvas = document.getElementById('c');
  // WebGPU where the browser has it, WebGL 2 otherwise (or with ?gl=webgl2): the same node materials either way
  // (no powerPreference: Chrome ignores it on Windows — Wallpaper Engine's platform — and warns on every start)
  renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: QS.get('gl') === 'webgl2', trackTimestamp: PERF.timing });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // the r149 look (see core.js)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;            // (soft since r182; r149's PCFSoft is gone)
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x9fc0da, 300, 900);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1200);
  initPipeline();   // (before the builders: the beam materials read the scene pass's depth)

  hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 0.6 * LIGHT_K); scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xffffff, LIGHT_K);
  sunLight.castShadow = CFG.shadows;
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: -200, far: 700 });   // bounds: fitShadow()
  sunLight.shadow.bias = -0.0006; sunLight.shadow.normalBias = 0.05;
  scene.add(sunLight); scene.add(sunLight.target);

  scene.add(buildCity());
  ROADS.build();
  townShown = CFG.townName;
  TERRAIN.build(seasonNow());

  FX.tracers = new Tracers(scene, 600);
  FX.flash = new SpriteFX(scene, TEX.flash, THREE.AdditiveBlending, 120);
  FX.smoke = new SpriteFX(scene, TEX.smoke, THREE.NormalBlending, 360, true);
  FX.scorch = new Scorch(scene, 40);
  FX.fire = new SpriteFX(scene, TEX.flash, THREE.AdditiveBlending, 260);
  FX.water = new SpriteFX(scene, TEX.soft, THREE.NormalBlending, 420, true);
  PROPS.build(); CREW.build();
  FX.lights = new FlashLights(scene, 4);

  ready = true;
  window.addEventListener('resize', resize);
  buildUnits(); buildHelis(); buildTraffic(); PEDS.build(); WEATHER.build();
  TERM.build();
  buildUI(); PERSIST.restore(); applySettings(); resize(); updateEnvironment(); updateLights();
  // three's own animation loop: it also advances the node frame (shadow maps and other per-frame nodes update once per frame)
  const start = () => { shadersReady = true; renderer.setAnimationLoop(frame); };
  renderer.init().then(() => { GPU.webgpu = !!renderer.backend.isWebGPUBackend; if (GPU.webgpu && QS.get('glow') !== '0' && PERF.flags.glow !== false) clusteredLights(); return warmShaders(); }).then(start, e => {
    console.error('renderer could not start', e); const s = document.querySelector('#splash .s'); if (s) s.textContent = 'NO WEBGPU / WEBGL 2 — CANNOT RENDER';
  });
}
const GPU = { webgpu: false };   // the backend WebGPURenderer ended up with (set once renderer.init() is done)
/* WebGPU: clustered lighting (Forward+, tools/three-clustered.js). Point / spot lights without shadows are culled per
   screen tile and depth slice on the GPU and are not part of the shader cache key, so they may come and go: the light
   bars, the fires, the beat flashes and the street lamps (GLOW, effects.js), Air 1's searchlight dark and hidden by day.
   LIGHTS_MAX is the ceiling of the cluster data: GLOW 96 + the searchlight. The wet road's film turns glossy (Phong):
   the lights shine on it. The WebGL 2 fallback keeps the fixed light set (4 flash lights, the searchlight). Off: ?glow=0 or perfFlags({ glow: false }). */
const LIGHTS_MAX = 128;
function clusteredLights() {
  renderer.lighting = new THREE.ClusteredLighting(LIGHTS_MAX, 32, 16, 32);   // 32 px tiles, 16 depth slices, ≤ 32 lights each
  // the grid sized for the whole screen up front: a bigger canvas later would reallocate it, and that recompiles every lit material
  const r = renderer.getPixelRatio();
  renderer.lighting.getNode(scene).setSize(Math.max(innerWidth, screen.width) * r, Math.max(innerHeight, screen.height) * r);
  GLOW.enable(scene, 96); FX.lights.toGlow(32); WEATHER.glossy();
}
/* Shader warm-up: compileAsync (async pipelines / KHR_parallel_shader_compile) instead of compiling on first sight, so
   nothing compiles later: on the first fire (the pools hidden till then), in the rain (the wet road's meshes), when a
   helicopter takes off. compile() only walks visible objects: everything hidden is shown during its synchronous part.
   Node materials compile per set of lights (by object), and a render object keeps one pipeline only: the set never
   changes (the searchlight stays in the scene at zero intensity by day, the flash lights are a pool), or dusk would
   recompile the whole scene. Only the shadow map's pipelines compile on the first frame (compileAsync leaves them out),
   under the splash. The frame loop starts once it is done (T stands still until then, and so does the splash). */
let shadersReady = false, shadersAll = false;
async function warmShaders() {   // (with the render pipeline: each pass for its own target — MSAA / half resolution; the beam pass sees layer 1 only)
  const jobs = [PIPE.on ? () => PIPE.scene.compileAsync(renderer) : () => renderer.compileAsync(scene, camera)];
  if (PIPE.on && CFG.volumetric) jobs.push(() => { const m = camera.layers.mask; camera.layers.set(1); try { return PIPE.beams.compileAsync(renderer); } finally { camera.layers.mask = m; } });
  for (const job of jobs) {
    const hidden = []; scene.traverse(o => { if (!o.visible) hidden.push(o); });
    hidden.forEach(o => { o.visible = true; });
    let p; try { p = job(); } finally { hidden.forEach(o => { o.visible = false; }); }
    await p.catch(e => { console.warn('shader warm-up failed', e); });
  }
  shadersAll = true; PIPE.warm = PIPE.on;   // (the render pipelines: each combination rendered once on the first frame, under the splash)
}

/* ---- render pipeline (THREE.RenderPipeline): the scene pass plus the volumetric searchlight beams (CFG.volumetric: a
   half-resolution pass of layer 1 that reads the scene's depth, models.js beamMaterial) and bloom (CFG.bloom: a glow round
   what is brighter than the threshold — light bars, fires, flashes, lamps at night — and a highlight roll-off, rolloff(),
   so bright things fade to white instead of clipping). All off: plain renderer.render. ---- */
const PIPE = { on: false, key: null, rps: {}, scene: null, beams: null, uClear: null, bloom: null, blooms: [], use: '' };
function initPipeline() {
  const { pass, uniform } = THREE.TSL;
  PIPE.scene = pass(scene, camera);                                    // (MSAA like the canvas)
  const L1 = new THREE.Layers(); L1.set(1);
  PIPE.beams = pass(scene, camera, { samples: 0 }).setResolutionScale(0.5); PIPE.beams.setLayers(L1);
  PIPE.uClear = uniform(new THREE.Color());
  beamUniforms(); BEAM.depth.value = PIPE.scene.getTexture('depth'); BEAM.near.value = camera.near; BEAM.far.value = camera.far;
}
/* one RenderPipeline per combination the settings allow (built up front, warmed under the splash: switching compiles
   nothing), all on the same scene pass; each frame uses only what shows (renderFrame): the beam pass only while a beam is
   lit, bloom only towards night (by day its threshold lets nothing through) — the two cost ~2 ms of an iGPU's frame and,
   always on, made a third of the frames miss the vsync */
function pipeFor(v, b) {
  const k = (v ? 'v' : '') + (b ? 'b' : ''); if (PIPE.rps[k]) return PIPE.rps[k];
  const { vec4, max, screenUV } = THREE.TSL;
  let out = PIPE.scene;
  // the beam pass clears to the renderer's clear colour: take that off again, the rest is the beams
  if (v) out = vec4(out.rgb.add(max(PIPE.beams.getTextureNode().sample(screenUV).rgb.sub(PIPE.uClear), 0)), 1);
  if (b) {   // strength, radius, threshold (with the night: bloomThreshold); a soft knee
    const bl = THREE.bloom(out, 0.8, 0.4, bloomThreshold()); bl.smoothWidth.value = 0.25; PIPE.blooms.push(bl); PIPE.bloom = PIPE.blooms[0];
    out = rolloff(out.add(bl));
  }
  const rp = PIPE.rps[k] = new THREE.RenderPipeline(renderer); rp.outputNode = out; return rp;
}
function updatePipeline() {   // (after a property change: the combinations it allows)
  const key = (CFG.volumetric ? 'v' : '') + (CFG.bloom ? 'b' : '');
  if (key === PIPE.key) return;
  PIPE.key = key; PIPE.on = key !== '';
  for (const k in PIPE.rps) PIPE.rps[k].dispose(); PIPE.rps = {};
  PIPE.blooms.forEach(b => b.dispose()); PIPE.blooms = []; PIPE.bloom = null;
  if (!PIPE.on) return;
  for (const v of CFG.volumetric ? [false, true] : [false]) for (const b of CFG.bloom ? [false, true] : [false]) pipeFor(v, b);
  if (shadersAll) PIPE.warm = true;   // (a later change: rendered once each on the next frame)
}
/* Khronos PBR Neutral tone mapping without its toe: identity while the brightest channel stays under 0.76 — the r149
   look, the night unchanged — then a smooth roll-off towards white, desaturating */
function rolloff(c) {
  const { Fn, vec3, vec4, float, max, mix } = THREE.TSL;
  return Fn(() => {
    const col = c.rgb.toVar(), peak = max(col.r, max(col.g, col.b)).toVar(), s = float(0.76), d = float(0.24);
    const np = float(1).sub(d.mul(d).div(peak.add(d).sub(s)));
    const comp = col.mul(np.div(max(peak, 1e-4))), g = float(1).sub(float(1).div(peak.sub(np).mul(0.15).add(1)));
    return vec4(peak.lessThan(s).select(col, mix(comp, vec3(np), g)), 1);
  })();
}
const bloomThreshold = () => lerp(1.0, 0.6, ENV.night);   // (by day only what is brighter than white glows: no hazy town)
function renderFrame() {
  if (!PIPE.on) { renderer.render(scene, camera); return; }
  renderer.getClearColor(PIPE.uClear.value);
  if (PIPE.warm) { PIPE.warm = false; for (const k in PIPE.rps) PIPE.rps[k].render(); }   // (each combination once: compiled now, not when it first shows)
  const v = CFG.volumetric && SEARCHLIGHTS.some(s => s.vol && s.vol.visible), b = CFG.bloom && ENV.night > 0.02;
  PIPE.use = (v ? 'v' : '') + (b ? 'b' : ''); pipeFor(v, b).render();
}

/* ---- camera: orthographic, isometric; 1 unit = 1 m, ~125 m of screen height at 100 % ---- */
const VIEW_H = 125, CAM_D = 320, CAM_TGT = new V3(0, 0, 0);
let camAz = CFG.camAngle * DEG;
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  updateCamera();
}
function updateCamera() {
  const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
  const viewH = VIEW_H * 100 / CFG.zoom;
  camera.left = -viewH * aspect / 2; camera.right = viewH * aspect / 2; camera.top = viewH / 2; camera.bottom = -viewH / 2;
  camera.updateProjectionMatrix();
  ENV.ppu = h / viewH;
  updateCameraPose();
}
function updateCameraPose() {
  const el = CFG.camElev * DEG;
  camera.position.set(CAM_TGT.x + Math.cos(el) * Math.cos(camAz) * CAM_D, CAM_TGT.y + Math.sin(el) * CAM_D, CAM_TGT.z + Math.cos(el) * Math.sin(camAz) * CAM_D);
  camera.lookAt(CAM_TGT);
}
/* screen helpers (orthographic camera: any zoom / rotation) */
const _nd = new V3(), _ro = new V3(), _rd = new V3();
const VIEW = {
  ndc(p) { return _nd.copy(p).project(camera); },
  onScreen(p, m) { const n = this.ndc(p); return Math.abs(n.x) < 1 + (m || 0) && Math.abs(n.y) < 1 + (m || 0); },
  groundAt(nx, ny, alt, out) {          // the point at height alt seen at screen position (nx, ny)
    _ro.set(nx, ny, -1).unproject(camera); _rd.set(0, 0, -1).transformDirection(camera.matrixWorld);
    return (out || new V3()).copy(_ro).addScaledVector(_rd, (alt - _ro.y) / _rd.y);
  }
};

/* ---- time of day, season & lighting ---- */
const _hg = new THREE.Color(), WX_DAY = new THREE.Color(0x8a929c), WX_NIGHT = new THREE.Color(0x1c222c);
function updateEnvironment() {
  const season = seasonNow(); if (season !== TERRAIN.season) TERRAIN.build(season);   // a new month, or the setting changed
  PEDS.dress(season);   // (once a season: the figures' clothes)
  const S = SEASONS[season];
  const sp = sunPosition(getNow(), CFG.lat, CFG.lon);
  ENV.elev = sp.elev;
  const k = skyAt(sp.elev);
  const dirOf = (az, el) => new V3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), -Math.cos(az * DEG) * Math.cos(el * DEG));
  const sunDir = dirOf(sp.az, Math.max(sp.elev, 7)), moonDir = dirOf(sp.az + 160, 42);
  const dir = sunDir.lerp(moonDir, smoothstep(-2, -7, sp.elev)).normalize();
  sunLight.position.copy(dir).multiplyScalar(300); sunLight.target.position.set(0, 0, 0);
  sunLight.color.copy(k.sun); sunLight.intensity = k.si * LIGHT_K;
  _hg.setHex(S.hg).multiplyScalar(lerp(0.35, 1, smoothstep(-8, 12, sp.elev)));
  hemi.color.copy(k.hs); hemi.groundColor.copy(k.hg).lerp(_hg, 0.6); hemi.intensity = k.hi * LIGHT_K;
  scene.fog.color.copy(k.fog);
  // the weather: rain dims the sun and greys the sky (the lights come on sooner); fog closes in
  const wr = WEATHER.rain, wf = WEATHER.fog, ws = WEATHER.storm, oc = Math.max(wr * 0.9, wf, ws);
  sunLight.intensity *= lerp(1, 0.3, Math.max(wr, wf * 0.7)) * lerp(1, 0.55, ws); hemi.intensity *= lerp(1, 0.82, oc) * lerp(1, 0.72, ws);   // (a storm: darker still)
  scene.fog.color.lerp(_hg.copy(WX_NIGHT).lerp(WX_DAY, smoothstep(-8, 0, sp.elev)), oc * 0.75).multiplyScalar(lerp(1, 0.62, ws)); renderer.setClearColor(scene.fog.color);   // (grey by day, dark at night, eased through dusk: a snap would show across the screen)
  scene.fog.near = CAM_D - lerp(40, 70, wf); scene.fog.far = CAM_D + lerp(560, 90, wf);
  ENV.smokeTint.copy(k.smoke);
  ENV.dustTint.setHex(S.ground).lerp(k.smoke, 0.45);
  ENV.lightsOn = Math.max(1 - smoothstep(-3, 5, sp.elev), oc * 0.6);
  ENV.wet = TERRAIN.season === 'winter' ? 0 : wr;   // (snow does not shine)
  ENV.night = 1 - smoothstep(-10, 1, sp.elev);
  ENV.day = smoothstep(-6, 10, sp.elev);
  for (const b of PIPE.blooms) b.threshold.value = bloomThreshold();
  // shadows fade with the direct light: under rain and fog, and towards dusk (the moon's are faint)
  sunLight.shadow.intensity = clamp(lerp(1, 0.3, Math.max(wr, wf * 0.8)) * lerp(0.55, 1, smoothstep(-4, 12, sp.elev)), 0.15, 1);
  CITY.bayLight.emissive.setHex(0xfff0d0).multiplyScalar(0.9 * ENV.lightsOn);
  CITY.poolMat.opacity = 0.42 * ENV.lightsOn * (1 + 0.7 * ENV.wet);   // (a wet road shines)
  signK = lerp(0.32, 1, ENV.day); signMus = -1;   // (the signs are unlit: dimmed by hand at night — musicLights)
  LIGHTNING.base(); LIGHTNING.lit = -1;   // (the lightning works from these)
}
/* lightning (WEATHER.flash, every step): the sky light, the sun and the fog towards white with the flash — from the base
   updateEnvironment left (taken after the palette), back to it exactly once the flash is over. No light of its own. */
const LIGHTNING = { hemi: 0, sun: 0, fog: new THREE.Color(), hc: new THREE.Color(), lit: 0, W: new THREE.Color(0xdfe6ff),
  base() { this.hemi = hemi.intensity; this.sun = sunLight.intensity; this.fog.copy(scene.fog.color); this.hc.copy(hemi.color); },
  update() {
    const f = WEATHER.flash; if (f === this.lit) return; this.lit = f;
    hemi.intensity = this.hemi * (1 + 3.2 * f); sunLight.intensity = this.sun * (1 + 1.1 * f); hemi.color.copy(this.hc).lerp(this.W, Math.min(0.6, f));   // (a cold white flash, whatever the hour's tint)
    scene.fog.color.copy(this.fog).lerp(this.W, Math.min(0.85, 0.6 * f)); renderer.setClearColor(scene.fog.color);
  }
};
function updateLights() {
  const p = AUD.pulse * CFG.musicFx / 100 * AUD.gate;
  for (const m of NAV_MATS) {
    let a = (m.userData.day ? Math.max(ENV.lightsOn, 0.75) : ENV.lightsOn) * (m.userData.on ?? 1); const b = m.userData.blink;   // light bars flash by day too; on: per unit
    if (b) { const ph = ((T / b.period) + (b.phase || 0)) % 1; a *= ((ph + 1) % 1) < b.duty ? 1 : 0; }
    const k = m.userData.day ? 1 + 0.7 * p : m.userData.pad ? 1 + 0.9 * p : 1;   // (the light bars' glow and the pads' lights: the beat)
    m.opacity = a; m.size = m.userData.scale * ENV.ppu * k; m.userData.sp.visible = a > 0.003;   // (a dark set is not drawn: a draw call each)
  }
  for (const s of SEARCHLIGHTS) {
    const on = ENV.lightsOn * s.enabled;
    if (s.light) {   // (always in the scene: dark by day and while its helicopter is hidden — makeSearchlight)
      let I = s.o.intensity * on * LIGHT_K * SPOT_FIT;
      if (I > 0 && shownInScene(s.holder)) {
        s.holder.updateWorldMatrix(true, false); s.light.position.setFromMatrixPosition(s.holder.matrixWorld);
        s.light.target.position.set(0, 0, 10).applyMatrix4(s.holder.matrixWorld);
      } else I = 0;
      s.light.intensity = I; if (GLOW.cap) s.light.visible = I > 0;   // (WebGPU, clustered: a light may come and go)
    }
    const op = s.o.coneOpacity * on * (0.45 + 0.55 * ENV.night);
    if (s.cone) { s.cone.visible = !CFG.volumetric; s.cone.material.userData.uOpacity.value = op; }
    if (s.vol) { s.vol.visible = CFG.volumetric && op > 1e-3; s.vol.material.userData.uOpacity.value = op; }
  }
  // volumetric beams: the view direction (orthographic: one for every ray), denser in fog and rain
  camera.getWorldDirection(BEAM.viewDir.value); BEAM.density.value = 1 + 1.4 * WEATHER.fog + 0.6 * WEATHER.rain;
  if (GLOW.cap) glowLights(p);
}
/* WebGPU: what lights its surroundings (GLOW requests, every step): the flashing light bars (their lit side's colour, at the
   roof bar; brighter on the beat), the routine vehicles' amber lights, the street lamps at night (a wet road shines more) */
const _gl = new V3(), BAR_GLOW = { r: 0xff3020, b: 0x3060ff, a: 0xffa020, w: 0xffffff };
function glowLights(p) {
  const wet = 1 + 0.6 * ENV.wet, night = lerp(0.5, 1, ENV.night);
  for (const u of MOVERS) if (u.lastFlash >= 0 && u.model.bars.length && u.model.group.visible) {
    const seg = u.model.bars.find(b => b.ph === u.lastFlash);
    GLOW.add(_gl.set(u.pos.x + Math.cos(u.yaw) * u.barX, 2.6, u.pos.z + Math.sin(u.yaw) * u.barX), BAR_GLOW[seg ? seg.col : 'r'] ?? 0xff3020, 1.3 * night * wet * (1 + 0.6 * p), 11);
  }
  for (const c of CIVS) if (c.bars.length && c.lastFlash >= 0 && c.model.group.visible) GLOW.add(_gl.set(c.pos.x, 3, c.pos.z), 0xffa020, 0.7 * night * wet, 8);
  const L = ENV.lightsOn; if (L > 0.01) for (const [x, z] of CITY.pools) GLOW.add(_gl.set(x, 6.6, z), 0xffc070, 0.9 * L * wet, 15);
}
const shownInScene = o => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };

/* ---- audio → the call load ----
   By default (CFG.loadMode 'auto') the town is busy or quiet on its own (LOAD.pickMood). With 'music' the music doesn't
   start a fight here: it is how busy the town is. LOAD.level (0..1) climbs while sound plays (faster
   when it is dense and loud) and drains slowly in silence; the dispatcher reads it for how often calls come in and how
   big they get. Beats flash the light bars in time. Short notification sounds barely move it. */
const LOAD_LABELS = ['ROUTINE', 'BUSY', 'HEAVY', 'SURGE'], loadLv = v => v < 0.25 ? 0 : v < 0.55 ? 1 : v < 0.8 ? 2 : 3;   // (the label, its colour and the bar's cells)
const LOAD = { level: 0, label: 'ROUTINE', want: 0, next: 0,
  get music() { return AUD.active && AUD.soundStart >= 0 && RT() - AUD.soundStart > 3; },   // (3 s of sound: not a notification)
  /* CFG.loadMode 'auto' (the default): the town keeps a rhythm of its own — a new mood every 4–10 min (quiet / busy /
     heavy / a surge now and then), the music only on the lights; 'music': the music sets it (below) */
  pickMood() {
    const r = Math.random(), was = this.want;
    this.want = r < 0.42 ? rand(0, 0.2) : r < 0.76 ? rand(0.3, 0.55) : r < 0.93 ? rand(0.58, 0.8) : rand(0.85, 1);
    this.next = T + rand(240, 600) * (this.want > 0.8 ? 0.6 : 1);   // (a surge doesn't last as long)
    if (this.want > 0.55 && was < 0.4 && CFG.calls > 0) DISPATCH.timer = Math.min(DISPATCH.timer, rand(10, 25));   // (it starts with a call)
  },
  update(dt) {
    if (!this.next) this.next = T + 150;   // (the first couple of minutes as it was)
    else if (CFG.loadMode !== 'music' && T >= this.next) this.pickMood();
    const target = CFG.loadMode !== 'music' ? this.want : this.music ? clamp(0.35 + AUD.heavy * 0.75, 0, 1) : 0;
    this.level += (target - this.level) * dt * (target > this.level ? 0.009 : 0.006);   // (up over ~2 min of music, down over ~3 of quiet)
    this.level = clamp(this.level, 0, 1);
    this.label = LOAD_LABELS[loadLv(this.level)];
  } };
/* AUD.pulse / AUD.shimmer: the beat as a value 0..1 (up at once by the beat's strength, down in ~0.15 / 0.1 s) for whatever
   lights flash with it — a source of its own: the lights read it, they don't detect anything. AUD.gate eases 0 … 1 a few
   seconds into music (the beat effects come on with it, not with the slow LOAD). */
const AUD = { level: 0, lastActive: -99, soundStart: -1, raw: new Float32Array(128), demo: false, heavy: 0, beat: -9, gate: 0, breath: 0, drive: 1, mode: 1, eFast: 0, eSlow: 0,
  kick: { a: 0, t: -9 }, hat: { a: 0, t: -9 },
  get active() { return RT() - this.lastActive < 1.6; },
  get pulse() { return this.kick.a * Math.exp((this.kick.t - RT()) * 7); },
  get shimmer() { return this.hat.a * Math.exp((this.hat.t - RT()) * 10); } };
const musicK = () => CFG.musicFx / 100 * AUD.gate, beatP = () => AUD.pulse * musicK();   // (the music's say on an effect / the beat's pulse, scaled)
const newBeat = o => { if (o.lastBeat === AUD.beat) return false; o.lastBeat = AUD.beat; return T - AUD.beat < 0.1 && musicK() > 0.05; };   // (a beat this object has not seen yet, the music on)
function RT() { return performance.now() / 1000; }   // real-time clock (independent of FPS limits)
const BANDS = {   // (hist / fh: ring buffers of the energy and the flux, hn / fn written so far)
  low:  { from: 0, to: 4,   thr: 0.10, ratio: 1.35, gap: 0.2,  hist: new Float32Array(40), hn: 0, prev: 0, last: -9, val: 0, fh: new Float32Array(30), fn: 0, peak: 0.2, norm: 0 },
  mid:  { from: 6, to: 22,  thr: 0.05, ratio: 1.30, gap: 0.12, hist: new Float32Array(40), hn: 0, prev: 0, last: -9, val: 0, fh: new Float32Array(30), fn: 0, peak: 0.2, norm: 0 },
  high: { from: 26, to: 56, thr: 0.03, ratio: 1.30, gap: 0.10, hist: new Float32Array(40), hn: 0, prev: 0, last: -9, val: 0, fh: new Float32Array(30), fn: 0, peak: 0.2, norm: 0 }
};
const PREV_RAW = new Float32Array(128);
function onAudio(arr) {
  if (!ready) return;
  for (let i = 0; i < 128; i++) AUD.raw[i] = Math.min(1, arr[i] || 0);
  const sens = Math.max(0.1, CFG.sens / 100); let tot = 0;
  for (const key in BANDS) {
    const b = BANDS[key]; let e = 0, n = 0;
    for (let i = b.from; i <= b.to; i++) { e += AUD.raw[i] + AUD.raw[64 + i]; n += 2; }
    e /= n;
    const hk = Math.min(b.hn, 40); let avg = e; if (hk) { avg = 0; for (let i = 0; i < hk; i++) avg += b.hist[i]; avg /= hk; }
    b.hist[b.hn++ % 40] = e;
    const thr = b.thr / sens, ratio = 1 + (b.ratio - 1) / sens;
    let flux = 0;
    for (let i = b.from; i <= b.to; i++) flux += Math.max(0, AUD.raw[i] - PREV_RAW[i]) + Math.max(0, AUD.raw[64 + i] - PREV_RAW[64 + i]);
    flux /= n;
    const fk = Math.min(b.fn, 30); let fm = 0, fs = 0;
    for (let i = 0; i < fk; i++) fm += b.fh[i]; fm /= Math.max(1, fk);
    for (let i = 0; i < fk; i++) fs += (b.fh[i] - fm) * (b.fh[i] - fm); fs = Math.sqrt(fs / Math.max(1, fk));
    b.fh[b.fn++ % 30] = flux;
    const energyHit = e > thr && e > avg * ratio && e > b.prev * 1.04;
    const fluxHit = e > thr * 0.6 && flux > fm + fs * (1.6 / sens) && flux > 0.02 / sens;
    if ((energyHit || fluxHit) && RT() - b.last > b.gap) {
      b.last = RT(); onBeat(key, clamp(Math.max(e / Math.max(avg, 0.01), 1 + flux / Math.max(fm, 0.005) * 0.15), 1, 3));
    }
    b.peak = Math.max(e, b.peak * 0.9985, 0.05); b.norm = e / b.peak;
    b.prev = e; b.val = e; tot += e;
  }
  PREV_RAW.set(AUD.raw);
  const dense = (BANDS.mid.norm * 0.5 + BANDS.low.norm * 0.3 + BANDS.high.norm * 0.2) * smoothstep(0.03, 0.12, (BANDS.mid.val + BANDS.low.val) / 2);
  AUD.heavy += (dense - AUD.heavy) * (dense > AUD.heavy ? 0.08 : 0.02);
  AUD.level = tot / 3;
  if (AUD.level > 0.012) { if (AUD.soundStart < 0 || !AUD.active) AUD.soundStart = RT(); AUD.lastActive = RT(); }
  else if (!AUD.active) AUD.soundStart = -1;
}
/* a detected beat. Low / mid: the tempo learns from it; unlocked, it flashes the lights at once (AUD.beat: the light bars
   swap sides, units.js), locked, TEMPO fires on its grid instead (a beat off the grid only pulses). High: the shimmer. */
function onBeat(band, strength) {
  if (paused) return;
  const a = clamp(0.45 + (strength - 1) * 0.35, 0.45, 1);
  if (band === 'high') { AUD.hat.a = Math.max(AUD.shimmer, a * 0.8); AUD.hat.t = RT(); return; }
  const was = TEMPO.locked, onGrid = TEMPO.onset(RT(), a);
  if (!was) beatHit(a, false);
  else if (!onGrid) kickPulse(a * 0.7);
}
function kickPulse(a) { AUD.kick.a = Math.max(AUD.pulse, a); AUD.kick.t = RT(); }
let beatLightI = 0;
function beatHit(a, down) {   // the beat reaches the lights: the bars swap, the pulse, a red / blue flash on the road by a unit with its lights on
  AUD.beat = T; kickPulse(a);
  const fx = CFG.musicFx / 100 * AUD.gate; if (fx <= 0) return;
  const lit = MOVERS.filter(u => u.lights && u.state !== 'turnout' && u.model.group.visible); if (!lit.length) return;   // (out on the street, not in its bay)
  const u = lit[beatLightI++ % lit.length];
  _bl.set(u.pos.x, 3, u.pos.z); FX.lights.flash(_bl, (down ? 1.4 : 0.9) * a * fx, 0.22, beatLightI % 2 ? 0xff3020 : 0x3060ff);
}
const _bl = new V3();
/* ---- tempo: the beat's period and phase from the onsets, so the lights keep time through a break and come a little
   ahead of the analysis (WE's spectrum arrives ~30×/s, a little late: LEAD). The period: the commonest interval between
   any two of the last 12 onsets, folded into 80–200 bpm; locked while ≥ 60 % of the onsets sit on its grid. ---- */
const TEMPO_H = new Float32Array(45);
const TEMPO = { ons: new Float64Array(12), n: 0, i: 0, period: 0, next: 0, conf: 0, last: -9, amp: 0.6, count: 0, LEAD: 0.05,
  get locked() { return this.conf >= 0.6 && this.period > 0; },
  onset(t, a) {   // → whether it fell on the grid (locked)
    if (t - this.last < 0.1) return true;   // (the kick and the snare together: one)
    this.last = t; this.ons[this.i] = t; this.i = (this.i + 1) % 12; this.n = Math.min(12, this.n + 1);
    this.amp += (a - this.amp) * 0.3;
    const was = this.locked, P0 = this.period; this.estimate(t);
    if (!this.locked) return false;
    const P = this.period;
    if (!was || Math.abs(P - P0) > 0.02 * P) { if (!was) this.count = 0; this.next = t + P; return true; }   // (locked anew / a new tempo: the grid from this onset)
    const g = this.next - P * Math.round((this.next - t) / P), e = t - g;   // (its grid beat: the next one, or one already fired)
    if (Math.abs(e) > 0.2 * P) return false;
    this.next += e * 0.35; return true;   // (the phase follows)
  },
  estimate(t) {
    if (this.n < 6) { this.conf = 0; return; }
    TEMPO_H.fill(0);
    for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) {
      const d = Math.abs(this.ons[i] - this.ons[j]); if (d < 0.28 || d > 2.6) continue;
      for (let m = 1; m <= 6; m++) { const x = d / m; if (x < 0.3) break; if (x >= 0.75) continue; const k = Math.floor((x - 0.3) / 0.01); TEMPO_H[k] += 1 / m; if (k > 0) TEMPO_H[k - 1] += 0.4 / m; if (k < 44) TEMPO_H[k + 1] += 0.4 / m; }
    }
    let best = 0; for (let k = 1; k < 45; k++) if (TEMPO_H[k] > TEMPO_H[best]) best = k;
    if (!TEMPO_H[best]) { this.conf = 0; return; }
    let sw = 0, sx = 0; const c = 0.3 + (best + 0.5) * 0.01;   // (refined: the folded intervals near it, averaged)
    for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) {
      const d = Math.abs(this.ons[i] - this.ons[j]), m = Math.round(d / c); if (m < 1 || m > 6) continue;
      const x = d / m; if (Math.abs(x - c) < 0.015) { sw += 1 / m; sx += x / m; }
    }
    const P = sw ? sx / sw : c; let on = 0;
    for (let i = 0; i < this.n; i++) { const f = (t - this.ons[i]) / P; if (Math.abs(f - Math.round(f)) < 0.12) on++; }
    this.conf = on / this.n;
    if (Math.abs(P - this.period) > 0.02 * P || !this.period) this.period = P; else this.period += (P - this.period) * 0.2;
  },
  update(dt) {
    AUD.gate += ((LOAD.music ? 1 : 0) - AUD.gate) * Math.min(1, dt * 1.2);
    AUD.breath += (BANDS.mid.norm * AUD.gate - AUD.breath) * Math.min(1, dt * 4);
    // the track's energy now (~1.5 s) against its own last ~20 s: a quiet part / as it goes / a chorus or a drop (AUD.mode 0 / 1 / 2, with some hysteresis)
    AUD.eFast += (AUD.level - AUD.eFast) * Math.min(1, dt / 1.5); if (!LOAD.music) AUD.eSlow = AUD.eFast; else AUD.eSlow += (AUD.level - AUD.eSlow) * Math.min(1, dt / 20);
    const d = AUD.drive = AUD.gate > 0.5 ? AUD.eFast / Math.max(AUD.eSlow, 1e-3) : 1, m = AUD.mode;
    AUD.mode = d > 1.25 || (m === 2 && d > 1.12) ? 2 : d < 0.7 || (m === 0 && d < 0.82) ? 0 : 1;
    if (!this.locked) return;
    const now = RT();
    if (!AUD.active || now - this.last > 8 * this.period) { this.conf = 0; this.n = 0; return; }   // (silence, or no beat for 8: unlocked)
    if (now + this.LEAD < this.next) return;
    this.count++; beatHit(this.amp * (this.count % 4 === 1 ? 1 : 0.8), this.count % 4 === 1);
    this.next += this.period; if (this.next < now) this.next = now + this.period;
  } };
/* the beat on the lights: the light bars' lit segments glow up (shared LB_MATS), at night the windows breathe with the
   mids and the unlit signs catch the highs. (The glow points and the pads: updateLights.) The base values: updateEnvironment. */
let signK = 1, signMus = -1;
function musicLights() {
  const fx = CFG.musicFx / 100 * AUD.gate, p = AUD.pulse * fx;
  for (const c in LB_MATS) LB_MATS[c][1].emissiveIntensity = 1 + 1.4 * p;
  CITY.winMat.emissive.setHex(0xffc27a).multiplyScalar(0.75 * ENV.lightsOn * (1 + 0.3 * AUD.breath * fx));
  const s = Math.round(AUD.shimmer * fx * ENV.night * 20) / 20;
  if (s !== signMus) { signMus = s; for (const g of CITY.signs) g.mat.color.setScalar(Math.min(1, signK + 0.4 * s)); }
}
/* Browser-only demo beat (controlled from the settings panel) */
const DEMO = { on: false, bpm: 124, level: 1, pauses: true, notifyUntil: 0 };
const FILE_AUDIO = { playing: false };           // filled in by settings.js (browser only)
function demoAudio() {
  if (FILE_AUDIO.playing) return;                   // the audio file feeds onAudio() itself
  const t = performance.now() / 1000, arr = new Array(128).fill(0);
  if (!DEMO.on) { onAudio(arr); return; }
  const beat = 60 / DEMO.bpm, ph = t % beat, bi = Math.floor(t / beat), bar = Math.floor(bi / 4) % 12;
  if (DEMO.pauses && bar >= 10) { onAudio(arr); return; } // silent bars to test the 'no music' state
  const kick = Math.exp(-ph * 14), snare = (bi % 2 === 1) ? Math.exp(-ph * 12) : 0, hat = Math.exp(-(t % (beat / 2)) * 30);
  for (let i = 0; i < 64; i++) {
    let v = 0.03 * Math.random();
    if (i < 6) v += 0.8 * kick; if (i >= 6 && i < 24) v += 0.55 * snare + 0.08; if (i >= 26) v += 0.35 * hat * (1 - i / 80);
    arr[i] = arr[64 + i] = v * DEMO.level;
  }
  onAudio(arr);
}

/* ---- panel: the dispatch board ----
   Header (town, clock), the day and the season, today's calls, the load (10 cells) and the sound, the units as status
   tiles (the service's colour on the edge, the status as the tile's colour), the open calls as cards (at most 3: no
   scrolling). Written only where something changed. */
let uiTimer = 0, meterTimer = 0, envTimer = 0, envSettle = 0;
const TILE_STATES = {   // state → [label, class]: AVAIL green, DISP / ENRT amber, ONSC red, TRAN / AT HOSP blue
  quarters: ['In qtrs', 'avl'], turnout: ['Disp', 'dsp'], pullout: ['Enrt', 'enr'], responding: ['Enrt', 'enr'], on_scene: ['On scene', 'osc'],
  away: ['On scene', 'osc'], returning: ['Avail', 'ret'], parking: ['Avail', 'ret'], transporting: ['Transport', 'trn'], at_hospital: ['At hosp', 'trn'], drill: ['Training', 'avl']
};
function buildUI() {
  document.getElementById('collapse').onclick = () => {
    const p = document.getElementById('panel'); p.classList.toggle('collapsed');
    document.getElementById('collapse').textContent = p.classList.contains('collapsed') ? '+' : '–';
  };
  const meter = document.getElementById('meter');
  for (let i = 0; i < 40; i++) meter.appendChild(document.createElement('i'));
  const lb = document.getElementById('loadbar');   // a cell takes the colour of the tier the load is in when it lights up
  for (let i = 0; i < 10; i++) { const c = document.createElement('i'); c.className = 'l' + (1 + loadLv((i + 0.5) / 10)); lb.appendChild(c); }
  const tiles = document.getElementById('units'); tiles.textContent = ''; TILED.length = 0;
  for (const u of [...UNITS, ...HELIS]) {
    const t = document.createElement('div'); t.className = 'tile ' + u.spec.svc; t.innerHTML = '<b></b><span></span>';
    t.children[0].textContent = u.short; tiles.appendChild(t); u.tile = { el: t, st: t.children[1] }; TILED.push(u);
  }
}
const TILED = [];   // the units and helicopters with a tile (buildUI)
/* the panel's DOM is written only where a value changed (4×/s: a rewrite invalidates style and layout every time) */
const setTxt = (el, t) => { if (el._t !== t) { el._t = t; el.textContent = t; } };
const setCls = (el, c) => { if (el._c !== c) { el._c = c; el.className = c; } };
const UI_EL = {}, uiEl = id => UI_EL[id] || (UI_EL[id] = document.getElementById(id));
let uiMinute = -1, cardsHtml = '';
function updateUI() {
  if (!CFG.showPanel) return;
  const now = getNow(), mi = now.getHours() * 60 + now.getMinutes();
  if (mi !== uiMinute) { uiMinute = mi; setTxt(uiEl('clock'), now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })); }
  const e = ENV.elev, s = PERSIST.today();
  setTxt(uiEl('daystate'), (e > 6 ? 'Day' : e > -6 ? 'Twilight' : 'Night') + ' · ' + TERRAIN.season[0].toUpperCase() + TERRAIN.season.slice(1) + (WEATHER.storm > 0.4 ? (TERRAIN.season === 'winter' ? ' · Blizzard' : ' · Storm') : WEATHER.fog > 0.4 ? ' · Fog' : WEATHER.rain > 0.4 ? (TERRAIN.season === 'winter' ? ' · Snow' : ' · Rain') : ''));
  setTxt(uiEl('callsn'), s.calls);
  const n = Math.round(LOAD.level * 10), cells = uiEl('loadbar').children;
  for (let i = 0; i < cells.length; i++) cells[i].classList.toggle('on', i < Math.max(1, n));
  const ld = uiEl('load'); setTxt(ld, LOAD.label + (FILE_AUDIO.playing ? ' · file' : AUD.demo && DEMO.on ? ' · demo' : ''));
  setCls(ld, 'lv' + loadLv(LOAD.level));
  for (const u of TILED) {
    const [lab, cls] = TILE_STATES[u.state] || [u.state, ''];
    setTxt(u.tile.st, u.air && u.state === 'quarters' ? 'On pad' : lab); setCls(u.tile.el, 'tile ' + u.spec.svc + ' ' + cls);
  }
  const open = DISPATCH.calls.filter(c => c.status !== 'closed').slice(-3).reverse();
  const html = open.length ? open.map(c => `<div class="cc ${c.status}"><div class="c1"><b>${escHtml(callName(c))}</b><s>${CALL_STATUS[c.status]}</s></div>` +
    `<div class="c2">${escHtml(c.site.name)} <span class="num">#${c.id}</span></div><div class="c3">${c.units.filter(u => u.callRef === c).map(u => u.short).join(' ') || '—'} · ${Math.floor((T - c.t) / 60)} min</div></div>`).join('')
    : '<div class="none">No active calls</div>';
  if (html !== cardsHtml) { cardsHtml = html; uiEl('callcards').innerHTML = html; }
}
function updateMeter() {
  if (!CFG.showPanel) return;
  const bars = uiEl('meter').children;
  for (let i = 0; i < bars.length; i++) {
    const bin = Math.floor(Math.pow(i / bars.length, 1.4) * 60);
    const v = (AUD.raw[bin] + AUD.raw[64 + bin]) / 2, k = Math.round(Math.max(0.06, Math.min(1, v * 1.4)) * 100);
    if (bars[i]._k !== k) { bars[i]._k = k; bars[i].style.transform = `scaleY(${k / 100})`; }
  }
}

/* the beat on the panel: the 911 badge and the stripe light up (a CSS variable on just those two, written only when it changes) */
let beatEls = null, beatK = -1;
function beatUI() {
  const k = CFG.showPanel ? Math.min(1, Math.round(AUD.pulse * CFG.musicFx / 100 * AUD.gate * 10) / 10) : 0;
  if (k === beatK) return; beatK = k;
  beatEls = beatEls || document.querySelectorAll('#panel .badge, #panel .stripe'); for (const e of beatEls) e.style.setProperty('--beat', k);
}

/* ---- main loop ---- */
let frameDue = 0;
function frame(ms) {
  if (paused) { lastMs = ms; return; }
  if (fpsLimit > 0) {
    if (ms < frameDue - 2) return;
    frameDue += 1000 / fpsLimit; if (frameDue <= ms) frameDue = ms + 1000 / fpsLimit;
  }
  // simulate the real elapsed time in sub-steps of at most 50 ms: low FPS limits don't slow the world down
  const el = clamp((ms - lastMs) / 1000, 0, 0.25); lastMs = ms;
  const n = Math.max(1, Math.ceil(el / 0.05)), dt = el / n;
  const t0 = PERF.recs.length ? performance.now() : 0;
  for (let i = 0; i < n * TIME_SCALE; i++) step(dt);
  if (CFG.shadows) fitShadow();
  renderFrame();
  if (PERF.recs.length) PERF.sample(ms, performance.now() - t0);
  if (PERF.timing && ms - PERF.tsT > 500) { PERF.tsT = ms; renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER).then(v => { if (v != null) PERF.gpuMs = v; }, () => {}); }
}
/* ---- performance report on a real GPU. In Wallpaper Engine: Settings → General → "CEF devtools port" (e.g. 8080),
   open http://localhost:8080 in Chrome, pick the wallpaper, then in its console:
     perfFlags({ gputime: true })   — once: GPU time per frame (timestamp queries; WebGL 2: EXT_disjoint_timer_query_webgl2), needs a reload (F5)
     perfReport(60)                 — measures 60 s and logs a summary (frame times, CPU, GPU, draw calls, triangles…)
     perfFlags({})                  — back to normal
   The flags live in localStorage (`code3-perf`; WE passes no URL parameters); ?gputime=1 does the same in a browser. ---- */
const PERF = { recs: [], gpuMs: 0, tsT: 0,
  flags: (() => { try { return JSON.parse(localStorage.getItem('code3-perf') || '{}') || {}; } catch (e) { return {}; } })(),
  sample(ms, cpu) {   // into every report running (each perfReport() call has its own record)
    const i = renderer.info.render;
    for (const r of this.recs) {
      if (r.last) r.frame.push(ms - r.last); r.last = ms;
      r.cpu.push(cpu); r.calls.push(i.drawCalls); r.tris.push(i.triangles); if (this.timing) r.gpu.push(this.gpuMs);
    }
  }
};
// GPU timing only when asked (timestamp queries: WebGPU's, or EXT_disjoint_timer_query_webgl2 on the WebGL 2 backend)
PERF.timing = QS.get('gputime') === '1' || PERF.flags.gputime === true;
function perfFlags(f) { try { localStorage.setItem('code3-perf', JSON.stringify(f || {})); } catch (e) { return 'localStorage unavailable'; } return 'saved — reload to apply: ' + JSON.stringify(f || {}); }
function perfReport(sec = 30) {
  const r = { frame: [], cpu: [], gpu: [], calls: [], tris: [], last: 0, T0: T, t0: performance.now() }; PERF.recs.push(r);
  console.log(`perfReport: measuring ${sec} s…`);
  return new Promise(res => setTimeout(() => {
    PERF.recs.splice(PERF.recs.indexOf(r), 1);
    const avg = a => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : null;
    const p95 = a => a.length ? +[...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)].toFixed(2) : null;
    const mx = a => a.length ? +Math.max(...a).toFixed(1) : null;
    const out = {
      three: 'r' + THREE.REVISION, backend: GPU.webgpu ? 'WebGPU' : 'WebGL 2', gpu: (() => { try {
        const b = renderer.backend, gl = b.gl; if (gl) { const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : null; }
        const i = b.device && b.device.adapterInfo; return i ? [i.vendor, i.architecture, i.description].filter(Boolean).join(' ') : null; } catch (e) { return null; } })(),
      shadows: CFG.shadows, fpsLimit, size: `${renderer.domElement.width}x${renderer.domElement.height}`, pixelRatio: renderer.getPixelRatio(),
      night: +ENV.night.toFixed(2), wet: +ENV.wet.toFixed(2), load: +LOAD.level.toFixed(2), calls: DISPATCH.calls.filter(c => c.status !== 'closed').length,
      cars: CIVS.filter(c => c.on).length, people: PEDS.n, glow: GLOW.used, frames: r.cpu.length,
      // simulated seconds per real second: 1 at any frame rate (below 1 only when frames take over 0.25 s, or paused)
      simRate: +((T - r.T0) / Math.max(1e-3, (performance.now() - r.t0) / 1000)).toFixed(3), fps: r.frame.length ? +(1000 / avg(r.frame)).toFixed(1) : 0,
      frameMs: avg(r.frame), frameMsP95: p95(r.frame), frameMsMax: mx(r.frame),
      hitches: r.frame.filter(t => t > 33.4).length,   // frames longer than two vsyncs: visible stutter
      cpuMs: avg(r.cpu), cpuMsP95: p95(r.cpu), cpuMsMax: mx(r.cpu),   // (the steps and the render call — the CPU side of a frame)
      gpuMs: PERF.timing ? avg(r.gpu) : 'perfFlags({ gputime: true }) + reload',
      drawCalls: avg(r.calls), triangles: Math.round(avg(r.tris) || 0),
      programs: renderer.info.memory.programs, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures
    };
    console.log('perfReport ' + JSON.stringify(out)); res(out);
  }, sec * 1000));
}
/* The sun's shadow camera covers just the visible ground (the light-space bounds of the screen corners at ground level) */
const _shc = new V3(), _shi = new THREE.Matrix4(), SCREEN_CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
function fitShadow() {
  const sc = sunLight.shadow.camera;
  camera.updateMatrixWorld();
  _shi.lookAt(sunLight.position, sunLight.target.position, sc.up).setPosition(sunLight.position).invert();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const c of SCREEN_CORNERS) {
    VIEW.groundAt(c[0], c[1], 0, _shc).applyMatrix4(_shi);
    x0 = Math.min(x0, _shc.x); x1 = Math.max(x1, _shc.x); y0 = Math.min(y0, _shc.y); y1 = Math.max(y1, _shc.y);
  }
  const m = 14;   // buildings and trees just off the screen edge
  if (Math.abs(sc.left - (x0 - m)) + Math.abs(sc.right - (x1 + m)) + Math.abs(sc.bottom - (y0 - m)) + Math.abs(sc.top - (y1 + m)) < 0.5) return;
  sc.left = x0 - m; sc.right = x1 + m; sc.bottom = y0 - m; sc.top = y1 + m; sc.updateProjectionMatrix();
}
const TIME_SCALE = Math.max(1, Math.round(parseFloat(QS.get('ts') || '1')));
/* start-up splash: covers the first seconds, when settings / WE properties may rebuild things */
let splash = document.getElementById('splash');
function step(dt) {
  T += dt;
  TEMPO.update(dt);   // (first: a beat due now reaches the light bars this step)
  if (splash && T > 3.2) { const s = splash; splash = null; s.classList.add('off'); setTimeout(() => s.remove(), 700); }
  if (CFG.camRotate) { camAz += CFG.camDir * CFG.camSpeed * DEG * dt; updateCameraPose(); }
  CITY.update(dt);
  for (const u of UNITS) u.update(dt);
  for (const h of HELIS) h.update(dt);
  VISITS.update(dt);
  DRILLS.update(dt);
  WEATHER.update(dt);
  TRAFFIC.update(dt);   // (after the units: they decide who gives way)
  PEDS.update(dt);
  DISPATCH.update(dt);
  RADIO.update(dt);
  LOAD.update(dt);
  PERSIST.update(dt);
  FX.tracers.update(dt);
  FX.flash.update(dt);
  FX.smoke.update(dt, ENV.smokeTint, camera);
  FX.fire.update(dt);
  FX.water.update(dt, null, camera);
  SCENES.update(dt);
  FX.scorch.update(dt);
  GLOW.boost = 0.6 + ENV.night * 0.8; FX.lights.update(dt, GLOW.boost);
  TERRAIN.update(dt);
  updateLights();
  musicLights();
  GLOW.update();   // (after every emitter of this step)
  LIGHTNING.update();

  envTimer -= dt; if (envTimer <= 0) { envTimer = 2; updateEnvironment(); TRAFFIC.tidy(); }
  else if (WEATHER.settling && (envSettle -= dt) <= 0) { envSettle = 0.25; updateEnvironment(); }   // (the weather changing: the light follows it smoothly)
  uiTimer -= dt; if (uiTimer <= 0) { uiTimer = 0.25; updateUI(); TERM.update(); }
  meterTimer -= dt; if (meterTimer <= 0) { meterTimer = 0.05; updateMeter(); beatUI(); }
}

init();
