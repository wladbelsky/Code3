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
