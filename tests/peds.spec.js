// Pedestrians: doors and door-to-door trips (A1)
const { test, expect } = require('./support/harness');

/* (in the page) a point inside a building's footprint */
const SOLID = `(x, z, m) => CITY.solids.some(r => x > r[0] + m && x < r[2] - m && z > r[1] + m && z < r[3] - m)`;

test('every door leads to the sidewalks: its path ends on a walk edge, every corner reaches it, the path stays out of the buildings', async ({ wp }) => {
  await wp.boot();
  const r = await wp.run((SOLID) => {
    const inside = eval(SOLID), out = [], kinds = {};
    if (PED_DOORS.length !== CITY.doors.length) out.push(`${CITY.doors.length - PED_DOORS.length} doors off the sidewalks`);
    for (const D of PED_DOORS) {
      kinds[D.kind] = (kinds[D.kind] || 0) + 1;
      const d = PEDS.distTo(D), far = d.findIndex(v => !(v < 5000)); if (far >= 0) out.push(`${D.kind} ${D.pts[0]}: corner ${far} never gets there`);
      if (!D.park && !inside(D.pts[0][0], D.pts[0][1], 0)) out.push(`${D.kind} ${D.pts[0]}: does not start inside its building`);
      for (let i = 0; i + 1 < D.pts.length; i++) for (let k = 0; k <= 20; k++) {   // along the path: in a building only within 0.6 m of the door
        const [ax, az] = D.pts[i], [bx, bz] = D.pts[i + 1], x = ax + (bx - ax) * k / 20, z = az + (bz - az) * k / 20;
        if (inside(x, z, 0) && Math.hypot(x - D.pts[0][0], z - D.pts[0][1]) > 0.61) { out.push(`${D.kind} ${D.pts[0]}: its path through a building at ${x.toFixed(1)}, ${z.toFixed(1)}`); break; }
      }
    }
    return { out: out.slice(0, 10), kinds };
  }, SOLID);
  expect(r.out).toEqual([]);
  expect(r.kinds).toMatchObject({ home: 26, shop: 6, school: 2, hosp: 2, office: 1, park: 4 });
});

