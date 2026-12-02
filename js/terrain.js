'use strict';
/* ===== Terrain: the ground around the town and its vegetation, by season (SEASONS / seasonNow in core.js) =====
   One big plane with a tiled canvas texture (grass / sand / snow speckles) and large-scale vertex-colour patches;
   vegetation is an InstancedMesh per kind and sector (VEG_CELL): trees out of the view are culled whole, also from the
   shadow pass (one mesh for all 820 trees drew them all for the ~20 on screen).
   A season change rebuilds the texture and the vegetation (disposed, never leaked) and recolours the roofs (seasonMats).
   Where trees may grow is the town's business: CITY.vegAt(x, z) → 0 (never) .. 1 (open country).
   Weather: snowfall in winter, falling leaves in autumn — a points pool around the screen centre.          */
const VEG_CELL = 240;   // vegetation sectors, m: one InstancedMesh per kind and sector, culled by its own bounding sphere
const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _ts = new V3(), _tp = new V3(), _tc = new THREE.Color();
/* cheap value noise for patches and forest clumps (deterministic for a seed) */
function vnoise(x, z, seed) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(h(xi, zi), h(xi + 1, zi), u), lerp(h(xi, zi + 1), h(xi + 1, zi + 1), u), v);
}
/* a geometry from parts with per-vertex colours (one InstancedMesh per vegetation kind) */
function vegGeometry(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, hex, x, y, z, sx, sy, sz] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo; g.scale(sx || 1, sy || 1, sz || 1); g.translate(x || 0, y || 0, z || 0); g.computeVertexNormals();
    c.setHex(hex);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    g.dispose(); if (g !== geo) geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const VEG_MAT = sharedMat(0xffffff, { vertexColors: true });
/* vegetation kinds: geometry (built per season), how many, size range, where (forest clumps or scattered), tint list */
function vegKinds(season) {
  const S = SEASONS[season], ico = (r, d) => new THREE.IcosahedronGeometry(r, d || 0), cone = (r, h, s) => new THREE.ConeGeometry(r, h, s || 6), cy = (a, b, h, s) => new THREE.CylinderGeometry(a, b, h, s || 5);
  if (S.veg === 'fir') return [
    { geo: vegGeometry([[cy(0.12, 0.16, 0.8), 0x4a3a2a, 0, 0.4, 0], [cone(1.0, 1.6, 7), 0x1f3d2a, 0, 1.4, 0], [cone(0.8, 1.3, 7), 0x24452f, 0, 2.2, 0], [cone(0.55, 1.1, 7), 0x2a4d34, 0, 2.95, 0],
      [cone(0.86, 0.5, 7), 0xf2f6fa, 0, 1.78, 0], [cone(0.66, 0.42, 7), 0xf2f6fa, 0, 2.5, 0], [cone(0.42, 0.45, 7), 0xf6f8fb, 0, 3.32, 0]]), n: 900, size: [0.8, 1.6], clump: 0.42, tint: [0xffffff, 0xe8f0e8, 0xf4f4ec] },
    { geo: vegGeometry([[cy(0.06, 0.09, 1.6, 4), 0x8a8478, 0, 0.8, 0], [ico(0.5), 0x9a9488, 0, 1.6, 0, 1, 1.3, 1]]), n: 160, size: [0.7, 1.2], clump: 0.6, tint: [0xffffff, 0xdddddd] },   // bare birch
    { geo: vegGeometry([[ico(0.6), 0xf0f4f8, 0, 0.15, 0, 1.4, 0.45, 1.1]]), n: 260, size: [0.6, 1.8], clump: 0, tint: [0xffffff, 0xe6eef6] }                                        // snow drifts
  ];
  // spring / summer / autumn: deciduous trees (crown tint from the season's leaf colours), bushes, a few firs
  return [
    { geo: vegGeometry([[cy(0.12, 0.17, 1.4), 0x5a4632, 0, 0.7, 0], [ico(0.95, 1), 0xffffff, 0, 1.9, 0, 1, 0.9, 1], [ico(0.6, 1), 0xffffff, 0.45, 2.35, 0.2]]), n: 820, size: [0.8, 1.6], clump: 0.42, tint: S.leaf, leafy: true },
    { geo: vegGeometry([[ico(0.55, 1), 0xffffff, 0, 0.4, 0, 1.2, 0.8, 1]]), n: 360, size: [0.6, 1.3], clump: 0.2, tint: S.leaf, leafy: true },
    { geo: vegGeometry([[cy(0.1, 0.14, 0.7), 0x4a3a2a, 0, 0.35, 0], [cone(0.9, 1.5, 7), 0x2a4a30, 0, 1.3, 0], [cone(0.65, 1.2, 7), 0x2e5236, 0, 2.1, 0]]), n: 160, size: [0.9, 1.5], clump: 0.55, tint: [0xffffff, 0xe0f0e0] }
  ];
}
/* the leafy part of a deciduous geometry is white in the vertex colours: only it takes the tint; trunks stay brown —
   done by tinting per instance and letting the trunk colour be dark enough not to show the tint much */

