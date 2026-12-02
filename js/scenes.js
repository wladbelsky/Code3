'use strict';
/* ===== Scenes on site: what a call looks like where it happens =====
   SCENES.open(call) when a call comes in, close() when it is closed (whatever it placed goes back to its pool).
   - FireScene (structure): flames and black smoke out of the front windows and the roof; it grows (heat 0.35 → 1) until
     water is on it: the engine's line from the front yard, the ladder's aerial raised over the roof (both once the unit
     has been on scene a few seconds), each taking the heat down; knocked down at 0, then white steam for a while.
     `ready` (the dispatcher may start clearing): out for 20 s.
   - CarFireScene (vehicle): a car at the curb burning from the hood until the engine's water puts it out; charred after.
   - CrashScene (mva): two cars at the curb near the crossing, at angles, steam from one radiator, cones.
   Crews (CREW): figures from one InstancedMesh pool stand by a unit while it is on scene (on the sidewalk side), the
   nozzle crew in the yard of a burning house. Everything is pooled: nothing is built per call.
   Particles: FX.fire (additive flames), FX.smoke (black smoke, white steam), FX.water (the streams: ballistic arcs). */
const SCENES = {
  list: [],
  open(c) {
    const k = c.type.kind, S = k === 'structure' && c.site.house ? new FireScene(c) : k === 'vehicle' ? new CarFireScene(c) : k === 'mva' ? new CrashScene(c) : k === 'pursuit' ? new PursuitScene(c) : k === 'foot' ? new FootScene(c) : null;
    if (S) { c.scene = S; this.list.push(S); PEDS.sceneOpen(S); }
  },
  update(dt) {
    for (const s of this.list) s.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].done) { PEDS.release(this.list[i]); this.list.splice(i, 1); }   // (the sidewalks open again, the onlookers go)
    CREW.update(dt);
  },
  reset() { for (const s of this.list) { s.close(true); PEDS.release(s); } this.list.length = 0; CREW.clear(); }
};
/* the direction a site's units drive along its curb (sign along the street) and the curb's offset from the centre line */
const siteSg = s => DIRV[s.ax === 'ew' ? (s.side > 0 ? 'E' : 'W') : (s.side > 0 ? 'N' : 'S')][s.ax === 'ew' ? 0 : 1];
const siteXZ = (s, a, off) => s.ax === 'ew' ? [a, s.at + s.side * off] : [s.at + s.side * off, a];
const _sp = new V3(), _sv = new V3(), _st = new V3();
/* a burst of sparks from p (music: on the beat) — small, quick flames flung up */
function sparks(p, n) {
  for (let i = 0; i < n; i++) { _sp.copy(p).add(_sv.set(rand(-0.6, 0.6), rand(0, 0.8), rand(-0.6, 0.6))); FX.fire.spawn(_sp, { v: _sv.set(rand(-1.5, 1.5) + WIND.x * 0.5, rand(6, 10), rand(-1.5, 1.5) + WIND.z * 0.5), s0: 0.35, s1: 0.12, life: rand(0.6, 1.1), a0: 1, color: 0xffd070 }); }
}
/* a water arc from p to t (stream particles at ~rate/s; the arc's shape from a horizontal speed) */
function waterArc(p, t, acc, dt, rate) {
  const bp = beatP(); acc.w = (acc.w || 0) + dt * rate * (1 + 1.2 * bp);   // (music: the stream comes in bursts on the beat, thicker)
  while (acc.w > 1) {
    acc.w--;
    const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz), vh = 13, tt = Math.max(0.25, d / vh), dy = t.y - p.y;
    _sv.set(dx / tt, (dy + 4.9 * tt * tt) / tt, dz / tt).multiplyScalar(rand(0.96, 1.04));
    FX.water.spawn(p, { v: _sv, rise: -9.8, s0: 0.22 * (1 + 0.6 * bp), s1: 0.9 * (1 + 0.5 * bp), life: tt * 1.05, a0: 0.75, color: 0xdcecff });
  }
}

