// A foot pursuit (A5): a patrol's stop on the sidewalk, the runner and the officer, the car round to cut him off, Air 1
const { test, expect } = require('./support/harness');

test('a foot pursuit: he runs over the corners and a crosswalk, the officer after him, the car goes round, he is caught, both get in, all is cleared', async ({ wp }) => {
  test.setTimeout(5 * 60 * 1000);
  await wp.boot({ query: '?hour=12' });
  await wp.run(() => { CFG.calls = 0; const c = DISPATCH.newCall('foot'); c.scene.wantAir = true; window.__c = c; });
  const run = await wp.until(() => __c.scene.ph === 'run', 120);
  expect(run.violations).toEqual([]);
  expect(run.done, 'he runs').toBe(true);
  const r0 = await wp.run(() => {
    const S = __c.scene, A = PEDS.mesh.instanceMatrix.array, drawn = k => A.slice(k * 7 * 16, (k + 1) * 7 * 16).some(v => v !== 0);
    __t.sim(1); const s0 = S.sus.s, c0 = S.cop.s, gap0 = s0 - c0; __t.sim(2);   // (up to speed first)
    return { cross: S.P.path.filter(e => e.kind === 'cross').length, edges: S.P.path.length, v: (S.sus.s - s0) / 2, drawn: [0, 1].map(drawn), onRoad: PEDS.road.filter(p => p.role).length,
      corners: S.P.path.slice(0, -1).every(e => VIEW.onScreen(new V3(e.b.x, 0, e.b.z), 0.06)), gap0, u: S.u.callRef === __c };
  });
  expect(r0.cross).toBeGreaterThanOrEqual(1);
  expect(r0.cross).toBeLessThanOrEqual(2);
  expect(r0.edges).toBeGreaterThanOrEqual(3);
  expect(r0.edges).toBeLessThanOrEqual(6);
  expect(r0.v).toBeGreaterThan(4.3);
  expect(r0.v).toBeLessThan(5.2);
  expect(r0.drawn, 'both figures drawn').toEqual([true, true]);
  expect(r0.onRoad, 'the drivers see them').toBe(2);
  expect(r0.u).toBe(true);
  const car = await wp.until(() => __c.scene.moved, 10);
  expect(car.done).toBe(true);
  const r1 = await wp.run(() => { const S = __c.scene; return { st: S.u.state, lights: S.u.lights, ref: S.u.callRef === __c, patrols: __c.need.filter(t => t === 'patrol').length, near: Math.hypot(S.u.call.curb[0] - S.pts[S.pts.length - 1][0], S.u.call.curb[1] - S.pts[S.pts.length - 1][1]), air: __c.units.some(u => u.air) }; });
  expect(r1).toMatchObject({ st: 'responding', lights: true, ref: true, patrols: 2, air: true });
  expect(r1.near, 'the car to the end of his route').toBeLessThan(40);
  // the officer keeps 0–12 m behind him; Air 1's orbit is on him
  const r2 = await wp.run(() => {
    const S = __c.scene, air = HELIS.find(h => h.type === 'air1'); let gapMax = 0, follow = 0, n = 0;
    while (S.ph === 'run' && n++ < 2400) { __t.sim(0.05); if (S.ph !== 'run') break; gapMax = Math.max(gapMax, S.sus.s - S.cop.s); if (air.goal && air.goal.follow && Math.hypot(air.goal.x - S.sus.x, air.goal.z - S.sus.z) < 1) follow++; }
    return { ph: S.ph, kneel: S.sus.kneel, gapMax, follow };
  });
  expect(r2).toMatchObject({ ph: 'down', kneel: true });
  expect(r2.gapMax).toBeLessThan(14);
  expect(r2.follow, 'Air 1 follows the runner').toBeGreaterThan(0);
  const walk = await wp.until(() => __c.scene.ph === 'done', 150);
  expect(walk.violations).toEqual([]);
  expect(walk.done, 'both in the car').toBe(true);
  const end = await wp.until(() => __c.status === 'closed' && [...UNITS, ...HELIS].every(u => u.state === 'quarters'), 400);
  expect(end.violations).toEqual([]);
  expect(end.done, 'closed, everyone home').toBe(true);
  const r3 = await wp.run(() => ({ roles: PEDS.roles.map(r => r.st), slots: PEDS.mesh.instanceMatrix.array.slice(0, 3 * 7 * 16).every(v => v === 0), crew: UNITS.filter(u => u.noCrew).length,
    log: RADIO.log.map(l => l.text), foot: RADIO.log.some(l => /foot|running|fled/i.test(l.text)) }));
  expect(r3.roles).toEqual(['in', 'in', 'in']);
  expect(r3.slots, 'the reserved slots empty again').toBe(true);
  expect(r3.crew).toBe(0);
  for (const l of r3.log) expect(l, 'unfilled placeholder').not.toMatch(/\{\w\}/);
});

test('no second foot pursuit while one is running', async ({ wp }) => {
  await wp.boot({ query: '?hour=12' });
  const r = await wp.run(() => { CFG.calls = 0; const before = footReady(); DISPATCH.newCall('foot'); let any = 0; for (let i = 0; i < 2000; i++) if (DISPATCH.pickType() === 'foot') any++; return { before, after: footReady(), any }; });
  expect(r).toEqual({ before: true, after: false, any: 0 });
});
