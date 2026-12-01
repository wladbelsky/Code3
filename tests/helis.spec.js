// Helicopters: Air 1 over a search, Medevac 1 to a landing zone and the patient to the roof, out of town and back
const { test, expect } = require('./support/harness');

test('Air 1: spins up, orbits over the search with its light on the ground at night, then lands back on its pad', async ({ wp }) => {
  await wp.boot({ query: '?hour=23' });
  await wp.run(() => { CFG.calls = 0; DISPATCH.newCall('search'); });
  const c = await wp.run(() => DISPATCH.calls[0].units.map(u => u.short));
  expect(c).toContain('AIR1');
  const up = await wp.until(() => HELIS[0].state === 'on_scene', 200);
  expect(up.violations).toEqual([]);
  expect(up.done, 'overhead').toBe(true);
  await wp.sim(20);
  const o = await wp.run(() => {
    const h = HELIS[0], g = h.goal, sl = h.model.sl, p = new THREE.Vector3(), d = new THREE.Vector3();
    h.model.group.updateMatrixWorld(); sl.holder.getWorldPosition(p); d.set(0, 0, 1).transformDirection(sl.holder.matrixWorld);
    const hit = p.clone().addScaledVector(d, -p.y / d.y);   // where the beam meets the ground
    return { r: Math.hypot(h.pos.x - g.x, h.pos.z - g.z), y: h.pos.y, light: sl.enabled, cone: sl.cone.material.userData.uOpacity.value, off: Math.hypot(hit.x - g.x, hit.z - g.z) };
  });
  expect(o.r).toBeGreaterThan(28); expect(o.r).toBeLessThan(50);
  expect(o.y).toBeGreaterThan(38);
  expect(o.light).toBeGreaterThan(0.9); expect(o.cone).toBeGreaterThan(0.1);
  expect(o.off, 'the beam on the ground near the call').toBeLessThan(16);
  const home = await wp.until(() => DISPATCH.calls[0].status === 'closed' && HELIS[0].state === 'quarters' && HELIS[0].rpm === 0, 600);
  expect(home.violations).toEqual([]);
  expect(home.done).toBe(true);
  const log = await wp.run(() => RADIO.log.map(l => l.who + ': ' + l.text).join('\n'));
  expect(log).toContain('AIR1  ONSC');
  expect(log).toMatch(/Air 1: .*(overhead|orbit|on scene)/);
  expect(await wp.stuck()).toEqual([]);
});

test('Medevac 1: asked for on an entrapment, lands at the nearest LZ, flies the patient to the roof and stays there', async ({ wp }) => {
  await wp.boot();
  await wp.run(() => { CFG.calls = 0; DISPATCH.newCall('entrapment'); });
  const req = await wp.until(() => DISPATCH.calls[0].units.some(u => u.type === 'medevac'), 300);
  expect(req.done, 'requested by the first unit in').toBe(true);
  const lz = await wp.until(() => HELIS[1].state === 'on_scene', 300);
  expect(lz.violations).toEqual([]);
  expect(lz.done, 'on the ground at the LZ').toBe(true);
  const at = await wp.run(() => { const h = HELIS[1], l = lzFor(DISPATCH.calls[0].site); return { d: Math.hypot(h.pos.x - l.x, h.pos.z - l.z), y: h.pos.y, ph: h.ph }; });
  expect(at.d).toBeLessThan(0.5); expect(at.y).toBeCloseTo(0, 2); expect(at.ph).toBe('ground');
  const roof = await wp.until(() => HELIS[1].state === 'at_hospital', 500);
  expect(roof.violations).toEqual([]);
  expect(roof.done, 'on the roof with the patient').toBe(true);
  const done = await wp.until(() => DISPATCH.calls[0].status === 'closed' && HELIS[1].state === 'quarters' && UNITS.every(u => u.state === 'quarters'), 900);
  expect(done.violations).toEqual([]);
  expect(done.done).toBe(true);
  const log = await wp.run(() => RADIO.log.map(l => l.text).join('\n'));
  expect(log).toContain('MDV1  TRAN');
  expect(log).toMatch(/High School Field|Park Lawn/);
  for (const l of log.split('\n')) expect(l, 'unfilled placeholder').not.toMatch(/\{\w\}/);
});

