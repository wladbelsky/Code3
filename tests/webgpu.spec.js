// The WebGPU backend (SwiftShader's WebGPU adapter, see playwright.config.js). Headless Chromium loses the device as soon
// as a WebGPU canvas is presented, so these tests never render to the canvas: frames go into a RenderTarget and are read
// back asynchronously (__t.sampleRT). Everything else runs on the WebGL 2 fallback (harness).
const { test, expect } = require('./support/harness');

test.use({ viewport: { width: 640, height: 360 } });

const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test('WebGPU: boots on the WebGPU backend, warms up and renders day and night frames', async ({ wp }) => {
  await wp.boot({ gl: 'webgpu' });
  const info = await wp.run(() => ({ webgpu: GPU.webgpu, device: !!renderer.backend.device, adapter: !!navigator.gpu }));
  expect(info.adapter, 'navigator.gpu').toBe(true);
  expect(info.webgpu, 'WebGPURenderer chose the WebGPU backend').toBe(true);
  expect(info.device).toBe(true);
  await wp.sim(5);
  const day = await wp.run(async () => { await __t.sampleRT(0, 0, 8, 8); return { all: await __t.sampleRT(0, 0, 640, 360), p0: __t.pipelines() }; });
  expect(lum(day.all), `a lit town ${day.all}`).toBeGreaterThan(40);
  await wp.run(() => { CFG.timeMode = 'fixed'; CFG.fixedHour = 22; updateEnvironment(); });
  await wp.sim(3);
  const night = await wp.run(async () => ({ all: await __t.sampleRT(0, 0, 640, 360), p: __t.pipelines() }));
  expect(lum(night.all)).toBeLessThan(lum(day.all) * 0.6);
  expect(night.p, 'nothing compiles at night').toBe(day.p0);
});

test('WebGPU: a fire, a search with Air 1 and rain at night render and compile nothing new', async ({ wp }) => {
  await wp.boot({ gl: 'webgpu', query: '?hour=22&sky=rain' });
  await wp.run(async () => { await __t.sampleRT(0, 0, 8, 8); await __t.sampleRT(0, 0, 8, 8); });   // first frames: shadow pipelines
  const p0 = await wp.run(() => __t.pipelines());
  await wp.run(() => { DISPATCH.newCall('structure'); DISPATCH.newCall('search'); DISPATCH.newCall('vehicle'); });
  let lit = 0;
  for (let t = 0; t < 90; t += 15) {
    await wp.sim(15);
    const r = await wp.run(async () => ({ c: await __t.sampleRT(0, 0, 640, 360), dev: !!renderer.backend.device, lit: __t.lit() }));
    lit = Math.max(lit, r.lit); expect(r.dev).toBe(true); expect(r.c.every(Number.isFinite)).toBe(true);
  }
  expect(lit, "Air 1's searchlight on").toBeGreaterThan(0);
  expect(await wp.run(() => GLOW.used), 'the fire, the light bars, the lamps: lights (GLOW)').toBeGreaterThan(10);
  expect(await wp.run(() => __t.pipelines()), 'pipelines compiled').toBe(p0);
});

test('WebGPU: clustered lights light the town where they are and come and go without compiling', async ({ wp }) => {
  await wp.boot({ gl: 'webgpu', query: '?hour=0' });
  const setup = await wp.run(() => ({ clustered: !!renderer.lighting.getNode(scene).isClusteredLightsNode, cap: GLOW.cap,
    // lights left in the shader (the node's own list changes with each pass: the beam pass sees layer 1 only)
    builtin: (() => { const n = renderer.lighting.getNode(scene), all = []; scene.traverse(o => { if (o.isLight) all.push(o); });
      return all.filter(l => !n._isClusteredLight(l)).map(l => l.type).sort(); })(), flash: FX.lights.items.every(i => !i.l) }));
  expect(setup.clustered, 'ClusteredLighting on WebGPU').toBe(true);
  expect(setup.cap).toBeGreaterThan(0);
  expect(setup.flash, 'the beat flashes go through GLOW').toBe(true);
  expect(setup.builtin, 'only the sun and the sky stay in the shader').toEqual(['DirectionalLight', 'HemisphereLight']);
  await wp.sim(3);
  await wp.run(async () => { await __t.sampleRT(0, 0, 8, 8); await __t.sampleRT(0, 0, 8, 8); });
  const p0 = await wp.run(() => __t.pipelines());
  const street = await wp.run(() => GLOW.used);
  expect(street, 'the street lamps lit at night').toBeGreaterThan(5);
  // one light at a time over a street — the middle and off the view axis — against the lamps alone
  const r = await wp.run(async () => {
    const out = [];
    for (const x of [-30, 0, 30]) {
      const w = new THREE.Vector3(CAM_TGT.x + x, 1.5, 50), s = w.clone().project(camera);
      const px = (s.x + 1) / 2 * innerWidth - 6, py = (1 - s.y) / 2 * innerHeight - 6;
      GLOW.n = 0; GLOW.update(); const off = await __t.sampleRT(px, py, 12, 12);
      GLOW.add(w, 0xffffff, 4, 5); GLOW.update(); const on = await __t.sampleRT(px, py, 12, 12);
      out.push({ x, off, on });
    }
    GLOW.update();
    return out;
  });
  for (const { x, off, on } of r) expect(lum(on), `street at x ${x} lit: ${on} vs ${off}`).toBeGreaterThan(lum(off) + 20);
  expect(await wp.run(() => __t.pipelines()), 'lights coming and going compile nothing').toBe(p0);
});