const TERRAIN = {
  season: null, ground: null, veg: [], tex: null, weather: null,
  /* build or rebuild for a season */
  build(season) {
    this.season = season;
    const S = SEASONS[season];
    if (!this.ground) {
      let geo = new THREE.PlaneGeometry(1200, 1200, 120, 120); geo.rotateX(-Math.PI / 2);
      geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
      this.ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }));
      this.ground.receiveShadow = true; this.ground.position.y = -0.02; scene.add(this.ground);
    }
    // large-scale patches: darker / lighter areas
    const pos = this.ground.geometry.attributes.position, col = this.ground.geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), n = vnoise(x / 38, z / 38, 3) * 0.6 + vnoise(x / 11, z / 11, 7) * 0.4;
      const k = 0.82 + n * 0.32;
      col.setXYZ(i, k, k, k);
    }
    col.needsUpdate = true;
    if (this.tex) this.tex.dispose();
    this.tex = this.groundTex(S); this.ground.material.map = this.tex; this.ground.material.needsUpdate = true;
    seasonMats(season);
    this.buildVeg(season);
    this.buildWeather(season);
  },
  groundTex(S) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); g.fillStyle = '#' + S.ground.toString(16).padStart(6, '0'); g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = '#' + pick(S.grass).toString(16).padStart(6, '0'); g.globalAlpha = rand(0.25, 0.75);
      const x = rand(0, 256), y = rand(0, 256), w = rand(1, 4), h = rand(1, S.veg === 'leaf' ? 5 : 3);
      g.fillRect(x, y, w, h); if (x + w > 256) g.fillRect(x - 256, y, w, h); if (y + h > 256) g.fillRect(x, y - 256, w, h);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(110, 110); t.anisotropy = 4;
    return t;
  },
  buildVeg(season) {
    for (const v of this.veg) { scene.remove(v); v.geometry.dispose(); v.dispose(); }   // the mesh too: its instance buffers (the shared attributes go with the first)
    this.veg = [];
    let seed = { spring: 11, summer: 23, autumn: 37, winter: 41 }[season];
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };   // same layout every rebuild
    for (const K of vegKinds(season)) {
      const cells = new Map();   // sector → [{ m, c, x, z, s }]
      let n = 0, tries = 0;
      while (n < K.n && tries++ < K.n * 30) {
        const r = Math.pow(rnd(), 0.7) * 420, a = rnd() * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r;
        const k = CITY.vegAt(x, z); if (k <= 0 || rnd() > k) continue;                      // the town: yards and parks only
        if (K.clump && k >= 1 && vnoise(x / 70, z / 70, 5 + K.n) < K.clump && rnd() > 0.08) continue;   // forests in clumps out of town
        const s = lerp(K.size[0], K.size[1], rnd()) * VEG_SCALE;
        _tq.setFromAxisAngle(WUP_T, rnd() * TAU); _ts.set(s, s * lerp(0.85, 1.2, rnd()), s);
        const key = Math.floor(x / VEG_CELL) + ',' + Math.floor(z / VEG_CELL), list = cells.get(key) || cells.set(key, []).get(key);
        list.push({ m: _tm.compose(_tp.set(x, 0, z), _tq, _ts).clone(), c: K.tint[Math.floor(rnd() * K.tint.length)], x, z, s });
        n++;
      }
      // a mesh per sector: its own geometry object (the kind's attributes shared: one GPU buffer) with the sector's sphere
      for (const list of cells.values()) {
        const g = new THREE.BufferGeometry(); for (const k in K.geo.attributes) g.setAttribute(k, K.geo.attributes[k]);
        let cx = 0, cz = 0, r = 0; for (const e of list) { cx += e.x / list.length; cz += e.z / list.length; }
        for (const e of list) r = Math.max(r, Math.hypot(e.x - cx, e.z - cz) + e.s * 4);
        g.boundingSphere = new THREE.Sphere(new V3(cx, 1.5, cz), r);
        const inst = new THREE.InstancedMesh(g, VEG_MAT, list.length);
        list.forEach((e, i) => { inst.setMatrixAt(i, e.m); inst.setColorAt(i, _tc.setHex(e.c)); });
        inst.frustumCulled = true;   // (InstancedMesh turns it off: its geometry's sphere is not the instances' — here it is)
        inst.castShadow = true; inst.receiveShadow = true; inst.instanceColor.needsUpdate = true;
        scene.add(inst); this.veg.push(inst);
      }
    }
  },
  /* snowflakes / leaves: a pool of points falling through a box around the screen centre; spawn by time, not by frame */
  buildWeather(season) {
    const kind = season === 'winter' ? 'snow' : season === 'autumn' ? 'leaves' : null;
    if (!this.weather) {
      const n = 5600;   // (room for the heaviest snowfall: ~690 flakes/s in a blizzard, ~8 s in the air)
      const aPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage), aCol = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const pts = pointSprites(aPos, aCol, { size: 3, map: TEX.soft, blending: THREE.NormalBlending, fog: true, opacity: 0.9 }); pts.renderOrder = 2; scene.add(pts);   // (point sprites, models.js)
      pts.aPos = aPos; pts.aCol = aCol;
      this.weather = { pts, n, v: new Float32Array(n * 3), life: new Float32Array(n), ph: new Float32Array(n), next: 0, acc: 0, kind: null };
    }
    const w = this.weather; w.kind = kind; w.life.fill(0);
    const bl = kind === 'snow' ? THREE.AdditiveBlending : THREE.NormalBlending; w.pts.material.size = kind === 'leaves' ? 4 : 3; if (w.pts.material.blending !== bl) { w.pts.material.blending = bl; w.pts.material.needsUpdate = true; }
    w.pts.visible = !!kind;
  },
  update(dt) {
    const w = this.weather; if (!w) return;
    const on = w.kind && CFG.weather; w.pts.visible = !!on;
    if (!on) return;
    const P = w.pts.aPos.array, C = w.pts.aCol.array, snow = w.kind === 'snow';
    w.acc += dt * (snow ? 115 * (1 + 2 * WEATHER.rain) * (1 + WEATHER.storm) : 26);   // (heavier in the winter's "rain", twice that in a blizzard)
    while (w.acc > 1) {
      w.acc--; const i = w.next; w.next = (w.next + 1) % w.n;
      const p = VIEW.groundAt(rand(-1.15, 1.15), rand(-1.2, 1.3), 0);
      P[i * 3] = p.x + rand(-20, 20); P[i * 3 + 1] = rand(35, 75); P[i * 3 + 2] = p.z + rand(-20, 20);
      const wk = snow ? 2 + 7 * WEATHER.storm * WEATHER.gust : 3.5 + 4 * WEATHER.storm;   // (a blizzard: driven by the wind)
      w.v[i * 3] = WIND.x * wk; w.v[i * 3 + 1] = snow ? -rand(5.5, 8.5) : -rand(3, 5); w.v[i * 3 + 2] = WIND.z * wk;
      w.life[i] = 1; w.ph[i] = rand(0, TAU);
      const c = snow ? _tc.setRGB(0.8, 0.82, 0.86) : _tc.setHex(pick(SEASONS.autumn.leaf));
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    }
    for (let i = 0; i < w.n; i++) {
      if (w.life[i] <= 0) { P[i * 3 + 1] = -50; continue; }
      const sway = Math.sin(T * (snow ? 1.3 : 2.4) + w.ph[i]) * (snow ? 1.5 : 4);
      P[i * 3] += (w.v[i * 3] + sway) * dt; P[i * 3 + 1] += w.v[i * 3 + 1] * dt; P[i * 3 + 2] += (w.v[i * 3 + 2] + sway * 0.5) * dt;
      if (P[i * 3 + 1] < 0.05) w.life[i] = 0;
    }
    w.pts.aPos.needsUpdate = true; w.pts.aCol.needsUpdate = true;
    if (snow) w.pts.material.opacity = lerp(0.55, 0.9, ENV.night);
  }
};
const WUP_T = new V3(0, 1, 0), VEG_SCALE = 3.2;   // the vegetation was made for 1 unit = 10 m (Forward Air Base); here 1 unit = 1 m