test('Medevac 1 out of town: off the screen and hidden, back with the patient, on the roof', async ({ wp }) => {
  await wp.boot();
  await wp.run(() => { CFG.calls = 0; DISPATCH.newCall('medevac'); });
  const gone = await wp.until(() => HELIS[1].state === 'away', 300);
  expect(gone.done).toBe(true);
  expect(await wp.run(() => HELIS[1].model.group.visible)).toBe(false);
  const back = await wp.until(() => DISPATCH.calls[0].status === 'closed' && HELIS[1].state === 'quarters', 600);
  expect(back.violations).toEqual([]);
  expect(back.done).toBe(true);
  expect(await wp.run(() => [HELIS[1].model.group.visible, HELIS[1].pos.distanceTo(HELIS[1].pad)])).toEqual([true, 0]);
});

test('no medevac call while Medevac 1 is out', async ({ wp }) => {
  await wp.boot();
  await wp.run(() => { CFG.calls = 0; DISPATCH.newCall('medevac'); });
  expect(await wp.run(() => DISPATCH.free('medevac').length)).toBe(0);
  const types = await wp.run(() => { const r = new Set(); for (let i = 0; i < 300; i++) r.add(DISPATCH.pickType()); return [...r]; });
  expect(types).not.toContain('medevac');
});

test('volumetric beam: the beam pass lights the air along Air 1\'s searchlight at night, more in fog, stops at the scene; off (and bloom off): the old cone, the plain renderer', async ({ wp }) => {
  await wp.boot({ query: '?hour=23' });
  await wp.run(() => { CFG.calls = 0; DISPATCH.newCall('search'); });
  await wp.until(() => HELIS[0].state === 'on_scene', 200);
  await wp.sim(20);
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const r = await wp.run(() => {
    const h = HELIS[0]; CAM_TGT.set(h.pos.x, 0, h.pos.z); updateCamera();
    const s = h.model.sl, at = f => { s.holder.updateWorldMatrix(true, false); const w = s.holder.localToWorld(new THREE.Vector3(0, 0, s.o.len * f)).project(camera);
      return [(w.x + 1) / 2 * innerWidth - 4, (1 - w.y) / 2 * innerHeight - 4]; };
    const look = f => { const [x, y] = at(f); __t.render(); return __t.sample(x, y, 8, 8); };
    const out = { pipe: PIPE.on, vol: s.vol.visible, cone: s.cone.visible }, d0 = BEAM.density.value;
    BEAM.density.value = 0; out.off = look(0.2);
    BEAM.density.value = 1; out.on = look(0.2);
    BEAM.density.value = 2; out.fog = look(0.2);
    // the scene's depth closes the ray: with the far plane pulled in, the scene is "in front" everywhere
    const f0 = BEAM.far.value; BEAM.far.value = BEAM.near.value; out.hidden = look(0.2); BEAM.far.value = f0;
    BEAM.density.value = d0;
    return out;
  });
  expect(r.pipe, 'render pipeline on (Volumetric light is on by default)').toBe(true);
  expect(r.vol, 'the volumetric twin is shown').toBe(true);
  expect(r.cone, 'the old cone is not').toBe(false);
  expect(lum(r.on), `beam ${r.on} over ${r.off}`).toBeGreaterThan(lum(r.off) + 12);
  expect(lum(r.fog), 'denser in fog').toBeGreaterThan(lum(r.on) + 5);
  expect(Math.abs(lum(r.hidden) - lum(r.off)), `behind the scene: no beam ${r.hidden} vs ${r.off}`).toBeLessThan(2);
  const p0 = await wp.run(() => __t.pipelines());
  await wp.sim(5);
  await wp.run(() => __t.render());
  expect(await wp.run(() => __t.pipelines()), 'nothing compiles with the beam on').toBe(p0);
  const off = await wp.run(() => { CFG.volumetric = false; CFG.bloom = false; updatePipeline(); step(0.05); const s = HELIS[0].model.sl; return { pipe: PIPE.on, vol: s.vol.visible, cone: s.cone.visible }; });
  expect(off).toEqual({ pipe: false, vol: false, cone: true });
});
