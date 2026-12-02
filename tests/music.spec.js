// The music on the lights: the tempo (locked, a little ahead, through a break), the pulse, the property, the first call
const { test, expect } = require('./support/harness');

test('the tempo locks to the beat and the lights come a little ahead of the kick', async ({ wp }) => {
  await wp.boot();
  await wp.sim(20, { audio: true });
  const r = await wp.run(() => {
    const lock = { locked: TEMPO.locked, period: TEMPO.period }, fires = [], kicks = [];
    let last = AUD.beat, was = false;
    for (let i = 0; i < 200; i++) {
      const k = __t.audioFrame(true)[0] > 0.9; if (k && !was) kicks.push(__t.rt()); was = k;   // (the kicks as the harness's track has them)
      __t.sim(0.05, { audio: true }); if (AUD.beat !== last) { last = AUD.beat; fires.push(__t.rt() - 0.05); }   // (the RT the step ran at)
    }
    return { ...lock, ahead: fires.map(t => { const k = kicks.find(k => k > t - 0.2); return k === undefined ? null : +(k - t).toFixed(3); }).filter(a => a !== null) };   // (how long before its kick)
  });
  expect(r.locked).toBe(true);
  expect(Math.abs(r.period - 0.5)).toBeLessThan(0.02);
  expect(r.ahead.length).toBeGreaterThan(15);
  for (const a of r.ahead) { expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThan(0.11); }   // (one 50 ms step of the harness either way of LEAD)
});

test('through a break (no kicks, the music still on) the bars keep the beat; in silence the tempo lets go', async ({ wp }) => {
  await wp.boot();
  await wp.sim(20, { audio: true });
  await wp.run(() => { CFG.calls = 0; UNITS[6].dispatch(houseDest(CITY.houses[3], 0)); for (let i = 0; i < 80 && !(UNITS[6].lights && UNITS[6].lastFlash >= 0); i++) __t.sim(0.25, { audio: true }); });   // (its lights on first: switching them on is a flip of its own)
  const r = await wp.run(() => {
    const f = new Array(128), beats = [], flips = [];
    let lastB = AUD.beat, lastF = UNITS[6].lastFlash;
    for (let i = 0; i < 60; i++) {   // 3 s of pads: no beat in the spectrum
      for (let k = 0; k < 128; k++) f[k] = 0.12 + 0.03 * Math.sin(k + __t.rt() * 7);
      onAudio(f); __t.sim(0.05);
      if (AUD.beat !== lastB) { lastB = AUD.beat; beats.push(T); }
      if (UNITS[6].lastFlash !== lastF) { lastF = UNITS[6].lastFlash; flips.push(T); }
    }
    const locked = TEMPO.locked;
    __t.sim(5, { audio: false });
    return { beats, flips, locked, after: TEMPO.locked };
  });
  expect(r.beats.length).toBeGreaterThanOrEqual(5);
  for (let i = 1; i < r.beats.length; i++) expect(Math.abs(r.beats[i] - r.beats[i - 1] - 0.5)).toBeLessThan(0.06);
  expect(r.flips.length).toBe(r.beats.length);
  expect(r.locked).toBe(true);
  expect(r.after).toBe(false);
});

test('the beat pulses the light bars, their glow, the pads and the panel; the property at 0 turns that off', async ({ wp }) => {
  await wp.boot({ query: '?hour=22' });
  const peak = (on) => wp.run((on) => {
    let bar = 0, glow = 0, pad = 0, ui = 0;
    const g = NAV_MATS.find(m => m.userData.day), p = NAV_MATS.find(m => m.userData.pad);
    UNITS[0].lights = true;
    for (let i = 0; i < 80; i++) {
      __t.sim(0.05, { audio: on });
      bar = Math.max(bar, LB_MATS.r[1].emissiveIntensity);
      glow = Math.max(glow, g.size / (g.userData.scale * ENV.ppu)); pad = Math.max(pad, p.size / (p.userData.scale * ENV.ppu));
      ui = Math.max(ui, +document.querySelector('#panel .badge').style.getPropertyValue('--beat') || 0);
    }
    return { bar, glow, pad, ui, gate: AUD.gate };
  }, on);
  await wp.sim(10, { audio: true });
  const on = await peak(true);
  expect(on.gate).toBeGreaterThan(0.9);
  expect(on.bar).toBeGreaterThan(1.8);
  expect(on.glow).toBeGreaterThan(1.3);
  expect(on.pad).toBeGreaterThan(1.4);
  expect(on.ui).toBeGreaterThan(0.4);
  await wp.run(() => __t.props({ musiceffects: 0 }));
  const off = await peak(true);
  expect(off).toEqual({ bar: 1, glow: 1, pad: 1, ui: 0, gate: off.gate });
});

