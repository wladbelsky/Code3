'use strict';
/* ===== Pedestrians (a concept): people walking the town's sidewalks =====
   The figure: seven boxes (two legs, torso, two arms, head, hair) — all the figures are ONE InstancedMesh of a unit box
   (7 instances each, a colour per instance), their matrices written straight into the instance buffer every step: legs
   and arms swing with the distance walked, the body dips at full stride, joggers lean. No object is built after init.
   The walks: a graph of the sidewalk corners (four at every crossing, 6 m off both centre lines); edges are the
   sidewalks between neighbouring crossings and the crosswalks. A figure walks an edge on the right-hand side of it,
   picks the next one at the corner (not back the way it came; the town's centre a little likelier).
   Rules — the pedestrians' side only, vehicles know nothing of them (yet):
   - stepping off the curb (`canCross`): at the signals only on the green of the traffic alongside, with time to get
     over; anywhere, only when no vehicle's way comes over the crosswalk before it is across (cars that still have to
     stop at their stop sign take longer; cars held by the red don't count) and no unit with lights is coming near;
   - on the way (`zone`): it stops short of a moving vehicle's path (the next metres of its Way) and of a unit about
     to pull out of its bay, hurries on if it is in that path itself, runs if the light turned red on it; round a
     vehicle standing half on the sidewalk it goes by on the building side; shut in for long, it turns back.
   Their own random numbers (PEDS.rnd; Math.random swapped while building): the vehicles' seeded runs stay as they were.
   How many: CFG.peds by day, fewer at night, in the rain and in winter; they come and go off the screen only.        */
const PED_MAX = 160, PED_V = [1.15, 1.6], PED_RUN = 3.0, PED_PARTS = 7;
const PED_SHIRT = [0xc8483c, 0x3c6cb4, 0xe0b040, 0x3a8a5a, 0xe8e4dc, 0x2c2e34, 0x8a4a9a, 0xe07a30, 0x5aa0b8, 0x9a3a4a, 0xd0d4dc, 0x586878];
const PED_LEGS = [0x2a3040, 0x3a4a6a, 0x4a4238, 0x1e1e22, 0x6a6a70, 0x8a7a5a, 0x30405a];
const PED_SKIN = [0xf0c8a0, 0xe0b088, 0xc89468, 0xa87850, 0x7a5236, 0x5a3c28];
const PED_HAIR = [0x1a1410, 0x3a2a1a, 0x6a4a2a, 0xb89858, 0x8a8a8a, 0xa03a1e, 0x24364e, 0xb03030];   // (the last two: caps)
function pedRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const _pv = new THREE.Vector3();