/* ---- the house fire ---- */
class FireScene {
  constructor(c) {
    this.c = c; const h = this.h = c.site.house; this.heat = 0.35; this.out = false; this.outAt = 0; this.done = false; this.acc = {}; this.water = 0; this.big = false; this.bigK = 0; this.strikeT = 0;
    const R = h.rot ? -1 : 1, wp = (lx, ly, lz) => new V3(h.x + lx * R, ly, h.z + lz * R);
    // emitters: front windows (both storeys), the roof
    this.em = [wp(-h.w / 4, h.h * 0.55, h.d / 2 + 0.3), wp(h.w / 4, h.h * 0.8, h.d / 2 + 0.3), wp(-h.w / 5, h.h + 1.4, 0), wp(h.w / 5, h.h + 1.0, -h.d / 5),
      wp(-h.w / 2 - 0.3, h.h * 0.5, h.d / 5), wp(h.w / 2 + 0.3, h.h * 0.6, -h.d / 5), wp(0, h.h + 2, h.d / 4)];   // (the last three: only on a second alarm)
    this.targets = [wp(0, h.h * 0.6, h.d / 2), wp(-h.w / 2 + 0.5, h.h * 0.55, h.d / 2), wp(h.w / 2 - 0.5, h.h * 0.7, h.d / 2)];   // where the engines' streams aim
    this.yards = [wp(0.8, 0, h.d / 2 + 4), wp(-h.w / 2 - 1.5, 0, h.d / 2 + 3), wp(h.w / 2 + 1.5, 0, h.d / 2 + 3)];                 // their nozzle crews
    this.crews = [];
  }
  /* a second alarm: it gets away from the first companies until the neighbours' are working */
  strike() { this.big = true; this.strikeT = T; }
  dropCrews() { for (const i of this.crews) if (i != null) CREW.drop(i); this.crews = []; }
  get ready() { return this.out && T - this.outAt > 20; }
  update(dt) {
    if (this.closed) { this.done = true; return; }
    // the streams: an engine's line and the ladder's aerial, from a few seconds after they arrive
    let streams = 0, eng = 0, lad = 0, aidOn = false;
    for (const u of this.c.units) {
      if (u.callRef !== this.c || u.state !== 'on_scene' || u.t < 6 || this.out) { if (u.model.aerial && u.callRef === this.c) u.aerialWant = this.out ? 0 : u.aerialWant; continue; }
      if (u.aid) aidOn = true;
      if (u.type === 'engine' && eng < this.yards.length) {
        const i = eng++, y = this.yards[i], tg = this.targets[i], ak = 'e' + i;
        if (this.crews[i] == null) this.crews[i] = CREW.take('fire', y.x, y.z, Math.atan2(tg.x - y.x, tg.z - y.z), 'nozzle');
        _sp.set(y.x, 1.2, y.z); waterArc(_sp, tg, this.acc[ak] || (this.acc[ak] = {}), dt, 26); streams++;
      } else if (u.type === 'ladder' && (!u.aid || Math.hypot(u.pos.x - this.c.site.house.x, u.pos.z - this.c.site.house.z) < 34)) {   // (a neighbour's parked too far down the street stands by)
        const e = this.em[2 + Math.min(lad, 1)], ak = 'l' + lad++;
        u.aimAerial(e);
        if (u.aerialK > 0.98) { u.aerialTip(_sp); _st.copy(e).setY(e.y + 0.5); waterArc(_sp, _st, this.acc[ak] || (this.acc[ak] = {}), dt, 30); streams++; }
      }
    }
    if (!this.out) {
      const flare = this.big && !aidOn && T - this.strikeT < 150;   // (the first alarm cannot hold it until help comes)
      this.heat = clamp(this.heat + dt * (flare ? 0.02 : streams ? -0.009 * streams * (this.big ? 0.5 : 1) : 0.01), 0, 1);
      if (this.heat <= 0) { this.out = true; this.outAt = T; this.dropCrews(); }
    }
    if (this.big) this.bigK = Math.min(1, this.bigK + dt / 25);
    const b = this.bigK;
    // flames and black smoke by the heat; after it, steam fading over a minute
    const k = this.heat, steam = this.out ? Math.max(0, 1 - (T - this.outAt) / 60) : streams ? 0.6 : 0;
    this.acc.f = (this.acc.f || 0) + dt * 22 * k * (1 + 0.8 * b); this.acc.s = (this.acc.s || 0) + dt * (5 * k * (1 + b) + 3 * steam);
    const bp = beatP(); if (newBeat(this) && k > 0.05) { const m = musicK(); this.acc.f += 5 * k * m; this.acc.s += 1.2 * k * m; sparks(this.em[2 + Math.floor(Math.random() * 2)], Math.round(10 * k * m)); }   // (music: the fire breathes on the beat)
    if (GLOW.cap && k > 0.02) for (let i = 0, n = b > 0.2 ? 5 : 3; i < n; i++) GLOW.add(_sp.copy(this.em[i]).setY(this.em[i].y + 0.6), 0xff7a28, 2.4 * k * (1 + 0.5 * b) * flicker(i * 2.3) * (1 + 0.8 * bp), 18);   // (the fire lights the house, the trucks, the street: WebGPU)
    while (this.acc.f > 1) {
      this.acc.f--; const e = this.em[Math.floor(Math.random() * (b > 0.2 ? 7 : k > 0.6 ? 4 : 3))];
      _sp.copy(e).add(_sv.set(rand(-0.8, 0.8), rand(-0.2, 0.4), rand(-0.8, 0.8)));
      FX.fire.spawn(_sp, { v: _sv.set(WIND.x * 0.4, rand(2.5, 4.5), WIND.z * 0.4), s0: rand(1.2, 2) * (0.6 + k * 0.6) * (1 + 0.35 * b) * (1 + 0.35 * bp), s1: rand(2.2, 3.4) * (0.6 + k * 0.6) * (1 + 0.35 * b) * (1 + 0.35 * bp), life: rand(0.6, 1.0), a0: 0.9, color: Math.random() < 0.5 ? 0xffa040 : 0xff6a20 });
    }
    while (this.acc.s > 1) {
      this.acc.s--; const black = Math.random() < 5 * k / (5 * k + 3 * steam + 1e-6), e = this.em[2 + Math.floor(Math.random() * 2)];
      _sp.copy(e).add(_sv.set(rand(-1, 1), 1.5, rand(-1, 1)));
      FX.smoke.spawn(_sp, { v: _sv.set(WIND.x * 0.9, rand(2.5, 3.5), WIND.z * 0.9), drag: 0.08, s0: 2.5, s1: (black ? 11 : 8) + 4 * b, life: rand(6, 9), a0: black ? 0.6 : 0.35, color: black ? 0x2a2622 : 0xd8d8d4 });
    }
  }
  close() {
    this.closed = true; this.dropCrews();
    for (const u of this.c.units) if (u.model.aerial) u.aerialWant = 0;
  }
}

/* ---- a pursuit: a car comes in off the screen and runs through town with the neighbours' cruisers on its tail (VISITORS, along
   the same route), Air 1 after it; the town's patrols are called in when it is near the end, where it stops at the curb ---- */