/* ===== Weather: clear, rain, fog or a thunderstorm (property `sky`; 'auto': it changes every 15–40 min — mostly clear,
   rain now and then, fog only in the morning, a storm now and then in the afternoon (8–20 min, then rain); in winter the
   rain is snow: the snowfall thickens, and a storm is a blizzard — twice the snow, the wind, no lightning).
   WEATHER.rain / .fog / .storm ease 0 … 1 over a minute or so; main.js dims the light, greys the sky, closes the fog in
   and wets the roads (the light pools and the beams brighter); the dispatcher has more crashes in the rain. The rain:
   streaks falling round the screen centre — one LineSegments, a fixed pool of drops, as many drawn as the rain is heavy
   (more and slanting in the gusts in a storm). Lightning (`flash`, 0 … 1): 2–4 pulses within ~0.4 s every 6–35 s —
   main.js brightens the sky light and the fog with it (no new light); the bolt is one LineSegments built here, near
   the top of the screen (or over a house it strikes), drawn only while it flashes. ===== */
const RAIN_N = 2400, RAIN_BASE = 1600, WET_BARS = 32, _wv = new V3(), _wm = new THREE.Matrix4(), _wc = new THREE.Color(), _ws = new V3(), _wp = new V3();
const WET_D = new V3(), _wq = new THREE.Quaternion();   // (a reflection runs toward the camera, down the screen: WEATHER.aimWet)
const WEATHER = {
  kind: 'clear', rain: 0, fog: 0, storm: 0, after: null, timer: rand(300, 1200), mesh: null, drops: null, film: null, lamps: null, bars: null, gloss: false,
  flash: 0, pulses: [], boltT: rand(6, 20), bolt: null, boltAt: null, struck: false, settling: false, gust: 0, alerted: false,
  get blizzard() { return TERRAIN.season === 'winter'; },
  /* the helicopters stay on the ground in a storm (no new flights: one up finishes its call and comes home) */
  get grounded() { return this.storm > 0.5; },
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(RAIN_N * 6), 3));
    const m = new THREE.LineBasicMaterial({ color: 0xd4e0ee, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.mesh = new THREE.LineSegments(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; scene.add(this.mesh);
    this.drops = new Float32Array(RAIN_N * 3); this.started = new Uint8Array(RAIN_N);
    // the wet road: a dark film over the asphalt (the avenues broken at the streets: two layers would darken a crossing twice)
    const v = [], E = L_.ext, hw = ROAD_W / 2, y = 0.016, q = (x0, z0, x1, z1) => v.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
    for (const s of L_.streets) q(-E, s.z - hw, E, s.z + hw);
    const bs = [-E, ...L_.streets.map(s => s.z).sort((a, b) => a - b), E];
    for (const a of L_.avenues) for (let i = 0; i + 1 < bs.length; i++) q(a.x - hw, i ? bs[i] + hw : -E, a.x + hw, i + 2 < bs.length ? bs[i + 1] - hw : E);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this.film = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0x06090e, transparent: true, opacity: 0, depthWrite: false }));
    this.film.frustumCulled = false; this.film.renderOrder = -1; this.film.visible = false; scene.add(this.film);
    // the reflections: long soft smears toward the camera — the street lights' (static) and the light bars' (red / blue with their flash)
    const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
    const smear = c => new THREE.MeshBasicMaterial({ map: TEX.soft, color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.lamps = new THREE.InstancedMesh(sg, smear(0xffb870), CITY.pools.length);
    this.bars = new THREE.InstancedMesh(sg, smear(0xffffff), WET_BARS); this.bars.count = 0; this.bars.setColorAt(0, _wc.setHex(0xffffff));
    for (const o of [this.lamps, this.bars]) { o.frustumCulled = false; o.renderOrder = 1; o.visible = false; scene.add(o); }
    // the bolt: a jagged channel from y 0 to 1 (scaled to its height) with a few forks, three strands side by side (1 px lines)
    const bv = [], seg = (a, b) => bv.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    const r = () => Math.random() - 0.5, chan = (p, n, dy, wob) => { const pts = [p]; for (let i = 0; i < n; i++) { const q = pts[pts.length - 1]; pts.push([q[0] + r() * wob, q[1] - dy, q[2] + r() * wob]); } return pts; };
    const main = chan([0, 1, 0], 26, 1 / 26, 0.09);
    for (const d of [[0, 0], [0.006, 0], [0, 0.006]]) for (let i = 0; i + 1 < main.length; i++) seg([main[i][0] + d[0], main[i][1], main[i][2] + d[1]], [main[i + 1][0] + d[0], main[i + 1][1], main[i + 1][2] + d[1]]);
    for (const k of [5, 9, 14, 18]) { const f = chan(main[k], 4 + (k % 3) * 2, 0.025, 0.12); for (let i = 0; i + 1 < f.length; i++) seg(f[i], f[i + 1]); }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bv, 3));
    this.bolt = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: new THREE.Color(2.6, 2.7, 3.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.bolt.frustumCulled = false; this.bolt.renderOrder = 8; this.bolt.visible = false; scene.add(this.bolt);
  },
  /* WebGPU (clustered lights, main.js): the film turns glossy — the light bars, lamps and fires shine on the wet road */
  glossy() {
    const f = this.film, g = f.geometry, n = g.attributes.position.count;
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    f.material.dispose(); f.material = new THREE.MeshPhongMaterial({ color: 0x06090e, specular: 0x000000, shininess: 40, transparent: true, opacity: 0, depthWrite: false });
    this.gloss = true;
  },
  roll() {
    const h = getNow().getHours(), r = Math.random();
    if (!this.blizzard && r < (h >= 13 && h < 21 ? 0.09 : 0.03)) return 'storm';   // (~6 % of the rolls, mostly in the afternoon; not in winter)
    return r < 0.24 ? 'rain' : r < 0.38 && h >= 4 && h < 11 ? 'fog' : 'clear';
  },
  /* the reflections run toward the camera: aimed again whenever it has turned (property camerarotate) */
  aimWet() {
    this.az = camAz; WET_D.set(Math.cos(camAz), 0, Math.sin(camAz)); _wq.setFromAxisAngle(WUP_T, -camAz);
    CITY.pools.forEach(([x, z], i) => this.lamps.setMatrixAt(i, _wm.compose(_wp.set(x + WET_D.x * 6, 0.058, z + WET_D.z * 6), _wq, _ws.set(12, 1, 3.4))));
    this.lamps.instanceMatrix.needsUpdate = true;
  },
  wetRoads() {
    const w = ENV.wet, on = w > 0.02, B = this.bars;
    this.film.visible = this.lamps.visible = B.visible = on; if (!on) return;
    if (this.az !== camAz) this.aimWet();
    this.film.material.opacity = 0.42 * w; if (this.gloss) this.film.material.specular.setScalar(2.2 * w * lerp(0.15, 1, ENV.night));   // (the sun's highlight would be one sheet: kept down by day)
    this.lamps.material.opacity = 0.42 * w * ENV.lightsOn;
    B.material.opacity = 0.6 * w * lerp(0.45, 1, ENV.night);
    let n = 0;
    for (const u of MOVERS) if (u.lastFlash >= 0 && u.model.bars.length && u.model.group.visible && n < WET_BARS) {
      B.setMatrixAt(n, _wm.compose(_wp.set(u.pos.x + Math.cos(u.yaw) * u.barX + WET_D.x * 5, 0.06, u.pos.z + Math.sin(u.yaw) * u.barX + WET_D.z * 5), _wq, _ws.set(14, 1, 5.5)));   // (under its roof bar)
      const seg = u.model.bars.find(b => b.ph === u.lastFlash);   // (the colour of its lit side: blue only on a police bar)
      B.setColorAt(n++, _wc.setHex(seg && seg.col === 'b' ? 0x2a58ff : 0xff2a20));
    }
    B.count = n; B.instanceMatrix.needsUpdate = true; B.instanceColor.needsUpdate = true;
  },
  /* lightning: a bolt every 6–35 s while the storm is up (not a blizzard): 2–4 pulses within ~0.4 s; the first strong one
     may strike a house on the screen (at most once a storm, ~30 %): a fire called in (DISPATCH.lightning) */
  lightning(dt, winter) {
    const B = this.bolt;
    if (this.storm > 0.5 && !winter && (this.boltT -= dt) <= 0) {
      this.boltT = rand(6, 35); const k = this.storm * rand(0.6, 1), n = 2 + Math.floor(Math.random() * 3);
      this.pulses = []; for (let i = 0, t = 0; i < n; i++, t += rand(0.07, 0.14)) this.pulses.push({ t: T + t, a: k * (i ? rand(0.4, 0.9) : 1) });
      let at = null;
      if (!this.struck && Math.random() < 0.3 && CFG.calls > 0) { const h = DISPATCH.lightning(); if (h) { this.struck = true; at = _wp.set(h.x, h.h || 7, h.z); } }
      if (!at) at = VIEW.groundAt(rand(-0.85, 0.85), rand(0.55, 0.9), 0, _wp);
      const H = at.y > 0 ? 160 : 220; B.position.set(at.x, at.y, at.z); B.scale.set(rand(14, 22), H, rand(14, 22)); B.rotation.y = rand(0, TAU); this.boltAt = at.y > 0 ? { x: at.x, z: at.z } : null;
    }
    let f = 0; for (const p of this.pulses) if (T >= p.t) f = Math.max(f, p.a * Math.exp(-(T - p.t) / 0.06));
    if (this.pulses.length && T > this.pulses[this.pulses.length - 1].t + 0.5) this.pulses = [];
    this.flash = f < 0.01 ? 0 : f;
    B.visible = this.flash > 0.12; if (B.visible) B.material.opacity = Math.min(1, this.flash * 1.4);
  },
  update(dt) {
    if (!this.mesh) this.build();
    if (CFG.sky !== 'auto') { this.kind = CFG.sky; this.after = null; }
    else if ((this.timer -= dt) <= 0) {
      if (this.after) { this.kind = this.after; this.after = null; this.timer = rand(600, 1500); }   // (after a storm: rain)
      else { this.kind = this.roll(); this.timer = this.kind === 'storm' ? rand(480, 1200) : rand(900, 2400); if (this.kind === 'storm') this.after = 'rain'; }
    }
    const winter = this.blizzard, r0 = this.rain, f0 = this.fog, s0 = this.storm;
    this.rain += clamp((this.kind === 'rain' || this.kind === 'storm' ? 1 : 0) - this.rain, -dt / 60, dt / 60);
    this.fog += clamp((this.kind === 'fog' ? 1 : 0) - this.fog, -dt / 90, dt / 90);
    this.storm += clamp((this.kind === 'storm' ? 1 : 0) - this.storm, -dt / 60, dt / 60);
    this.settling = this.rain !== r0 || this.fog !== f0 || this.storm !== s0;   // (main.js: the light followed every 0.25 s meanwhile)
    if (this.storm > 0.3 && !this.alerted) { this.alerted = true; this.struck = false; DISPATCH.wxAlert(this.storm > 0 && winter, this.kind === 'storm' && CFG.sky === 'auto' ? this.timer : null); }
    else if (this.storm < 0.05) this.alerted = false;
    this.gust = 0.55 + 0.45 * Math.sin(T * 0.37) * Math.sin(T * 0.11 + 1.3);   // (slow gusts)
    this.lightning(dt, winter);
    this.wetRoads();
    const k = winter ? 0 : this.rain, n = Math.round(lerp(RAIN_BASE, RAIN_N, this.storm) * k), M = this.mesh;
    M.visible = n > 0; if (!n) return;
    M.material.opacity = lerp(0.55, 0.6, ENV.night) * Math.min(1, k * 1.5) * (1 + 0.25 * this.storm);
    const P = M.geometry.attributes.position.array, D = this.drops, c = CAM_TGT, half = VIEW_H * 100 / CFG.zoom * 1.6;
    const wk = 2.5 + 7 * this.storm * this.gust, vx = WIND.x * wk, vz = WIND.z * wk, vy = -26 - 6 * this.storm;   // (slanting in the gusts)
    for (let i = 0; i < n; i++) {
      let x = D[i * 3], y = D[i * 3 + 1], z = D[i * 3 + 2];
      if (!this.started[i] || y < 0 || Math.abs(x - c.x) > half || Math.abs(z - c.z) > half) {   // (a new drop somewhere over the screen)
        x = c.x + rand(-half, half); z = c.z + rand(-half, half); y = this.started[i] ? rand(40, 60) : rand(0, 60); this.started[i] = 1;
      }
      x += vx * dt; y += vy * dt; z += vz * dt; D[i * 3] = x; D[i * 3 + 1] = y; D[i * 3 + 2] = z;
      _wv.set(vx, vy, vz).multiplyScalar(0.045);   // (a streak ~1.2 m long, along its fall)
      P[i * 6] = x; P[i * 6 + 1] = y; P[i * 6 + 2] = z; P[i * 6 + 3] = x - _wv.x; P[i * 6 + 4] = y - _wv.y; P[i * 6 + 5] = z - _wv.z;
    }
    M.geometry.setDrawRange(0, n * 2); M.geometry.attributes.position.needsUpdate = true;
  }
};