const PEDS = {
  mesh: null, list: [], n: 0, max: 0, nodes: [], edges: [], rnd: null, veh: [], manT: 0,
  r(a, b) { return a + this.rnd() * (b - a); },
  pick(l) { return l[Math.floor(this.rnd() * l.length)]; },
  /* how many are about: by the hour, the weather and the season */
  wanted() {
    const d = getNow(), h = d.getHours() + d.getMinutes() / 60;
    const k = h < 5 ? 0.06 : h < 8 ? lerp(0.06, 1, (h - 5) / 3) : h < 19 ? 1 : lerp(1, 0.1, (h - 19) / 5);
    return Math.min(this.max, Math.round(Math.max(0, CFG.peds) * k * (1 - 0.55 * WEATHER.rain) * (seasonNow() === 'winter' ? 0.75 : 1)));
  },
  build() {
    const q = new URLSearchParams(location.search), sys = Math.random;
    this.rnd = pedRng(q.has('pseed') ? parseInt(q.get('pseed'), 10) : (Date.now() ^ 0x9e3779b9));
    Math.random = this.rnd;   // (three.js makes its UUIDs from it: the seeded runs must not see these)
    try {
      this.max = Math.max(PED_MAX, Math.round(CFG.peds) || 0);
      this.graph();
      const mat = sharedMat(0xffffff), mesh = this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, this.max * PED_PARTS);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.castShadow = true; mesh.frustumCulled = false;
      const c = new THREE.Color(), A = mesh.instanceMatrix.array; A.fill(0);
      for (let i = 0; i < this.max; i++) {
        const shirt = this.pick(PED_SHIRT), skin = this.pick(PED_SKIN), cols = [0, 0, shirt, 0, 0, skin, this.pick(PED_HAIR)];
        cols[0] = cols[1] = this.pick(PED_LEGS); cols[3] = cols[4] = this.rnd() < 0.45 ? skin : shirt;   // (short sleeves or long)
        for (let k = 0; k < PED_PARTS; k++) { mesh.setColorAt(i * PED_PARTS + k, c.setHex(cols[k])); A[(i * PED_PARTS + k) * 16 + 15] = 1; }
        const jog = this.rnd() < 0.07;
        this.list.push({ i, e: null, s: 0, o: 0, lat: this.r(0.25, 1.0), v0: jog ? this.r(2.6, 3.2) : this.r(...PED_V), jog, v: 0, x: 0, z: 0, yaw: 0, ph: this.r(0, TAU), amp: 0, h: this.r(0.9, 1.07),
          st: 'walk', nx: null, t: 0, pat: 0, chk: 0, det: 0, blk: 0, near: [], nearT: this.r(0, 0.4) });
      }
      scene.add(mesh);
      this.n = this.wanted(); for (let i = 0; i < this.n; i++) this.place(this.list[i], true);
      mesh.count = this.n * PED_PARTS; for (let i = 0; i < this.n; i++) this.pose(this.list[i]);
    } finally { Math.random = sys; }
  },
  /* the corners and the edges between them: { a, b, kind: 'walk' | 'cross', len, dx, dz (along), ox, oz (away from the road it runs
     beside: the building side), rs (the right-hand side's sign on that axis) }; a crosswalk also: sig, go (the traffic alongside),
     cx, cz (its middle), kx, kz (the crossing's centre) */
  graph() {
    const L = CITY_LAYOUT, ax = L.avenues.map(a => a.x).sort((a, b) => a - b), sz = L.streets.map(s => s.z).sort((a, b) => a - b), W = ROAD_W / 2 + WALK_W / 2;
    const id = (i, j, qx, qz) => (i * sz.length + j) * 4 + (qx > 0 ? 2 : 0) + (qz > 0 ? 1 : 0), N = this.nodes, Q = [-1, 1];
    for (let i = 0; i < ax.length; i++) for (let j = 0; j < sz.length; j++) for (const qx of Q) for (const qz of Q) N[id(i, j, qx, qz)] = { x: ax[i] + qx * W, z: sz[j] + qz * W, out: [] };
    const edge = (a, b, kind, ox, oz, o) => {
      const A = N[a], B = N[b], len = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
      const e = Object.assign({ a: A, b: B, kind, len, dx, dz, ox, oz, rs: -dz * ox + dx * oz, w: Math.exp(-Math.hypot(B.x, B.z) / 160) }, o); A.out.push(e); this.edges.push(e);
    };
    for (let i = 0; i < ax.length; i++) for (let j = 0; j < sz.length; j++) for (const qx of Q) for (const qz of Q) {
      const n = id(i, j, qx, qz), sig = L.signals.some(s => s[0] === ax[i] && s[1] === sz[j]), k = { sig, kx: ax[i], kz: sz[j] };
      edge(n, id(i, j, -qx, qz), 'cross', 0, qz, Object.assign({ go: 'ew', cx: ax[i], cz: sz[j] + qz * W }, k));   // over the avenue
      edge(n, id(i, j, qx, -qz), 'cross', qx, 0, Object.assign({ go: 'ns', cx: ax[i] + qx * W, cz: sz[j] }, k));   // over the street
      if (ax[i + qx] != null) edge(n, id(i + qx, j, -qx, qz), 'walk', 0, qz);
      if (sz[j + qz] != null) edge(n, id(i, j + qz, qx, -qz), 'walk', qx, 0);
    }
    for (const e of this.edges) e.rev = e.b.out.find(o => o.b === e.a);
    this.walks = this.edges.filter(e => e.kind === 'walk'); this.walkW = this.walks.reduce((s, e) => s + e.w, 0);
  },
  /* somewhere on a sidewalk (off the screen, unless `any`) */
  place(p, any) {
    let k = this.rnd() * this.walkW, e = this.walks[0]; for (const w of this.walks) { e = w; if ((k -= w.w) <= 0) break; }
    const s = this.r(2, e.len - 2), o = p.lat * e.rs, x = e.a.x + e.dx * s + e.ox * o, z = e.a.z + e.dz * s + e.oz * o;
    if (!any && VIEW.onScreen(_pv.set(x, 1, z), 0.12)) return false;
    Object.assign(p, { e, s, o, x, z, yaw: Math.atan2(e.dz, e.dx), v: p.v0, st: 'walk', nx: null, t: 0, det: 0, blk: 0, amp: 0 }); p.near.length = 0; p.nearT = 0;
    return true;
  },
  /* the next edge at the corner the edge e ends at */
  next(p, e, any) {
    let l = e.b.out.filter(o => any || o !== e.rev); if (!l.length) l = e.b.out;
    let sum = 0; for (const o of l) sum += o.w * (o.dx === e.dx && o.dz === e.dz ? 1.4 : 1);
    let k = this.rnd() * sum; for (const o of l) if ((k -= o.w * (o.dx === e.dx && o.dz === e.dz ? 1.4 : 1)) <= 0) return o;
    return l[l.length - 1];
  },
  /* onto the edge from where it stands: its distance along and its offset on the new one */
  enter(p, e) { const rx = p.x - e.a.x, rz = p.z - e.a.z; p.e = e; p.s = rx * e.dx + rz * e.dz; p.o = rx * e.ox + rz * e.oz; p.st = 'walk'; p.nx = null; p.blk = 0; p.det = 0; },
  wayIdx(w) { let i = w.pi | 0; if (i >= w.n || w.S[i] > w.s) i = 0; while (i + 1 < w.n && w.S[i + 1] <= w.s) i++; w.pi = i; return i; },
  /* may it step off the curb onto the crosswalk e? */
  canCross(p, e) {
    const tNeed = 10 / p.v0 + 1.5, horiz = e.dx !== 0;   // (over the asphalt, and a margin)
    if (e.sig) {
      const t = CITY.sigT % SIG_CYCLE, since = e.go === 'ns' ? t : t - 25, left = 20 - since;
      if (CITY.signal(e.go) !== 'g' || since < 0.6 || left < e.len / p.v0 - 2.5) return false;   // (the yellow is its margin)
    }
    for (const o of this.veh) {
      const dx = o.pos.x - e.cx, dz = o.pos.z - e.cz, d = Math.hypot(dx, dz), v = Math.abs(o.v), w = o.way;
      const code3 = o.lights && (o.state === 'responding' || o.state === 'transporting' || o.state === 'turnout' || o.state === 'pullout');
      if (code3 && d < 70 && (v > 2 || d < 30)) return false;
      if (!w) { if ((horiz ? Math.abs(dx) < 5 && Math.abs(dz) < 1.4 + o.wid / 2 : Math.abs(dz) < 5 && Math.abs(dx) < 1.4 + o.wid / 2)) return false; continue; }   // (standing on it)
      const D = Math.min(220, tNeed * Math.max(v, 5) + 6); if (d > D + 8) continue;
      const rx = o.pos.x - e.kx, rz = o.pos.z - e.kz, hc = Math.cos(o.pos.h), hs = Math.sin(o.pos.h); let pen = 0;
      if (!code3 && Math.max(Math.abs(rx), Math.abs(rz)) > 7.4) {   // short of the crossing:
        if (!e.sig) pen = 2.5;                                       // it stops at its stop sign first
        else if (horiz ? Math.abs(rx) < 4.5 && Math.abs(hs) > 0.9 && rz * hs < 0 : Math.abs(rz) < 4.5 && Math.abs(hc) > 0.9 && rx * hc < 0) continue;   // on the road it crosses: held by the red
      }
      const hw = o.wid / 2 + 1.3, sEnd = w.s + D; let hit = -1;
      for (let i = this.wayIdx(w); i < w.n && w.S[i] <= sEnd; i++) {
        const ux = Math.abs(w.X[i] - e.cx), uz = Math.abs(w.Z[i] - e.cz);
        if (horiz ? ux < 5 && uz < hw : uz < 5 && ux < hw) { hit = w.S[i] - w.s; break; }
      }
      if (hit >= 0 && Math.max(0, hit - o.len / 2) / (pen ? Math.max(v * 0.6, 4) : Math.max(v, 5)) + pen < tNeed) return false;
    }
    return true;
  },
  /* a point against the vehicles near the figure: 0 clear, 1 in a moving vehicle's path (or under it), 2 a standing one there */
  zone(p, x, z) {
    let r = 0;
    for (const o of p.near) {
      if (!o.model.group.visible) continue;
      const dx = x - o.pos.x, dz = z - o.pos.z, c = Math.cos(o.pos.h), s = Math.sin(o.pos.h), al = dx * c + dz * s, la = Math.abs(-dx * s + dz * c), v = Math.abs(o.v), hw = o.wid / 2 + 0.55;
      if (la < hw && Math.abs(al) < o.len / 2 + 0.6) { if (v > 0.3) return 1; r = 2; continue; }
      if (o.lights && (o.state === 'turnout' || o.state === 'pullout') && la < hw && al > 0 && al < 30) return 1;   // (about to come out of its bay)
      const w = o.way; if (v <= 0.3 || !w) continue;
      const reach = o.len / 2 + Math.max(5, v * 2), R = reach + 3; if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
      for (let i = this.wayIdx(w), sEnd = w.s + reach; i < w.n && w.S[i] <= sEnd; i++) { const ux = x - w.X[i], uz = z - w.Z[i]; if (ux * ux + uz * uz < hw * hw) return 1; }
    }
    return r;
  },
  tick(p, dt) {
    let e = p.e;
    if ((p.nearT -= dt) <= 0) {   // the vehicles near it: looked up now and then
      p.nearT = 0.4; p.near.length = 0;
      for (const o of this.veh) { const R = 45 + 2.2 * Math.abs(o.v); if (Math.abs(o.pos.x - p.x) < R && Math.abs(o.pos.z - p.z) < R) p.near.push(o); }
    }
    let vt = 0, yt = Math.atan2(e.dz, e.dx), oT = p.lat * e.rs;
    if (p.st === 'wait') {
      p.t += dt; yt = Math.atan2(p.nx.dz, p.nx.dx);
      if ((p.chk -= dt) <= 0) {
        p.chk = 0.35 + 0.05 * (p.i % 4);
        if (this.canCross(p, p.nx)) this.enter(p, p.nx);
        else if (p.t > p.pat) { const nx = this.next(p, e, true); p.t = 0; if (nx.kind === 'cross') p.nx = nx; else this.enter(p, nx); }   // (tired of waiting: another way)
      }
    } else if (p.st === 'pause') { if ((p.t -= dt) <= 0) p.st = 'walk'; }
    else {
      const cross = e.kind === 'cross';
      vt = p.v0 * (1 + 0.2 * WEATHER.rain);
      if (cross && e.sig && CITY.signal(e.go) === 'r') vt = Math.max(vt, PED_RUN);   // (the light turned on it)
      const b = p.near.length ? this.zone(p, p.x + e.dx * 0.9, p.z + e.dz * 0.9) : 0;
      if (b === 1) vt = this.zone(p, p.x, p.z) === 1 ? Math.max(vt, PED_RUN) : 0;   // (in the path itself: out of it)
      else if (b === 2) {
        vt = 0; if (!cross) p.det = 1.5;
        if ((p.blk += dt) > 14 && e.rev) { p.e = e = e.rev; p.s = e.len - p.s; p.blk = 0; p.det = 0; }   // (shut in: back the way it came)
      } else if (p.blk > 0) p.blk = Math.max(0, p.blk - dt);
      if (p.det > 0) {   // round something standing on the sidewalk: by on the building side while its own line is taken
        const nx = e.a.x + e.ox * oT, nz = e.a.z + e.oz * oT;
        if (this.zone(p, nx + e.dx * (p.s + 0.9), nz + e.dz * (p.s + 0.9)) === 2 || this.zone(p, nx + e.dx * (p.s - 0.8), nz + e.dz * (p.s - 0.8)) === 2) p.det = 1.5; else p.det -= dt;
        oT = 1.15;
      }
    }
    p.v += clamp(vt - p.v, -7 * dt, 3 * dt);
    const o0 = p.o; p.o += clamp(oT - p.o, -0.9 * dt, 0.9 * dt);
    if (p.st !== 'wait') p.s += p.v * dt;
    p.x = e.a.x + e.dx * p.s + e.ox * p.o; p.z = e.a.z + e.dz * p.s + e.oz * p.o;
    const dl = (p.o - o0) / dt; if (p.v > 0.3) yt = Math.atan2(e.dz * p.v + e.oz * dl, e.dx * p.v + e.ox * dl);
    p.yaw += angleWrap(yt - p.yaw) * Math.min(1, 9 * dt);
    const run = p.v > 2.2; p.ph += p.v * dt * TAU / ((run ? 2.3 : 1.45) * p.h);
    p.amp += clamp((p.v < 0.1 ? 0 : run ? 0.85 : 0.5 * Math.min(1, p.v / 1.3)) - p.amp, -2.5 * dt, 2.5 * dt);
    if (p.st === 'walk' && p.s >= e.len) {   // at the corner
      const nx = this.next(p, e);
      if (nx.kind === 'cross' && !this.canCross(p, nx)) { p.st = 'wait'; p.nx = nx; p.t = 0; p.chk = 0.4; p.pat = nx.sig ? 75 : this.r(12, 25); }
      else { this.enter(p, nx); if (nx.kind === 'walk' && !p.jog && this.rnd() < 0.05) { p.st = 'pause'; p.t = this.r(3, 9); } }
    }
  },
  /* a box of the figure into the instance buffer: a pivot (ahead, up, to the right of its feet), swung by th about its
     side-to-side axis, the box's middle `down` below the pivot */
  box(k, p, c, s, lx, ly, lz, th, down, sx, sy, sz) {
    const A = this.mesh.instanceMatrix.array, ct = Math.cos(th), st = Math.sin(th), H = p.h;
    const Xx = c * ct, Xy = st, Xz = s * ct, Yx = -c * st, Yy = ct, Yz = -s * st;
    A[k] = Xx * sx * H; A[k + 1] = Xy * sx * H; A[k + 2] = Xz * sx * H;
    A[k + 4] = Yx * sy * H; A[k + 5] = Yy * sy * H; A[k + 6] = Yz * sy * H;
    A[k + 8] = -s * sz * H; A[k + 9] = 0; A[k + 10] = c * sz * H;
    A[k + 12] = p.x + (c * lx - s * lz - Yx * down) * H; A[k + 13] = p.y + (ly - Yy * down) * H; A[k + 14] = p.z + (s * lx + c * lz - Yz * down) * H;
  },
  pose(p) {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), sw = Math.sin(p.ph) * p.amp, lean = p.v > 2.2 ? -0.2 : -0.03, sh = -Math.sin(lean) * 0.59;
    p.y = -0.84 * (1 - Math.cos(sw));   // (both feet on the ground at full stride)
    let k = p.i * PED_PARTS * 16;
    this.box(k, p, c, s, 0, 0.84, -0.115, sw, 0.42, 0.21, 0.84, 0.2); k += 16;
    this.box(k, p, c, s, 0, 0.84, 0.115, -sw, 0.42, 0.21, 0.84, 0.2); k += 16;
    this.box(k, p, c, s, 0, 0.84, 0, lean, -0.31, 0.27, 0.62, 0.48); k += 16;
    this.box(k, p, c, s, sh, 1.43, -0.315, -sw * 0.8, 0.28, 0.15, 0.6, 0.14); k += 16;
    this.box(k, p, c, s, sh, 1.43, 0.315, sw * 0.8, 0.28, 0.15, 0.6, 0.14); k += 16;
    this.box(k, p, c, s, 0, 0.84, 0, lean, -0.765, 0.25, 0.25, 0.25); k += 16;
    this.box(k, p, c, s, -0.02, 0.84, 0, lean, -0.85, 0.28, 0.12, 0.28);
  },
  update(dt) {
    const V = this.veh; V.length = 0;
    for (const o of MOVERS) if (o.model.group.visible) V.push(o);
    for (const o of CIVS) if (o.on) V.push(o);
    if ((this.manT -= dt) <= 0) {   // more of them or fewer: the last one of the pool, while it is off the screen
      this.manT = 0.5; const want = this.wanted();
      if (this.n < want) { if (this.place(this.list[this.n], T < 2)) this.n++; }
      else if (this.n > want) { const p = this.list[this.n - 1]; if (!VIEW.onScreen(_pv.set(p.x, 1, p.z), 0.12)) this.n--; }
      this.mesh.count = this.n * PED_PARTS;
    }
    for (let i = 0; i < this.n; i++) { const p = this.list[i]; this.tick(p, dt); this.pose(p); }
    if (this.n) this.mesh.instanceMatrix.needsUpdate = true;
  },
  /* (for the tests and the measurements) the figures inside a vehicle's outline right now: [figure, vehicle] */
  overlaps() {
    const out = [];
    for (let i = 0; i < this.n; i++) { const p = this.list[i];
      for (const o of this.veh) { const dx = p.x - o.pos.x, dz = p.z - o.pos.z, c = Math.cos(o.pos.h), s = Math.sin(o.pos.h); if (Math.abs(dx * c + dz * s) < o.len / 2 && Math.abs(-dx * s + dz * c) < o.wid / 2) { out.push([p, o]); break; } } }
    return out;
  }
};