const pursuitReady = () => CFG.visitors && SUSPECT.state === 'quarters' && VISITORS.some(v => v.type === 'patrol' && v.state === 'quarters' && !v.aidFor);
const streetAt = (x, z) => { const L = CITY_LAYOUT, s = L.streets.find(q => Math.abs(z - q.z) < EDGE), a = L.avenues.find(q => Math.abs(x - q.x) < EDGE); return (s || a || L.streets[0]).name; };
class PursuitScene {
  constructor(c) { this.c = c; this.on = false; this.halted = false; this.haltT = 0; this.called = false; this.tryT = 0; this.talkT = 0; }
  get ready() { return this.halted && T - this.haltT > 35; }
  /* a place to pass through: a crossing, along one of its two streets */
  place() {
    const L = CITY_LAYOUT, x = pick(L.avenues).x, z = pick(L.streets).z, sg = Math.random() < 0.5;
    return Math.random() < 0.5 ? { ax: 'ew', at: z, a: x, dir: sg ? 'E' : 'W' } : { ax: 'ns', at: x, a: z, dir: sg ? 'N' : 'S' };
  }
  plan(d, o) {
    const to = { ax: d.ax, at: d.at, a: d.a, dir: d.dir }; let best = null;
    for (let n = 0; n < 16; n++) {
      const start = endIn(offEnd()), via = [this.place(), this.place()], w = ROADS.wayVia(start, via, to, [d.curb], o);
      if (!w) continue;
      if (w.len > 450 && w.len < 1000) return { start, via, w };
      if (!best || Math.abs(w.len - 700) < Math.abs(best.w.len - 700)) best = { start, via, w };
    }
    return best;
  }
  /* the cruisers' way: its route, to a curb of their own (a Way carries its driver's progress: one each) */
  wayFor(u, d) { return ROADS.wayVia(this.route.start, this.route.via, { ax: d.ax, at: d.at, a: d.a, dir: d.dir }, [d.curb], u.runOpts(true)); }
  start() {
    const c = this.c, d = siteDest(c.site, 0), p = this.plan(d, SUSPECT.runOpts(true));
    if (!p || !SUSPECT.enter(p.w, d)) return;
    this.on = true; this.route = p; SUSPECT.scene = this; this.talkT = rand(9, 13);
    c.status = 'dispatched'; if (!WEATHER.grounded) c.need.push('air1');
    const pool = VISITORS.filter(v => v.type === 'patrol' && v.state === 'quarters' && !v.aidFor).slice(0, 2);
    pool.forEach(v => { v.aidFor = c; }); c.aid = pool; c.aidT = rand(2.8, 3.4);
    if (pool.length) RADIO.say(pool[0].radio, radioLine(PURSUIT_LINES.start, this.vars(pool[0])), 'pd', 2);
  }
  vars(u) {
    const h = SUSPECT.pos.h, q = Math.round(((h % TAU) + TAU) % TAU / (Math.PI / 2)) % 4, onScreen = VIEW.onScreen(_sp.set(SUSPECT.pos.x, 0, SUSPECT.pos.z), 0);
    return Object.assign(DISPATCH.vars(this.c, u), { S: titleCase(onScreen ? streetAt(SUSPECT.pos.x, SUSPECT.pos.z) : lineOf(this.route.start.ax, this.route.start.at).name), X: ['east', 'south', 'west', 'north'][q], N: String(Math.round(Math.max(35, SUSPECT.v * 2.24 + rand(0, 8)))) });
  }
  /* the end of the road: it stands at the curb, the driver out */
  stopped() {
    this.halted = true; this.haltT = T;
    for (let i = 0; i < 14; i++) FX.smoke.spawn(_sp.set(SUSPECT.pos.x + rand(-2, 2), 0.4, SUSPECT.pos.z + rand(-2, 2)), { v: _sv.set(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)), s0: 1, s1: 4, life: rand(1, 2), a0: 0.45, color: 0xc8c4bc });
    const u = this.c.units.find(x => x.callRef === this.c && !x.air && x.aid) || this.c.units.find(x => x.callRef === this.c);
    if (u) RADIO.say(u.radio, radioLine(PURSUIT_LINES.stop, this.vars(u)), 'pd', 2);
  }
  update(dt) {
    if (this.closed) { this.done = true; return; }
    const c = this.c, S = SUSPECT;
    if (!this.on) { if (S.state === 'quarters' && (this.tryT -= dt) <= 0) { this.tryT = 1; this.start(); } return; }
    const air = c.units.find(u => u.air && u.callRef === c);
    if (air && air.goal && air.goal.kind === 'orbit') { air.goal.follow = !this.halted; air.goal.x = S.pos.x; air.goal.z = S.pos.z; }
    if (!this.called && S.way && S.way.len - S.way.s < 260) { this.called = true; c.need.push('patrol', 'patrol'); }   // (the town's cars: to meet it where it ends up)
    if (!this.halted && (this.talkT -= dt) <= 0) {
      this.talkT = rand(8, 13);
      const on = c.units.filter(u => u.callRef === c && u.state === 'responding' && u.aid), up = air && air.state === 'on_scene' && Math.random() < 0.4;
      if (up) RADIO.say(air.radio, radioLine(PURSUIT_LINES.air, this.vars(air)), 'pd', 1);
      else if (on.length) RADIO.say(on[0].radio, radioLine(PURSUIT_LINES.chase, this.vars(on[0])), 'pd', 1);
    }
  }
  close() { this.closed = true; if (SUSPECT.scene === this) SUSPECT.gone(); }
}

