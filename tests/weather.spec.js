// The weather: rain, fog, the automatic changes, the thunderstorm (C)
const { test, expect } = require('./support/harness');

test('rain comes on over a minute: streaks fall, the light dims, the street lights come on, the roads shine; and it clears', async ({ wp }) => {
  test.setTimeout(3 * 60 * 1000);
  await wp.boot({ query: '?hour=13&season=summer&sky=clear' });
  await wp.sim(2);
  const clear = await wp.run(() => ({ si: sunLight.intensity, lights: ENV.lightsOn, wet: ENV.wet, visible: WEATHER.mesh.visible }));
  expect(clear).toMatchObject({ lights: 0, wet: 0, visible: false });
  await wp.run(() => { CFG.sky = 'rain'; });
  const r = await wp.sim(70);
  expect(r.violations).toEqual([]);
  const rain = await wp.run(() => {
    const M = WEATHER.mesh, P = M.geometry.attributes.position.array, n = M.geometry.drawRange.count / 2; let bad = 0, near = 0;
    for (let i = 0; i < n; i++) {
      const y = P[i * 6 + 1];
      if (!Number.isFinite(P[i * 6]) || !Number.isFinite(y) || y < -3 || y > 62) bad++;
      if (Math.abs(P[i * 6] - CAM_TGT.x) < 200 && Math.abs(P[i * 6 + 2] - CAM_TGT.z) < 200) near++;
    }
    return { k: WEATHER.rain, si: sunLight.intensity, lights: ENV.lightsOn, wet: ENV.wet, visible: M.visible, n, bad, near, max: RAIN_BASE };   // (a plain rain: RAIN_BASE of the pool, a storm all of it)
  });
  expect(rain.k).toBe(1);
  expect(rain.wet).toBe(1);
  expect(rain.visible).toBe(true);
  expect(rain.n).toBe(rain.max);
  expect(rain.bad).toBe(0);
  expect(rain.near).toBeGreaterThan(rain.n * 0.2);
  expect(rain.si).toBeLessThan(clear.si * 0.5);
  expect(rain.lights).toBeGreaterThan(0.4);
  await wp.run(() => { CFG.sky = 'clear'; });
  await wp.sim(70);
  expect(await wp.run(() => ({ k: WEATHER.rain, visible: WEATHER.mesh.visible, wet: ENV.wet }))).toEqual({ k: 0, visible: false, wet: 0 });
});

test('fog closes in; winter "rain" is a thicker snowfall, not streaks', async ({ wp }) => {
  test.setTimeout(3 * 60 * 1000);
  await wp.boot({ query: '?hour=9&season=winter&sky=clear' });
  await wp.sim(2);
  const far0 = await wp.run(() => scene.fog.far);
  await wp.run(() => { CFG.sky = 'fog'; WEATHER.fog = 1; });
  await wp.sim(2);
  expect(await wp.run(() => scene.fog.far)).toBeLessThan(far0 - 300);
  await wp.run(() => { CFG.sky = 'rain'; WEATHER.fog = 0; WEATHER.rain = 1; });
  await wp.sim(5);
  expect(await wp.run(() => WEATHER.mesh.visible)).toBe(false);
});

test('auto: the weather rolls on its timer; crashes are likelier in the rain', async ({ wp }) => {
  test.setTimeout(60 * 1000);
  await wp.boot({ query: '?hour=9&season=summer&sky=auto' });
  const r = await wp.run(() => {
    const seen = {};
    for (let i = 0; i < 400; i++) { WEATHER.timer = 0; WEATHER.update(0.01); seen[WEATHER.kind] = (seen[WEATHER.kind] || 0) + 1; }
    const count = () => { let m = 0; for (let i = 0; i < 3000; i++) { const k = DISPATCH.pickType(); if (k && INCIDENT_TYPES[k].kind === 'mva') m++; } return m; };
    WEATHER.rain = 0; const dry = count();
    WEATHER.rain = 1; const wet = count();
    WEATHER.rain = 0;
    return { seen, dry, wet };
  });
  expect(r.seen.clear).toBeGreaterThan(150);
  expect(r.seen.rain).toBeGreaterThan(30);
  expect(r.seen.fog).toBeGreaterThan(10);
  expect(r.wet).toBeGreaterThan(r.dry * 1.3);
});