test('music in a quiet town brings a call within half a minute; the wait follows the load', async ({ wp }) => {
  await wp.boot();
  await wp.sim(30, { audio: false });
  const r = await wp.run(() => {
    DISPATCH.timer = 150; const seq = DISPATCH.seq;
    const t0 = T; __t.sim(30, { audio: true, until: () => DISPATCH.seq > seq });
    return { t: T - t0, came: DISPATCH.seq > seq };
  });
  expect(r.came).toBe(true);
  expect(r.t).toBeLessThan(26);   // (3 s to call it music, then 10–20 s)
  const w = await wp.run(() => { __t.sim(5, { audio: false }); LOAD.level = 0; DISPATCH.update(0); DISPATCH.timer = 100; LOAD.level = 1; DISPATCH.update(0); return DISPATCH.timer; });
  expect(w).toBeCloseTo(14, 0);
});

test('without music (the default) the town is busy or quiet on its own; music then only moves the lights', async ({ wp }) => {
  const prop = require('../project.json').general.properties.loadmode;
  expect(prop.value).toBe('auto');
  await wp.boot();
  const r = await wp.run(() => {
    CFG.loadMode = 'auto';
    const moods = []; for (let i = 0; i < 400; i++) { LOAD.pickMood(); moods.push(LOAD.want); }
    const quiet = moods.filter(m => m < 0.25).length, surge = moods.filter(m => m > 0.8).length;
    LOAD.want = 0; LOAD.level = 0; LOAD.next = T + 1000;
    __t.sim(150, { audio: true });   // (music plays: the load stays where the mood is)
    const withMusic = LOAD.level, gate = AUD.gate;
    DISPATCH.timer = 300; LOAD.want = 0.1; LOAD.next = T;   // (a heavy mood comes next)
    let k = 0; while (LOAD.want < 0.58 && k++ < 50) { LOAD.want = 0.1; LOAD.next = T; LOAD.update(0); }
    const timer = DISPATCH.timer;
    LOAD.next = T + 1000; __t.sim(150, { audio: false });
    return { quiet, surge, withMusic, gate, timer, up: LOAD.level, want: LOAD.want };
  });
  expect(r.quiet).toBeGreaterThan(120);
  expect(r.surge).toBeGreaterThan(5);
  expect(r.surge).toBeLessThan(60);
  expect(r.withMusic).toBeLessThan(0.01);
  expect(r.gate, 'the beat effects still come on').toBeGreaterThan(0.9);
  expect(r.timer, 'a heavy spell starts with a call').toBeLessThan(26);
  expect(r.up, 'up over a couple of minutes').toBeGreaterThan(0.65 * r.want);
});