/* ---- (A5) a foot pursuit: a patrol stops someone on the sidewalk, he runs (a reserved figure, PEDS.role), the officer after
   him, 8–12 m behind and a little faster; over 3–6 sidewalk edges and 1–2 crosswalks, the corners on the screen. The partner
   takes the car round to where the route ends (Unit.redeploy, the call's site moved there, a second patrol called in); Air 1,
   if it comes, follows the runner. Caught (or cut off by the car): he goes down on his knees, ~25 s later the two walk to
   the nearest of the call's cars and get in; then `ready`. The runners keep to no lights: the drivers give way (PEDS.road). */
const FOOT_SUS = [[0x2a3a58, 0x2a3a58, 0x50545c, 0x50545c, 0x50545c], [0x1e1e22, 0x1e1e22, 0x8a2a2a, 0x8a2a2a, 0x8a2a2a], [0x3a4a6a, 0x3a4a6a, 0x2a4a3a, 0x2a4a3a, 0x2a4a3a]];
const FOOT_OFF = 7;   // (the runners' line: 7 m from the street's centre — the sidewalk's building side, clear of a car at the curb)
const footReady = () => !SCENES.list.some(s => s instanceof FootScene);
class FootScene {
  constructor(c) {
    this.c = c; this.ph = 'wait'; this.t = 0; this.u = null; this.sus = null; this.cop = null; this.talkT = 0;
    const i = c.need.indexOf('air1'); this.wantAir = i >= 0; if (i >= 0) c.need.splice(i, 1);   // (Air 1 only once he runs)
  }
  get ready() { return this.ph === 'done' || this.ph === 'none'; }
  mine(u) { return u === this.u; }
  /* the sidewalk edge beside the car (along its street, on its curb's side) */
  startEdge(u) {
    const d = u.call, ew = d.ax === 'ew', side = Math.sign((ew ? d.curb[1] : d.curb[0]) - d.at) || 1, line = d.at + side * (ROAD_W / 2 + WALK_W / 2), a = ew ? u.pos.x : u.pos.z;
    return PEDS.edges.find(e => e.kind === 'walk' && e.fw && (ew ? !e.dz && Math.abs(e.a.z - line) < 0.5 && a > Math.min(e.a.x, e.b.x) + 2 && a < Math.max(e.a.x, e.b.x) - 2 : !e.dx && Math.abs(e.a.x - line) < 0.5 && a > Math.min(e.a.z, e.b.z) + 2 && a < Math.max(e.a.z, e.b.z) - 2));
  }
  /* the route: 3–6 edges, 1–2 of them crosswalks, never back the way it came, the last a sidewalk (it ends 25 m or more from
     both its corners); the one with the most corners on the screen */
  plan(e0) {
    const vis = n => VIEW.onScreen(_sp.set(n.x, 0, n.z), 0.06) ? 1 : 0; let best = null;
    for (let n = 0; n < 80; n++) {
      const first = Math.random() < 0.5 ? e0 : e0.rev, want = 3 + Math.floor(Math.random() * 4), path = [first]; let cr = 0, ok = true;
      while (path.length < want || path[path.length - 1].kind !== 'walk') {
        const prev = path[path.length - 1], opts = prev.b.out.filter(x => x !== prev.rev && !x.closed && (x.kind === 'walk' || cr < 2) && (x.kind === 'walk' || prev.kind === 'walk'));
        if (!opts.length || path.length >= 6) { ok = false; break; }
        const x = pick(opts); path.push(x); if (x.kind === 'cross') cr++;
      }
      if (!ok || !cr) continue;
      const last = path[path.length - 1], endS = rand(25, last.len - 25), ex = last.a.x + last.dx * endS, ez = last.a.z + last.dz * endS;
      if (Math.hypot(ex - first.a.x - first.dx * first.len / 2, ez - first.a.z - first.dz * first.len / 2) < 70) continue;   // (not round the block back to where he started)
      const sc = path.reduce((a, e) => a + vis(e.b), 0) + vis({ x: last.a.x + last.dx * endS, z: last.a.z + last.dz * endS }) - path.length;
      if (!best || sc > best.sc) best = { path, endS, sc };
      if (sc === 1) break;   // (every corner and the end on the screen)
    }
    return best;
  }
  /* the two figures by the car: the officer at its side, the subject a few metres along the way he will run */
  place(u) {
    const e0 = this.startEdge(u), P = e0 && this.plan(e0); if (!P) return false;
    const first = P.path[0], ox = first.ox * (FOOT_OFF - 6), oz = first.oz * (FOOT_OFF - 6), ew = !first.dz;
    const cx = ew ? u.pos.x : first.a.x + ox, cz = ew ? first.a.z + oz : u.pos.z, pts = [[cx, cz], [cx + first.dx * 4, cz + first.dz * 4]];
    for (let i = 0; i < P.path.length - 1; i++) { const n = P.path[i].b; pts.push([n.x + n.qx * (FOOT_OFF - 6), n.z + n.qz * (FOOT_OFF - 6)]); }
    const L = P.path[P.path.length - 1]; pts.push([L.a.x + L.dx * P.endS + L.ox * (FOOT_OFF - 6), L.a.z + L.dz * P.endS + L.oz * (FOOT_OFF - 6)]);
    const S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.P = P; this.pts = pts; this.S = S; this.len = S[S.length - 1];
    const skin = pick(PED_SKIN), cop = PEDS.role(0, CREW_LOOK.pd.cols.map((v, k) => k === 5 ? pick(PED_SKIN) : v), rand(1.0, 1.06)), sc = pick(FOOT_SUS), sus = PEDS.role(1, [...sc, skin, sc[2]], rand(0.94, 1.04));   // (his hood up: the head's box in the hoodie's colour)
    cop.hat = CREW_LOOK.pd.hat; sus.hat = null;   // (the officer in the crews' police uniform: CREW_LOOK)
    this.cop = cop; this.sus = sus; cop.s = 0; sus.s = 4; cop.v = sus.v = cop.vv = 0; cop.go = false;
    this.at(0, cop); this.at(4, sus); cop.yaw = Math.atan2(sus.z - cop.z, sus.x - cop.x); sus.yaw = cop.yaw + Math.PI;
    return true;
  }
  /* a point of the route at distance s (into r.x / r.z) */
  at(s, r) {
    const S = this.S, p = this.pts; let i = 1; while (i < S.length - 1 && S[i] < s) i++;
    const k = clamp((s - S[i - 1]) / Math.max(1e-6, S[i] - S[i - 1]), 0, 1); r.x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k; r.z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k;
    return r;
  }
  vars(u) {
    const r = this.sus, q = Math.round(((r.yaw % TAU) + TAU) % TAU / (Math.PI / 2)) % 4;
    return Object.assign(DISPATCH.vars(this.c, u), { S: titleCase(streetAt(r.x, r.z)), X: ['east', 'south', 'west', 'north'][q] });
  }
  /* he runs */
  start() {
    const c = this.c, u = this.u; this.ph = 'run'; this.t = 0; this.gap = rand(8, 12); this.tire = rand(22, 40); this.moved = false; this.talkT = rand(7, 11);
    this.sus.yaw = Math.atan2(this.pts[2][1] - this.pts[1][1], this.pts[2][0] - this.pts[1][0]);
    RADIO.say(u.radio, radioLine(FOOT_LINES.start, this.vars(u)), 'pd', 2);
    if (this.wantAir) { c.need.push('air1'); DISPATCH.assign(c); }
  }
  /* the partner takes the car round to where the route ends: the call moves there, another patrol is called */
  /* a curb site beside sidewalk edge L at s along it */
  siteOn(L, s) {
    const ew = !L.dz, x = L.a.x + L.dx * s, z = L.a.z + L.dz * s, W = ROAD_W / 2 + WALK_W / 2;
    return ew ? site('street', 'ew', L.a.z - L.oz * W, x, L.oz) : site('street', 'ns', L.a.x - L.ox * W, z, L.ox);
  }
  moveCar() {
    const c = this.c, u = this.u, s = this.siteOn(this.P.path[this.P.path.length - 1], this.P.endS);
    this.moved = true; c.site = s;
    if (u.redeploy(siteDest(s, DISPATCH.freeSlot(c, u)))) { u.noCrew = false; this.carOff = true; RADIO.say(u.radio, radioLine(FOOT_LINES.car, Object.assign(this.vars(u), { S: titleCase(lineOf(s.ax, s.at).name) })), 'pd', 1); }
    c.need.push('patrol'); DISPATCH.assign(c);
  }
  /* caught short of where the car went: it comes to him (the route's sidewalk nearest to where he is down) */
  fetch(u) {
    let best = null, bd = Infinity;
    for (const e of this.P.path) if (e.kind === 'walk') { const k = clamp((this.sus.x - e.a.x) * e.dx + (this.sus.z - e.a.z) * e.dz, 20, e.len - 20), d = Math.hypot(e.a.x + e.dx * k - this.sus.x, e.a.z + e.dz * k - this.sus.z); if (d < bd) { bd = d; best = [e, k]; } }
    const s = this.siteOn(...best); this.c.site = s; this.fetched = true;
    u.redeploy(siteDest(s, DISPATCH.freeSlot(this.c, u)));
  }
  caught() {
    this.ph = 'down'; this.t = 0; this.sus.kneel = true; this.sus.v = 0;
    const u = this.c.units.find(x => x.callRef === this.c && !x.air && x.state === 'on_scene' && Math.hypot(x.pos.x - this.sus.x, x.pos.z - this.sus.z) < 20) || this.u;
    RADIO.say(u.radio, radioLine(FOOT_LINES.caught, this.vars(u)), 'pd', 2);
  }
  update(dt) {
    if (this.closed) { this.done = true; return; }
    const c = this.c, u = this.u || (this.u = c.units.find(x => !x.air && x.type === 'patrol')); if (!u) return;
    const sus = this.sus, cop = this.cop;
    if (this.ph === 'wait') {
      if (!sus) { u.noCrew = true; if (u.state === 'on_scene' && !u.way && u.t > 1 && !this.place(u)) { this.ph = 'none'; u.noCrew = false; } return; }   // (no route from here: an ordinary stop)
      PEDS.step(cop, cop.x, cop.z, dt, Math.atan2(sus.z - cop.z, sus.x - cop.x)); PEDS.step(sus, sus.x, sus.z, dt, Math.atan2(cop.z - sus.z, cop.x - sus.x));
      if ((this.t += dt) > (this.wait || (this.wait = rand(3, 6)))) this.start();
      return;
    }
    if (this.ph === 'none') return;
    this.t += dt;
    const air = c.units.find(x => x.air && x.callRef === c);
    if (air && air.goal && air.goal.kind === 'orbit' && sus) { air.goal.follow = this.ph === 'run'; air.goal.x = sus.x; air.goal.z = sus.z; }
    if (this.ph === 'run') {
      c.nextUpdate = Math.max(c.nextUpdate || 0, T + 8);   // (no "in custody" while he is still running)
      const tired = this.t > this.tire, sv = tired ? 4.3 : 5.0; sus.v = sus.v < sv ? Math.min(sv, sus.v + 6 * dt) : Math.max(sv, sus.v - 1.5 * dt); sus.s = Math.min(this.len, sus.s + sus.v * dt);   // (after a while he tires)
      cop.go = cop.go || sus.s - cop.s > this.gap - 2.5; const cv = !cop.go ? 0 : tired || sus.s - cop.s > this.gap ? 5.4 : 5.0;   // (he goes once the gap is 8–12 m, keeps it, closes in once the other tires)
      cop.vv = cop.vv < cv ? Math.min(cv, cop.vv + 5 * dt) : Math.max(cv, cop.vv - 3 * dt); cop.s = Math.min(sus.s - 1, cop.s + cop.vv * dt);
      PEDS.step(sus, ...this.xz(sus.s), dt); PEDS.step(cop, ...this.xz(cop.s), dt);
      if (!this.moved && this.t > 3) this.moveCar();
      const car = this.carOff && u.state === 'on_scene' && !u.way && Math.hypot(u.pos.x - sus.x, u.pos.z - sus.z) < 12;   // (the car is there ahead of him: cut off)
      if (sus.s - cop.s < 1.2 || car || sus.s >= this.len) this.caught();
      else if ((this.talkT -= dt) <= 0) {
        this.talkT = rand(7, 11); const up = air && air.state === 'on_scene' && Math.random() < 0.4;
        RADIO.say(up ? air.radio : u.radio, radioLine(up ? FOOT_LINES.air : FOOT_LINES.chase, this.vars(up ? air : u)), 'pd', 1);
      }
      return;
    }
    if (this.ph === 'down') {   // the officer comes up to him and stands over him
      const d = sus.s - cop.s; if (d > 1.3) { cop.vv = Math.max(1.6, (cop.vv || 0) - 4 * dt); cop.s = Math.min(sus.s - 1.2, cop.s + cop.vv * dt); PEDS.step(cop, ...this.xz(cop.s), dt); } else PEDS.step(cop, cop.x, cop.z, dt, Math.atan2(sus.z - cop.z, sus.x - cop.x));
      PEDS.step(sus, sus.x, sus.z, dt, sus.yaw);
      const cars = c.units.filter(x => x.callRef === c && !x.air && x.state === 'on_scene' && !x.way).sort((a, b) => Math.hypot(a.pos.x - sus.x, a.pos.z - sus.z) - Math.hypot(b.pos.x - sus.x, b.pos.z - sus.z)), car = cars[0];
      const near = car && Math.hypot(car.pos.x - sus.x, car.pos.z - sus.z) < 40;
      if (!near && !this.fetched && u.state === 'on_scene' && !u.way) this.fetch(u);   // (the car comes to them)
      if (this.t > 25 && d <= 1.3 && (near || (car && this.t > 90))) {
        if (car) { this.ph = 'walk'; this.t = 0; this.car = car; sus.kneel = false; const h = car.pos.h, side = car.wid / 2 + 0.7; this.door = [car.pos.x - Math.sin(h) * side, car.pos.z + Math.cos(h) * side]; }
      }
      return;
    }
    if (this.ph === 'walk') {   // to the car, him ahead, the officer a step behind; in they get
      const [tx, tz] = this.door, mv = (r, x, z, v) => { const dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz), k = d > 1e-6 ? Math.min(1, v * dt / d) : 0; PEDS.step(r, r.x + dx * k, r.z + dz * k, dt); return d; };
      if (sus.st !== 'in' && mv(sus, tx, tz, 1.4) < 0.3) PEDS.unrole(sus);
      const fx = sus.st === 'in' ? tx : sus.x - Math.cos(sus.yaw) * 1.1, fz = sus.st === 'in' ? tz : sus.z - Math.sin(sus.yaw) * 1.1;
      if (mv(cop, fx, fz, 1.5) < 0.3 && sus.st === 'in') { PEDS.unrole(cop); this.ph = 'done'; }
      if (this.t > 60) { PEDS.unrole(sus); PEDS.unrole(cop); this.ph = 'done'; }   // (never stuck out there)
    }
  }
  xz(s) { this.at(s, _st); return [_st.x, _st.z]; }
  close() { this.closed = true; PEDS.unrole(this.sus); PEDS.unrole(this.cop); if (this.u) this.u.noCrew = false; }
}