test('a thunderstorm: it builds up, heavier slanting rain, the warning on the CAD, the board says Storm; lightning flashes the sky and puts it back exactly, the bolt drawn only meanwhile, nothing compiles', async ({ wp }) => {
  await wp.boot({ query: '?hour=15&season=summer&sky=storm' });
  await wp.run(() => { __t.render(); __t.render(); });
  const p0 = await wp.run(() => __t.pipelines());
  await wp.sim(75);
  const s = await wp.run(() => ({ storm: WEATHER.storm, rain: WEATHER.rain, drops: WEATHER.mesh.geometry.drawRange.count / 2, day: document.getElementById('daystate').textContent,
    log: RADIO.log.map(l => l.text) }));
  expect(s.storm).toBeGreaterThan(0.99);
  expect(s.rain).toBeGreaterThan(0.99);
  expect(s.drops, 'more drops than a plain rain (1600)').toBeGreaterThan(2000);
  expect(s.day).toContain('Storm');
  expect(s.log.some(t => /^WX ALERT: SEVERE THUNDERSTORM WARNING UNTIL \d{4}$/.test(t)), s.log.join('\n')).toBe(true);
  expect(s.log).toContain('AIR 1 GROUNDED, WX');
  // a minute of it: the flashes (2–4 pulses within ~0.4 s), the sky light with them, back to its base after
  const r = await wp.run(() => {
    CFG.calls = 0; let max = 0, bolts = 0, hemiMax = 0, base = 0, seen = 0, after = true, pulses = 0, last = 0, rising = false;
    for (let i = 0; i < 1400; i++) {   // (70 s)
      __t.sim(0.05); const f = WEATHER.flash;
      if (f > max) max = f; if (WEATHER.bolt.visible) { bolts++; if (!seen++) { __t.render(); } }
      if (f > 0) hemiMax = Math.max(hemiMax, hemi.intensity / LIGHTNING.hemi);
      if (f > last + 0.05 && !rising) { pulses++; rising = true; } else if (f < last) rising = false; last = f;
      if (f === 0 && Math.abs(hemi.intensity - LIGHTNING.hemi) > 1e-9) after = false;
    }
    return { max, bolts, hemiMax, after, pulses };
  });
  expect(r.max, 'lightning').toBeGreaterThan(0.5);
  expect(r.bolts, 'the bolt drawn only around the flash').toBeGreaterThan(0);
  expect(r.bolts).toBeLessThan(200);
  expect(r.hemiMax, 'the sky light flares with it').toBeGreaterThan(2);
  expect(r.after, 'back to the base once the flash is over').toBe(true);
  expect(r.pulses, 'flickers: a few pulses each').toBeGreaterThanOrEqual(2);
  expect(await wp.run(() => { __t.render(); return __t.pipelines(); }), 'no compiles: the bolt and the storm were warmed').toBe(p0);
});

test('in the storm the helicopters stay down: no Air 1 on a search, no medevac calls, an entrapment\'s patient goes by ambulance', async ({ wp }) => {
  test.setTimeout(4 * 60 * 1000);
  await wp.boot({ query: '?hour=15&season=summer&sky=storm' });
  await wp.run(() => { CFG.calls = 0; WEATHER.storm = WEATHER.rain = 1; });
  const r = await wp.run(() => {
    const picks = {}; for (let i = 0; i < 3000; i++) { const k = DISPATCH.pickType(); picks[k] = (picks[k] || 0) + 1; }
    const s = DISPATCH.newCall('search'), e = DISPATCH.newCall('entrapment');
    return { medevac: picks.medevac || 0, searchNeed: s.need.slice(), sid: s.id, eid: e.id };
  });
  expect(r.medevac, 'no medevac flights').toBe(0);
  expect(r.searchNeed).not.toContain('air1');
  await wp.until(() => { const c = DISPATCH.calls.find(c => c.key === 'entrapment'); return c && c.status === 'closed'; }, 900);
  const e = await wp.run(() => { const c = DISPATCH.calls.find(c => c.key === 'entrapment') || {}; return { need: c.need, transported: !!c.transported, helis: HELIS.map(h => h.state), log: RADIO.log.map(l => l.text) }; });
  expect(e.need).not.toContain('medevac');
  expect(e.transported, 'the medic takes the patient').toBe(true);
  expect(e.helis).toEqual(['quarters', 'quarters']);
});