test('people walk door to door: out of a wall, to their goal, in through it; never inside a building, nothing drawn of those inside', async ({ wp }) => {
  test.setTimeout(4 * 60 * 1000);
  await wp.boot({ query: '?hour=10' });
  const g0 = await wp.run(() => __t.geometries());
  const r = await wp.run((SOLID) => {
    const inside = eval(SOLID), out = [], seen = new Set(), A = PEDS.mesh.instanceMatrix.array; let zeroBad = 0, resBad = 0, wBad = 0;
    const t0 = PEDS.trips;
    for (let s = 0; s < 600; s++) {
      const v = __t.sim(1); if (v.violations.length) { out.push(...v.violations.slice(0, 3)); break; }
      for (let i = 0; i < PEDS.n; i++) {
        const p = PEDS.list[i]; seen.add(p.st);
        if (!Number.isFinite(p.x + p.z + p.v + p.yaw)) out.push(`figure ${i}: NaN`);
        const k = p.i * 7 * 16;
        if (p.st === 'in') { for (let j = 0; j < 7 * 16; j++) if (A[k + j] !== 0) { zeroBad++; break; } continue; }
        for (let j = 0; j < 7; j++) if (A[k + j * 16 + 15] !== 1) { wBad++; break; }   // (out of doors: every box a proper matrix — w 1 — or it is not drawn)
        const D = p.door, by = D && Math.hypot(p.x - D.pts[0][0], p.z - D.pts[0][1]) <= 0.62;
        if (inside(p.x, p.z, 0) && !by) out.push(`figure ${i} [${p.st}] inside a building at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      }
      for (const q of PEDS.roles) if (q.st === "in") for (let j = q.i * 7 * 16; j < (q.i + 1) * 7 * 16; j++) if (A[j] !== 0) { resBad++; break; }   // (the reserved slots: empty unless a foot pursuit uses them)
      if (out.length > 5) break;
    }
    return { out: out.slice(0, 8), seen: [...seen], trips: PEDS.trips - t0, zeroBad, resBad, wBad, n: PEDS.n, count: PEDS.mesh.count };
  }, SOLID);
  expect(r.out).toEqual([]);
  expect(r.zeroBad, 'drawn while inside').toBe(0);
  expect(r.resBad, 'something in the reserved slots').toBe(0);
  expect(r.wBad, 'out of doors but not drawn').toBe(0);
  expect(r.seen).toEqual(expect.arrayContaining(['walk', 'path', 'in', 'linger']));
  expect(r.trips, 'trips done in 10 minutes').toBeGreaterThan(25);
  expect(r.count).toBe((3 + r.n) * 7);
  const g1 = await wp.run(() => __t.geometries());
  expect(g1.leaked).toBe(0);
  expect(g1.reach).toBeLessThanOrEqual(g0.reach);
});

test('a trip across town gets there: from a house in the south-east to the school', async ({ wp }) => {
  test.setTimeout(3 * 60 * 1000);
  await wp.boot({ query: '?hour=7.5' });
  const r = await wp.run(() => {
    const p = PEDS.list.find((q, i) => i < PEDS.n && !q.jog), from = PED_DOORS.filter(D => D.kind === 'home').sort((a, b) => (b.pts[0][0] + b.pts[0][1]) - (a.pts[0][0] + a.pts[0][1]))[0];
    const goal = PED_DOORS.find(D => D.kind === 'school');
    CFG.calls = 0; PEDS.gather = E => { E.gathered = true; };   // (no onlookers: a call opened nearby would stop it to watch, then send it elsewhere)
    Object.assign(p, { st: 'in', t: 0, door: null }); PEDS.pickDoor = ((f) => function (tab, not) { return tab === PED_GOALS && this.__fix ? (this.__fix = false, goal) : f.call(this, tab, not); })(PEDS.pickDoor); PEDS.__fix = true;
    p.x = from.pts[0][0]; p.z = from.pts[0][1]; PEDS.leave(p, from);
    const way = PEDS.distTo(goal), t0 = T, d0 = Math.min(PEDS.cost(goal, from.e, from.s), PEDS.cost(goal, from.e.rev, from.e.len - from.s));
    let t = 0; while (p.st !== 'in' && t < 1500) { __t.sim(1); t++; }
    return { st: p.st, at: p.door === goal, took: T - t0, d0 };
  });
  expect(r.st).toBe('in');
  expect(r.at, 'in at the school').toBe(true);
  expect(r.took).toBeLessThan(r.d0 / 1.1 + 240);   // (walking, and waiting at the crossings)
});

test('goals by the hour: mornings to school and the shops, evenings home; the plaza shut at night', async ({ wp }) => {
  await wp.boot();
  const r = await wp.run(() => {
    const tally = (h) => { CFG.timeMode = 'fixed'; CFG.fixedHour = h; const c = {}; for (let i = 0; i < 2000; i++) { const D = PEDS.pickDoor(PED_GOALS, null); const k = D.plaza ? 'plaza' : D.kind; c[k] = (c[k] || 0) + 1; } return c; };
    return { morning: tally(7.5), evening: tally(20), night: tally(2) };
  });
  expect(r.morning.school).toBeGreaterThan(r.morning.home || 0);
  expect(r.evening.home).toBeGreaterThan(1000);
  expect(r.night.plaza || 0).toBe(0);
});

test('no pedestrians with CFG.peds 0', async ({ wp }) => {
  await wp.boot({ query: '?peds=0' });
  const r = await wp.run(() => { __t.sim(20); return { n: PEDS.n, count: PEDS.mesh.count, drawn: Array.from(PEDS.mesh.instanceMatrix.array.subarray(0, PEDS.mesh.count * 16)).some(v => v !== 0) }; });
  expect(r).toEqual({ n: 0, count: 21, drawn: false });
});

test('the peds property: more of them, then none (they go in or off the screen, never vanish in view); PEDS.update well under 0.3 ms at 60', async ({ wp }) => {
  test.setTimeout(4 * 60 * 1000);
  await wp.boot({ query: '?hour=12' });
  const r = await wp.run(() => {
    CFG.calls = 0; __t.sim(30); const n0 = PEDS.n; __t.sim(60);
    const bl = [];
    for (let b = 0; b < 5; b++) { const t0 = performance.now(); for (let i = 0; i < 100; i++) PEDS.update(0.05); bl.push((performance.now() - t0) / 100); }
    const ms = bl.sort((a, b) => a - b)[2], n60 = PEDS.n;
    __t.props({ peds: 120 }); __t.sim(90); const up = PEDS.n;
    __t.props({ peds: 60 }); __t.sim(5);
    __t.props({ peds: 0 }); let vanished = 0;
    for (let s = 0; s < 600 && PEDS.n; s++) { const before = PEDS.list.slice(0, PEDS.n).filter(p => p.st !== 'in' && VIEW.onScreen(new V3(p.x, 1, p.z), 0.12)); __t.sim(1); for (const p of before) if (PEDS.list.indexOf(p) >= PEDS.n && p.st !== 'in' && VIEW.onScreen(new V3(p.x, 1, p.z), 0)) vanished++; }
    return { n0, n60, up, ms, end: PEDS.n, vanished, count: PEDS.mesh.count, cfg: CFG.peds };
  });
  expect(r.n0).toBeGreaterThan(30);
  expect(r.up).toBeGreaterThan(r.n0 + 30);
  expect(r.n60).toBeLessThanOrEqual(60);
  // (the budget is 0.3 ms on a desktop; the shared CI runner — 2 vCPUs, SwiftShader drawing beside it — runs ~3× slower)
  expect(r.ms).toBeLessThan(process.env.CI ? 0.9 : 0.3);
  expect(r).toMatchObject({ end: 0, vanished: 0, count: 21, cfg: 0 });
});

// A2: room on the sidewalks, the scenes shut off, onlookers
test('room on the sidewalks: walkers keep apart (far fewer close pairs than without), those waiting at a corner stand apart', async ({ wp }) => {
  test.setTimeout(4 * 60 * 1000);
  await wp.boot({ query: '?hour=12&peds=150' });
  const r = await wp.run(() => {
    const count = (sec) => { let walk = 0, wait = 0;   // (walking pairs on the move: a queue held up behind a unit parked across the sidewalk is not what this measures)
      for (let s = 0; s < sec; s++) { __t.sim(1);
        const L = PEDS.list.slice(0, PEDS.n).filter(p => p.e && (p.st === 'walk' || p.st === 'wait'));
        for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) < 0.45) { if (L[i].st === 'walk' && L[j].st === 'walk' && L[i].v + L[j].v > 0.1) walk++; if (L[i].st === 'wait' && L[j].st === 'wait') wait++; } }
      return { walk, wait }; };
    __t.sim(60); const on = count(200);
    PEDS.sep = () => {}; const off = count(200);
    return { on, off };
  });
  expect(r.on.walk * 4, `${r.on.walk} close pairs walking with, ${r.off.walk} without`).toBeLessThan(r.off.walk);
  expect(r.on.wait * 8, `${r.on.wait} close pairs waiting with, ${r.off.wait} without`).toBeLessThan(r.off.wait + 10);
});

test('a house fire shuts its sidewalk (nobody turns into it), onlookers watch it from 14 m and more, and all goes back when it is over', async ({ wp }) => {
  test.setTimeout(4 * 60 * 1000);
  await wp.boot({ query: '?hour=12&peds=150' });
  const r = await wp.run(() => {
    CFG.calls = 0; __t.sim(30);
    let c = null; for (let i = 0; i < 40 && !(c && c.scene instanceof FireScene && Math.abs(c.site.house.z) < 100); i++) { if (c) { if (c.scene) c.scene.close(); DISPATCH.calls.length = 0; } c = DISPATCH.newCall('structure'); }   // (a house on an inner row: an outer one sees few passers-by, and they come the long way round)
    const E = PEDS.scenes.find(E => E.S === c.scene), shut = E.shut.length;
    let into = 0, near = 0, maxW = 0, facing = true; const prev = new Map();
    for (let s = 0; s < 150 * 20; s++) {
      __t.sim(0.05);
      for (let i = 0; i < PEDS.n; i++) {
        const p = PEDS.list[i], pe = prev.get(p);
        if (p.e && pe && pe.e !== p.e && pe.e !== p.e.rev && (pe.st === 'walk' || pe.st === 'wait') && p.e.closed && !p.watch) into++;   // (from a corner onto a shut edge — turning back on one is walking out of it)
        prev.set(p, { e: p.e, st: p.st });
        if (p.st === 'watch' && p.watch === E) { if (Math.hypot(p.x - E.ox, p.z - E.oz) < 13.9) near++; if (s % 20 === 0 && p.v < 0.05 && Math.abs(angleWrap(p.yaw - Math.atan2(E.cz - p.z, E.cx - p.x))) > 0.3 && p.t < 35) facing = false; }
      }
      maxW = Math.max(maxW, PEDS.list.slice(0, PEDS.n).filter(p => p.st === 'watch' && p.watch === E).length);   // (this fire's: a call before it may have its own)
    }
    c.scene.close(); __t.sim(2);
    const after = { scenes: PEDS.scenes.length, closed: PEDS.edges.filter(e => e.closed).length, watch: PEDS.list.slice(0, PEDS.n).filter(p => p.watch).length };
    __t.sim(3); after.standing = PEDS.list.slice(0, PEDS.n).filter(p => p.st === 'watch').length;
    return { shut, into, near, maxW, facing, after };
  });
  expect(r.shut).toBeGreaterThan(0);
  expect(r.into, 'turned into the shut sidewalk').toBe(0);
  expect(r.near, 'onlookers closer than 14 m').toBe(0);
  expect(r.maxW, 'onlookers').toBeGreaterThanOrEqual(2);
  expect(r.maxW).toBeLessThanOrEqual(8);
  expect(r.facing, 'onlookers face the fire').toBe(true);
  expect(r.after).toEqual({ scenes: 0, closed: 0, watch: 0, standing: 0 });
});

test('a crash shuts its sidewalk and the crosswalks at its corner; a car fire shuts nothing; no more than 5 / 3 onlookers', async ({ wp }) => {
  test.setTimeout(3 * 60 * 1000);
  await wp.boot({ query: '?hour=12&peds=150' });
  const r = await wp.run(() => {
    CFG.calls = 0; __t.sim(30);
    const m = DISPATCH.newCall('mva'), v = DISPATCH.newCall('vehicle'), Em = PEDS.scenes.find(E => E.S === m.scene), Ev = PEDS.scenes.find(E => E.S === v.scene);
    const shut = { walk: Em.shut.filter(e => e.kind === 'walk').length, cross: Em.shut.filter(e => e.kind === 'cross').length, car: (Ev.shut || []).length };
    let wm = 0, wv = 0;
    for (let s = 0; s < 120; s++) { __t.sim(1); const L = PEDS.list.slice(0, PEDS.n); wm = Math.max(wm, L.filter(p => p.watch === Em).length); wv = Math.max(wv, L.filter(p => p.watch === Ev).length); }
    return { shut, wm, wv };
  });
  expect(r.shut.walk).toBeGreaterThanOrEqual(1);
  expect(r.shut.cross).toBeGreaterThanOrEqual(1);
  expect(r.shut.car).toBe(0);
  expect(r.wm).toBeLessThanOrEqual(5);
  expect(r.wv).toBeLessThanOrEqual(3);
  expect(r.wm + r.wv).toBeGreaterThan(0);
});

// A3: clothes
test('in the rain about 60 % open an umbrella (not the joggers), the arm up; nothing new to compile when it starts; none in winter', async ({ wp }) => {
  test.setTimeout(3 * 60 * 1000);
  await wp.boot({ query: '?hour=12&sky=clear&peds=120' });
  const r = await wp.run(() => {
    __t.sim(20); const was = PEDS.umb.visible;
    CFG.sky = 'rain'; let t = 0; while (WEATHER.rain < 0.5 && t < 400) { __t.sim(2); t += 2; }
    __t.sim(4);
    const U = PEDS.umb; U.visible = false; __t.render(); __t.render(); const prog0 = __t.pipelines();   // (raining, the umbrellas hidden: then shown)
    __t.render(); const dc0 = __t.drawCalls(); U.visible = U.count > 0;
    const L = PEDS.list.slice(0, PEDS.n), out = L.filter(p => p.st !== 'in'), on = out.filter(p => p.uOn);
    __t.render(); const dc1 = __t.drawCalls();
    const A = PEDS.mesh.instanceMatrix.array, armUp = on.every(p => { const k = (p.i * 7 + 4) * 16; return A[k + 13] - p.y > 1.6 * p.h; });   // (the umbrella arm's middle above the shoulder)
    return { was, count: PEDS.umb.count, on: on.length, out: out.filter(p => !p.jog).length, jog: on.filter(p => p.jog).length, prog: __t.pipelines() - prog0, dc: dc1 - dc0, armUp, rain: WEATHER.rain };
  });
  expect(r.was).toBe(false);
  expect(r.count).toBe(r.on);
  expect(r.jog).toBe(0);
  expect(r.on / r.out).toBeGreaterThan(0.4); expect(r.on / r.out).toBeLessThan(0.8);
  expect(r.prog, 'programs compiled for the umbrellas').toBe(0);
  expect(r.dc).toBe(2);   // (the umbrellas and their shadow)
  expect(r.armUp).toBe(true);
});

test('winter: jackets, long sleeves, a hat, a bigger torso; no umbrellas in the snow; back in spring', async ({ wp }) => {
  await wp.boot({ query: '?hour=12&season=winter&sky=rain&peds=80' });
  const r = await wp.run(() => {
    __t.sim(60);
    const c = new THREE.Color(), col = (p, k) => (PEDS.mesh.getColorAt(p.i * 7 + k, c), c.getHex()), p = PEDS.list[0];
    const w = { dressed: PEDS.dressed, torso: col(p, 2) === p.wcols[2], sleeve: col(p, 3) === p.wcols[2], hat: col(p, 6) === p.wcols[6], umb: PEDS.umb.count, win: PEDS.list.every(q => q.win) };
    CFG.season = 'spring'; __t.sim(3);   // (updateEnvironment dresses them for the season)
    return { w, s: { torso: col(p, 2) === p.cols[2], win: PEDS.list.some(q => q.win) } };
  });
  expect(r.w).toEqual({ dressed: 'winter', torso: true, sleeve: true, hat: true, umb: 0, win: true });
  expect(r.s).toEqual({ torso: true, win: false });
});

// A4: vehicles give way to people
test('cars and units on code 1 give way to people on crosswalks and driveways (none drives into one), a hold ends within 10 s; code 3 does not stop for them', async ({ wp }) => {
  test.setTimeout(6 * 60 * 1000);
  await wp.boot({ query: '?hour=12&peds=90' });
  const r = await wp.run(() => {
    const code3 = o => o === SUSPECT || (o.lights && (o.state === 'responding' || o.state === 'transporting' || o.state === 'turnout' || o.state === 'pullout'));
    const out = [], held = new Map(); let holds = 0, longest = 0, c3held = 0, hit3 = 0, still = 0, lw = '';
    const drv = PEDS.edges.reduce((n, e) => n + (e.drv ? e.drv.length : 0), 0);
    for (let s = 0; s < 20 * 60 * 2; s++) { __t.sim(0.5);
      for (const [p, o] of PEDS.overlaps()) {
        if (code3(o)) { hit3++; continue; }
        if (o.spec && Math.abs(o.v) < 0.3) { still++; continue; }   // (a unit standing: one parked over them at code 3, or swung round as it set off — they get out from under it)
        if (out.length < 6) out.push(`${o.cs || 'car ' + o.i} (${o.state}, ${o.v.toFixed(1)} m/s) on a figure at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} (${p.st} ${p.e ? p.e.kind : ''}) at T ${T.toFixed(0)}`);
      }
      const now = new Set(PEDS.veh.filter(o => o.pedHold && Math.abs(o.v) < 0.3));   // (held, standing)
      for (const o of held.keys()) if (!now.has(o)) held.delete(o);
      for (const o of now) { if (!held.has(o)) { held.set(o, T); holds++; } if (T - held.get(o) > longest) { longest = T - held.get(o); lw = (o.cs || 'car ' + o.i) + ' ' + o.state + ' pedT ' + (o.pedT ? (T - o.pedT).toFixed(1) : 0) + ' at ' + o.pos.x.toFixed(1) + ',' + o.pos.z.toFixed(1) + ' T ' + T.toFixed(1); } if (code3(o)) c3held++; }
    }
    return { out, holds, longest, lw, c3held, drv, hit3, still };
  });
  console.log('peds A4:', JSON.stringify(r));
  expect(r.out).toEqual([]);
  expect(r.holds, 'vehicles held for people').toBeGreaterThan(20);
  expect(r.longest, 'the longest hold').toBeLessThan(10.6);
  expect(r.c3held, 'code 3 held for people').toBe(0);
  expect(r.drv, 'driveways across the sidewalks').toBeGreaterThan(10);
});