/* ---- pooled props: crash / burning cars, cones ---- */
const PROPS = {
  cars: null, burnt: null, cones: null,
  build() {
    this.cars = [0x8a1e1e, 0x1e3a6a, 0xd8d8d4, 0x2f4a36].map((c, i) => { const g = carModel(i % 2 ? 'suv' : 'sedan', c); mergeStatic(g, []); g.visible = false; scene.add(g); return { g, used: false }; });
    this.burnt = [0, 1].map(() => { const g = carModel('sedan', 0x1e1c1a); mergeStatic(g, []); g.visible = false; scene.add(g); return { g, used: false }; });
    const cg = new THREE.ConeGeometry(0.22, 0.7, 8); cg.translate(0, 0.35, 0);
    this.cones = new THREE.InstancedMesh(cg, M(0xff6a10), 24); this.cones.count = 0; this.cones.castShadow = true; this.cones.frustumCulled = false; scene.add(this.cones);
    this.coneList = [];
  },
  car(list) { const c = list.find(c => !c.used); if (!c) return null; c.used = true; c.g.visible = true; return c; },
  put(c) { if (!c) return; c.used = false; c.g.visible = false; },
  cone(x, z) { const c = [x, z]; this.coneList.push(c); this.layCones(); return c; },
  dropCones(list) { this.coneList = this.coneList.filter(c => !list.includes(c)); this.layCones(); },
  layCones() { const m = new THREE.Matrix4(); this.coneList.slice(0, 24).forEach(([x, z], i) => this.cones.setMatrixAt(i, m.makeTranslation(x, 0, z))); this.cones.count = Math.min(24, this.coneList.length); this.cones.instanceMatrix.needsUpdate = true; }
};