test('the storm weighs the calls: more crashes and fire alarms than on a clear day', async ({ wp }) => {
  await wp.boot({ query: '?hour=15&season=summer' });
  const r = await wp.run(() => {
    const tally = st => { WEATHER.storm = st; WEATHER.rain = st; const c = {}; for (let i = 0; i < 4000; i++) { const t = INCIDENT_TYPES[DISPATCH.pickType()]; c[t.kind] = (c[t.kind] || 0) + 1; } return c; };
    return { clear: tally(0), storm: tally(1) };
  });
  expect(r.storm.mva).toBeGreaterThan(r.clear.mva * 2);
  expect(r.storm.alarm).toBeGreaterThan(r.clear.alarm * 1.4);
});

test('lightning strikes a house on (or by) the screen: a structure fire called in there, with its own line', async ({ wp }) => {
  await wp.boot({ query: '?hour=15&season=summer&sky=storm' });
  const r = await wp.run(() => {
    CFG.calls = 0; WEATHER.storm = WEATHER.rain = 1; const h = DISPATCH.lightning(); __t.sim(4);
    const c = DISPATCH.calls.find(c => c.lightning);
    return { h: !!h, key: c && c.key, house: c && !!c.site.house, on: c && VIEW.onScreen(new V3(c.site.house.x, 4, c.site.house.z), 0.5), log: RADIO.log.map(l => l.text) };
  });
  expect(r.h).toBe(true);
  expect(r.key).toBe('structure');
  expect(r.house && r.on).toBe(true);
  expect(r.log.some(t => /lightning/i.test(t)), r.log.join('\n')).toBe(true);
});

test('a blizzard in winter: twice the snow, no rain streaks, no lightning, the board says Blizzard; fewer people out in a storm', async ({ wp }) => {
  await wp.boot({ query: '?hour=15&season=winter&sky=storm' });
  await wp.sim(75);
  const r = await wp.run(() => {
    let flash = 0, n0 = 0; const w = TERRAIN.weather;
    for (let i = 0; i < 600; i++) { __t.sim(0.05); flash = Math.max(flash, WEATHER.flash); }
    const live = () => { let n = 0; for (let i = 0; i < w.n; i++) if (w.life[i] > 0) n++; return n; };
    n0 = live(); WEATHER.storm = 0; WEATHER.kind = 'rain'; CFG.sky = 'rain'; __t.sim(12); const n1 = live();
    return { flash, streaks: WEATHER.mesh.visible, day0: null, n0, n1 };
  });
  expect(r.flash).toBe(0);
  expect(r.streaks).toBe(false);
  expect(r.n0, 'a blizzard: about twice the snow in the air').toBeGreaterThan(r.n1 * 1.5);
  const p = await wp.run(() => { CFG.sky = 'storm'; WEATHER.kind = 'storm'; WEATHER.storm = 1; WEATHER.rain = 1; updateUI(); const d = document.getElementById('daystate').textContent;
    const a = PEDS.wanted(); WEATHER.storm = 0; const b = PEDS.wanted(); return { d, a, b }; });
  expect(p.d).toContain('Blizzard');
  expect(p.a).toBeLessThan(p.b * 0.3 + 1);
});

test('auto: a storm is a rare roll, mostly in the afternoon, never in winter; it gives way to rain', async ({ wp }) => {
  await wp.boot({ query: '?hour=15&season=summer' });
  const r = await wp.run(() => {
    const share = () => { let n = 0; for (let i = 0; i < 4000; i++) if (WEATHER.roll() === 'storm') n++; return n / 4000; };
    const pm = share(); CFG.fixedHour = 9; const am = share(); CFG.fixedHour = 15; CFG.season = 'winter'; updateEnvironment(); const win = share();
    CFG.season = 'summer'; updateEnvironment();
    WEATHER.kind = 'storm'; WEATHER.after = 'rain'; WEATHER.timer = 0.01; __t.sim(0.1);
    return { pm, am, win, next: WEATHER.kind };
  });
  expect(r.pm).toBeGreaterThan(0.06); expect(r.pm).toBeLessThan(0.12);
  expect(r.am).toBeLessThan(0.05);
  expect(r.win).toBe(0);
  expect(r.next).toBe('rain');
});
