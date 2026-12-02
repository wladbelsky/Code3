// Start-up: the page boots cleanly in Wallpaper Engine mode and in a plain browser, the town is built
const { test, expect } = require('./support/harness');

test('boots in Wallpaper Engine mode with WebGL and the whole town', async ({ wp }) => {
  await wp.boot();
  const info = await wp.run(() => ({
    webgl: !!(renderer.backend.gl || renderer.backend.device),
    houses: CITY.houses.length, addrs: new Set(CITY.houses.map(h => h.addr)).size,
    bays: CITY.bays.length, stalls: CITY.stalls.length, signals: CITY.signals.length,
    signs: CITY.signs.map(s => s.text(CFG.townName))
  }));
  expect(info.webgl).toBe(true);
  expect(info.houses).toBe(24);
  expect(info.addrs, 'every house has its own address').toBe(info.houses);
  expect(info.bays).toBe(CITY_BAYS);
  expect(info.stalls).toBeGreaterThan(20);
  expect(info.signals, 'two heads on each corner of the four signal crossings').toBe(4 * 4 * 2);
  expect(info.signs.join('|')).toContain('FAIRHAVEN FIRE DEPT · STATION 12');
});
const CITY_BAYS = 6;

test('the splash screen hides after the start-up window', async ({ wp }) => {
  await wp.boot({ splash: true });
  expect(await wp.run(() => document.getElementById('splash').classList.contains('off'))).toBe(false);
  await wp.sim(3.5);
  expect(await wp.run(() => { const s = document.getElementById('splash'); return !s || s.classList.contains('off'); })).toBe(true);
});

test('boots in a normal browser with the settings drawer and stays clean for a minute', async ({ wp }) => {
  await wp.boot({ we: false });
  const r = await wp.run(() => ({ demo: AUD.demo, buttons: document.querySelectorAll('button').length }));
  expect(r.demo).toBe(true);
  expect(r.buttons, 'the settings drawer adds its controls').toBeGreaterThan(5);
  const res = await wp.sim(60);
  expect(res.violations).toEqual([]);
});

test('the settings button is clear of the panel and the terminal, wherever they are', async ({ wp }) => {
  await wp.boot({ we: false });
  const hits = await wp.run(() => {
    const box = id => document.getElementById(id).getBoundingClientRect(), out = [], panel = document.getElementById('panel'), cad = document.getElementById('cad');
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    for (const p of ['tl', 'tr', 'bl', 'br']) for (const t of ['tl', 'tr', 'bl', 'br']) {
      panel.className = 'pos-' + p; cad.className = 'pos-' + t;
      const g = box('cfgGear');
      if (hit(g, box('panel')) || hit(g, box('cad'))) out.push(p + '/' + t);
    }
    return out;
  });
  expect(hits).toEqual([]);
});

test('perfReport: frame / CPU times, draw calls, triangles and the scene state over a few frames; perfFlags keeps its switches', async ({ wp }) => {
  await wp.boot();
  const r = await wp.page.evaluate(async () => {
    const p = perfReport(0.4); let ms = 1000; lastMs = ms;
    const iv = setInterval(() => { ms += 16.7; frame(ms); }, 10);
    const out = await p; clearInterval(iv);
    const saved = perfFlags({ gputime: true }), stored = localStorage.getItem('code3-perf'); perfFlags({});
    return { out, saved, stored, left: PERF.recs.length };
  });
  expect(r.out.three).toBe('r187');
  expect(r.out.frames).toBeGreaterThan(5);
  expect(r.out.fps).toBeGreaterThan(50);
  expect(r.out.drawCalls).toBeGreaterThan(20);
  expect(r.out.triangles).toBeGreaterThan(1000);
  expect(r.out.cpuMs).toBeGreaterThan(0);
  expect(r.out.simRate).toBeGreaterThan(0);
  expect(typeof r.out.gpuMs).toBe('string');   // (not asked for: how to switch it on)
  expect(r.stored).toBe('{"gputime":true}');
  expect(r.saved).toContain('reload');
  expect(r.left).toBe(0);
});