/* ---- a car fire at the curb, ahead of where the engine pulls up ---- */
class CarFireScene {
  constructor(c) {
    this.c = c; const s = c.site, sg = siteSg(s); this.acc = {}; this.heat = 0.6; this.out = false; this.done = false;
    this.car = PROPS.car(PROPS.cars);
    const [x, z] = siteXZ(s, s.a + sg * 10, ROAD_W / 2 + 0.6), h = s.ax === 'ew' ? (sg > 0 ? 0 : Math.PI) : (sg > 0 ? -Math.PI / 2 : Math.PI / 2);
    this.pos = new V3(x, 0, z); this.yaw = h;
    if (this.car) { this.car.g.position.set(x, 0, z); this.car.g.rotation.set(0, h, 0); }
    this.hood = new V3(x + Math.cos(h) * 1.6, 1.1, z - Math.sin(h) * 1.6);
  }
  get ready() { return this.out; }
  update(dt) {
    if (this.closed) { this.done = true; return; }
    let streams = 0;
    for (const u of this.c.units) if (u.callRef === this.c && u.type === 'engine' && u.state === 'on_scene' && u.t > 5 && !this.out) {
      const r = Math.atan2(this.pos.z - u.pos.z, this.pos.x - u.pos.x); _sp.set(u.pos.x + Math.cos(r) * 4, 1.1, u.pos.z + Math.sin(r) * 4);
      waterArc(_sp, this.hood, this.acc, dt, 20); streams++;
    }
    if (!this.out) {
      this.heat = clamp(this.heat + dt * (streams ? -0.02 : 0.004), 0, 1);
      if (this.heat <= 0) { this.out = true; this.outAt = T; const b = PROPS.car(PROPS.burnt); if (b) { b.g.position.copy(this.car ? this.car.g.position : this.pos); b.g.rotation.set(0, this.yaw, 0); PROPS.put(this.car); this.car = b; } }
    }
    const k = this.heat, steam = this.out ? Math.max(0, 1 - (T - this.outAt) / 30) : 0;
    this.acc.f = (this.acc.f || 0) + dt * 14 * k; this.acc.s = (this.acc.s || 0) + dt * (3 * k + 2 * steam);
    const bp = beatP(); if (newBeat(this) && k > 0.05) { const m = musicK(); this.acc.f += 3 * k * m; sparks(this.hood, Math.round(5 * k * m)); }
    if (GLOW.cap && k > 0.02) GLOW.add(_sp.copy(this.hood).setY(this.hood.y + 0.8), 0xff8030, 1.8 * k * flicker(this.pos.x) * (1 + 0.8 * bp), 12);
    while (this.acc.f > 1) { this.acc.f--; _sp.copy(this.hood).add(_sv.set(rand(-0.5, 0.5), 0, rand(-0.5, 0.5))); FX.fire.spawn(_sp, { v: _sv.set(WIND.x * 0.3, rand(2, 3.5), WIND.z * 0.3), s0: 0.9 * (1 + 0.35 * bp), s1: 1.9 * (1 + 0.35 * bp), life: rand(0.5, 0.8), a0: 0.9, color: 0xff8a30 }); }
    while (this.acc.s > 1) { this.acc.s--; const black = Math.random() < 3 * k / (3 * k + 2 * steam + 1e-6); FX.smoke.spawn(_sp.copy(this.hood).setY(2), { v: _sv.set(WIND.x * 0.9, rand(2, 3), WIND.z * 0.9), drag: 0.08, s0: 1.5, s1: 6, life: rand(4, 6), a0: black ? 0.55 : 0.3, color: black ? 0x2a2622 : 0xd8d8d4 }); }
  }
  close() { this.closed = true; PROPS.put(this.car); this.car = null; }
}