test('a fire on the beat: flames and sparks flare on it, the streams come in bursts; the property at 0 turns that off', async ({ wp }) => {
  test.setTimeout(6 * 60 * 1000);
  await wp.boot();
  await wp.run(() => { CFG.calls = 0; DISPATCH.newCall('structure'); });
  const up = await wp.until(() => DISPATCH.calls[0].status === 'onscene' && UNITS.find(u => u.type === 'ladder').aerialK > 0.98, 400, { audio: true });
  expect(up.done).toBe(true);
  const run = (fx) => wp.run((fx) => {
    CFG.musicFx = fx; const n = { fire: 0, sparks: 0, near: 0, far: 0, tNear: 0, tFar: 0 }, f = FX.fire.spawn, w = FX.water.spawn;
    FX.fire.spawn = function (p, o) { n.fire++; if (o.color === 0xffd070) n.sparks++; return f.apply(this, arguments); };
    FX.water.spawn = function () { if (T - AUD.beat < 0.12) n.near++; else if (T - AUD.beat > 0.25) n.far++; return w.apply(this, arguments); };   // (per step: right after a beat / well after it)
    for (let i = 0; i < 240; i++) { __t.sim(0.05, { audio: true }); const q = T - AUD.beat; if (q < 0.12) n.tNear++; else if (q > 0.25) n.tFar++; }
    FX.fire.spawn = f; FX.water.spawn = w; return n;
  }, fx);
  const on = await run(100), off = await run(0);
  expect(on.sparks, 'sparks on the beat').toBeGreaterThan(10);
  expect(off.sparks).toBe(0);
  const burst = r => (r.near / r.tNear) / (r.far / r.tFar);   // (water per step right after a beat over water per step well after it)
  expect(burst(on), 'the streams in bursts').toBeGreaterThan(1.3);
  expect(burst(off)).toBeLessThan(1.15);   // (12 s each: over 6 the streams coming and going alone moved it by 0.15)
});

test('the light bars follow the track: every other beat in a quiet part, a strobe on each in a loud one', async ({ wp }) => {
  await wp.boot();
  await wp.sim(30, { audio: true });
  await wp.run(() => { CFG.calls = 0; UNITS[6].dispatch(houseDest(CITY.houses[3], 0)); for (let i = 0; i < 80 && !(UNITS[6].lights && UNITS[6].lastFlash >= 0); i++) __t.sim(0.25, { audio: true }); });
  const part = (k) => wp.run((k) => {
    const u = UNITS[6]; let beats = 0, swaps = 0, dark = 0, lb = AUD.beat, ph = u.beatPh, modes = new Set();
    for (let i = 0; i < 160; i++) {
      AUD.eSlow = AUD.eFast * k; __t.sim(0.05, { audio: true }); modes.add(AUD.mode);
      if (AUD.beat !== lb) { lb = AUD.beat; beats++; }
      if (u.beatPh !== ph) { ph = u.beatPh; swaps++; }
      if (u.lights && u.lastFlash === -1) dark++;
    }
    return { beats, swaps, dark, modes: [...modes] };
  }, k);
  const quiet = await part(2), loud = await part(0.5);
  expect(quiet.modes).toEqual([0]);
  expect(Math.abs(quiet.swaps - quiet.beats / 2)).toBeLessThanOrEqual(1);
  expect(quiet.dark).toBe(0);
  expect(loud.modes).toEqual([2]);
  expect(loud.swaps).toBe(loud.beats);
  expect(loud.dark, 'the strobe: dark between its flashes').toBeGreaterThan(loud.beats * 0.5);
});

test('Air 1\'s searchlight jumps to a new spot every fourth beat', async ({ wp }) => {
  await wp.boot();
  await wp.sim(20, { audio: true });
  const r = await wp.run(() => {
    const h = HELIS.find(x => x.type === 'air1'), seen = new Set(); let beats = 0, lb = AUD.beat;
    h.goal = { kind: 'orbit', x: 0, z: 0 };
    for (let i = 0; i < 200; i++) { __t.sim(0.05, { audio: true }); h.goal = { kind: 'orbit', x: 0, z: 0 }; h.lights(0.05); if (AUD.beat !== lb) { lb = AUD.beat; beats++; } seen.add(h.slJump.x.toFixed(3)); }
    return { beats, spots: seen.size, near: Math.hypot(h.slOff.x - h.slJump.x, h.slOff.z - h.slJump.z) };
  });
  expect(r.beats).toBeGreaterThan(15);
  expect(Math.abs(r.spots - 1 - Math.floor(r.beats / 4))).toBeLessThanOrEqual(1);
  expect(r.near, 'the beam eases onto it').toBeLessThan(3);
});
