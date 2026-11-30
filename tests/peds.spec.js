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
    const inside = eval(SOLID), out = [], seen = new Set(), A = PEDS.mesh.instanceMatrix.array; let zeroBad = 0, resBad = 0;
    const t0 = PEDS.trips;
    for (let s = 0; s < 600; s++) {
      const v = __t.sim(1); if (v.violations.length) { out.push(...v.violations.slice(0, 3)); break; }
      for (let i = 0; i < PEDS.n; i++) {
        const p = PEDS.list[i]; seen.add(p.st);
        if (!Number.isFinite(p.x + p.z + p.v + p.yaw)) out.push(`figure ${i}: NaN`);
        const k = p.i * 7 * 16;
        if (p.st === 'in') { for (let j = 0; j < 7 * 16; j++) if (A[k + j] !== 0) { zeroBad++; break; } continue; }
        const D = p.door, by = D && Math.hypot(p.x - D.pts[0][0], p.z - D.pts[0][1]) <= 0.62;
        if (inside(p.x, p.z, 0) && !by) out.push(`figure ${i} [${p.st}] inside a building at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      }
      for (let j = 0; j < 3 * 7 * 16; j++) if (A[j] !== 0) { resBad++; break; }   // (the pursuit's slots stay empty)
      if (out.length > 5) break;
    }
    return { out: out.slice(0, 8), seen: [...seen], trips: PEDS.trips - t0, zeroBad, resBad, n: PEDS.n, count: PEDS.mesh.count };
  }, SOLID);
  expect(r.out).toEqual([]);
  expect(r.zeroBad, 'drawn while inside').toBe(0);
  expect(r.resBad, 'something in the reserved slots').toBe(0);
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