/* ---- a crash near the crossing: two cars at the curb at angles, steam, cones ---- */
class CrashScene {
  constructor(c) {
    this.c = c; const s = c.site, sg = siteSg(s), cross = (s.ax === 'ew' ? CITY_LAYOUT.avenues.map(v => v.x) : CITY_LAYOUT.streets.map(v => v.z)).reduce((b, v) => Math.abs(v - s.a) < Math.abs(b - s.a) ? v : b);
    const away = Math.sign(s.a - cross) || 1, base = s.ax === 'ew' ? (sg > 0 ? 0 : Math.PI) : (sg > 0 ? -Math.PI / 2 : Math.PI / 2);
    this.done = false; this.acc = {}; this.cars = []; this.cones = [];
    for (const [d, off, turn] of [[11, ROAD_W / 2 + 0.4, 0.5], [17, ROAD_W / 2 + 0.9, -0.35]]) {
      const car = PROPS.car(PROPS.cars); if (!car) continue;
      const [x, z] = siteXZ(s, cross + away * d, off); car.g.position.set(x, 0, z); car.g.rotation.set(0, base + turn, 0.04); this.cars.push(car);
    }
    const [sx, sz] = siteXZ(s, cross + away * 11, ROAD_W / 2 + 0.4); this.steam = new V3(sx, 1, sz);
    for (const d of [7, 9, 21]) { const [x, z] = siteXZ(s, cross + away * d, ROAD_W / 2 - 1.2); this.cones.push(PROPS.cone(x, z)); }
  }
  get ready() { return true; }
  update(dt) {
    if (this.closed) { this.done = true; return; }
    this.acc.s = (this.acc.s || 0) + dt * (T - this.c.t < 120 ? 1.5 : 0);
    while (this.acc.s > 1) { this.acc.s--; FX.smoke.spawn(this.steam, { v: _sv.set(WIND.x * 0.6, rand(1.2, 2), WIND.z * 0.6), drag: 0.1, s0: 0.8, s1: 3.5, life: rand(3, 4), a0: 0.35, color: 0xe0e0dc }); }
  }
  close() { this.closed = true; for (const c of this.cars) PROPS.put(c); this.cars.length = 0; PROPS.dropCones(this.cones); this.cones.length = 0; }
}