test('no shader compiles after the warm-up: a night with calls, lights and rain renders with the programs already built', async ({ wp }) => {
  await wp.boot({ query: '?hour=22&sky=rain' });
  await wp.run(() => __t.render()); const p0 = await wp.run(() => { __t.render(); return __t.pipelines(); });
  await wp.run(() => { DISPATCH.newCall('structure'); DISPATCH.newCall('search'); DISPATCH.newCall('vehicle'); });
  for (let i = 0; i < 6; i++) await wp.run(() => { __t.sim(15); __t.render(); });
  const p1 = await wp.run(() => __t.pipelines());
  expect(p1).toBe(p0);
});

test('the effects run only when they show: by day neither, at night bloom, with Air 1\'s beam lit the beam pass too; switching compiles nothing', async ({ wp }) => {
  await wp.boot({ query: '?hour=12' });
  await wp.run(() => { __t.render(); __t.render(); });
  const p0 = await wp.run(() => __t.pipelines());
  const day = await wp.run(() => { __t.render(); return PIPE.use; });
  await wp.run(() => { CFG.fixedHour = 23; __t.sim(2); DISPATCH.newCall('search'); });
  await wp.until(() => HELIS[0].model.sl.vol.visible, 120);
  const night = await wp.run(() => { __t.render(); return { use: PIPE.use, p: __t.pipelines() }; });
  expect(day, 'by day: just the scene pass').toBe('');
  expect(night.use, 'at night with the beam lit').toBe('vb');
  expect(night.p, 'no compiles switching').toBe(p0);
});

test('bloom: something brighter than the threshold glows round its edge at night, the dark stays as it was; off: the plain renderer', async ({ wp }) => {
  await wp.boot({ query: '?hour=0' });
  await wp.sim(2);
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const r = await wp.run(() => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4) }));
    m.position.set(CAM_TGT.x, 25, CAM_TGT.z); scene.add(m);
    const s = m.position.clone().project(camera), cx = (s.x + 1) / 2 * innerWidth, cy = (1 - s.y) / 2 * innerHeight;
    const look = () => { __t.render(); return { near: __t.sample(cx + 22, cy - 3, 6, 6), far: __t.sample(40, 40, 8, 8), core: __t.sample(cx - 2, cy - 2, 4, 4) }; };
    const on = look(); CFG.bloom = false; updatePipeline(); const off = look(); CFG.bloom = true; updatePipeline();
    scene.remove(m); m.geometry.dispose(); m.material.dispose();
    return { on, off, pipe: PIPE.on, th: PIPE.bloom && PIPE.bloom.threshold.value };
  });
  expect(r.pipe).toBe(true);
  expect(r.th, 'a lower threshold at night').toBeLessThan(0.8);
  expect(lum(r.on.near), `glow beside it ${r.on.near} vs ${r.off.near}`).toBeGreaterThan(lum(r.off.near) + 8);
  expect(Math.abs(lum(r.on.far) - lum(r.off.far)), 'the dark unchanged').toBeLessThan(3);
  expect(lum(r.on.core), 'the bright core rolls off to white, no colour clipping').toBeGreaterThan(240);
});

test('shadows follow the weather: full in clear sun, fainter in rain, fog and at dusk', async ({ wp }) => {
  await wp.boot({ query: '?hour=12' });
  const r = await wp.run(() => {
    const at = (rain, fog, hour) => { WEATHER.rain = rain; WEATHER.fog = fog; CFG.timeMode = 'fixed'; CFG.fixedHour = hour; updateEnvironment(); return sunLight.shadow.intensity; };
    return { clear: at(0, 0, 12), rain: at(1, 0, 12), fog: at(0, 1, 12), dusk: at(0, 0, 18.6) };
  });
  expect(r.clear).toBeGreaterThan(0.95);
  expect(r.rain).toBeLessThan(0.5);
  expect(r.fog).toBeLessThan(0.5);
  expect(r.dusk).toBeLessThan(r.clear);
});