/* ===== Crews: figures standing by their unit on scene (one InstancedMesh, colour per service) ===== */
/* the crews' clothes: legs, legs, torso, arm, arm, (skin), hat or hair (null: hair); the turnout gear tan with a yellow helmet,
   EMS navy with white sleeves, police dark with a peaked cap */
const CREW_LOOK = { fire: { cols: [0xa8865a, 0xa8865a, 0xbe9a64, 0xbe9a64, 0xbe9a64, 0, 0xe8c020], hat: 'helmet' },
  ems: { cols: [0x1c2a48, 0x1c2a48, 0x22345a, 0xe4e6ea, 0xe4e6ea, 0, null], hat: null },
  pd: { cols: [0x1a2232, 0x1a2232, 0x22304a, 0x22304a, 0x22304a, 0, 0x14161c], hat: 'cap' } };
const CREW = {
  mesh: null, n: 60, used: [], fig: [], byUnit: new Map(), rnd: pedRng(0x5eed),   // (its own random numbers: the looks never shift the simulation's sequence)
  /* 60 seven-box figures (pedPose: the walkers' figure) in one InstancedMesh; matrices written only in take / drop */
  build() {
    const m = this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), PED_MAT, this.n * PED_PARTS); m.castShadow = true; m.frustumCulled = false;
    m.instanceMatrix.array.fill(0); m.count = 0;
    for (let i = 0; i < this.n * PED_PARTS; i++) m.setColorAt(i, _pc.setHex(0xffffff));
    for (let i = 0; i < this.n; i++) { this.used.push(false); this.fig.push({ st: 'in', x: 0, y: 0, z: 0, yaw: 0, h: 1, ph: 0, amp: 0, v: 0, arms: 0, hat: null, win: false }); }
    scene.add(m);
  },
  /* a figure of a service at (x, z), turned by yaw (a rotation about y: 0 faces +z); pose 'nozzle': a hose held forward */
  take(svc, x, z, yaw, pose) {
    const i = this.used.indexOf(false); if (i < 0) return null; this.used[i] = true;
    const L = CREW_LOOK[svc] || CREW_LOOK.pd, p = this.fig[i], y = yaw || 0;
    Object.assign(p, { st: 'stand', x, z, yaw: Math.atan2(Math.cos(y), Math.sin(y)), h: 0.95 + this.rnd() * 0.11, arms: pose === 'nozzle' ? 1.35 : 0, hat: L.hat });
    const r = this.rnd, cols = L.cols.slice(); cols[5] = PED_SKIN[Math.floor(r() * PED_SKIN.length)]; if (cols[6] == null) cols[6] = PED_HAIR[Math.floor(r() * 5)];
    for (let k = 0; k < PED_PARTS; k++) this.mesh.setColorAt(i * PED_PARTS + k, _pc.setHex(cols[k]));
    this.mesh.instanceColor.needsUpdate = true; this.put(i);
    return i;
  },
  drop(i) { if (i == null || !this.used[i]) return; this.used[i] = false; this.fig[i].st = 'in'; this.put(i); },
  put(i) {
    pedPose(this.mesh.instanceMatrix.array, i * PED_PARTS * 16, this.fig[i]); this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = (this.used.lastIndexOf(true) + 1) * PED_PARTS;   // (up to the furthest one taken)
  },
  clear() { for (let i = 0; i < this.n; i++) this.drop(i); this.byUnit.clear(); },
  /* a unit standing on scene gets its crew beside it on the sidewalk side (2 for fire / EMS, 1 for police); gone when it leaves */
  update() {
    for (const u of MOVERS) {
      const has = this.byUnit.get(u), on = u.state === 'on_scene' && !u.way && u.t > 3 && !u.noCrew;   // (noCrew: its officer is out on foot — a FootScene's figure)
      if (on && !has) {
        const h = u.pos.h, rx = -Math.sin(h), rz = Math.cos(h), cx = Math.cos(h), cz = Math.sin(h), n = u.spec.svc === 'pd' ? 1 : 2, list = [];
        for (let k = 0; k < n; k++) { const along = (k - (n - 1) / 2) * 2.2 + rand(-0.4, 0.4), side = u.wid / 2 + 1.0 + rand(0, 0.6); list.push(this.take(u.spec.svc, u.pos.x + rx * side + cx * along, u.pos.z + rz * side + cz * along, rand(0, TAU))); }
        this.byUnit.set(u, list);
      } else if (!on && has) { has.forEach(i => this.drop(i)); this.byUnit.delete(u); }
    }
  }
};
